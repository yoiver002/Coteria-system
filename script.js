import {
  observeAuth,
  loginWithEmail,
  registerWithEmail,
  resetPassword,
  loginWithGoogle,
  logout,
  saveUserDoc,
  deleteUserDoc,
  subscribeUserDoc,
  subscribeUserCollection,
  replaceUserCollection
} from './firebase-sync.js';

function initCoteriaApp() {
  // ==========================================
  // 1. ESTADO, TEMAS Y REFERENCIAS FIREBASE
  // ==========================================
  const THEME_STORAGE_KEY = 'coteria_ve_theme_v1';

  const THEMES = [
    {
      id: 'warm-tech',
      name: 'Warm-Tech Original',
      desc: 'Crema #F5F4EE · Carbón · Bosque · Ocre · Terracota',
      themeColor: '#171715',
      swatches: ['#F5F4EE', '#FFFFFF', '#171715', '#1D4A37', '#D1982D', '#B54326']
    },
    {
      id: 'fintech',
      name: 'Fintech Azul Cobalto & Pizarra',
      desc: 'Pizarra #F1F5F9 · Marino · Cobalto · Verde Azulado · Ámbar',
      themeColor: '#0F172A',
      swatches: ['#F1F5F9', '#FFFFFF', '#0F172A', '#2563EB', '#0D9488', '#F59E0B']
    },
    {
      id: 'obsidian',
      name: 'Modo Oscuro Obsidiana & Menta',
      desc: 'Obsidiana #0B0F17 · Tarjetas #141B29 · Menta · Cian · Coral',
      themeColor: '#0B0F17',
      swatches: ['#0B0F17', '#141B29', '#10B981', '#06B6D4', '#F43F5E']
    },
    {
      id: 'lavender',
      name: 'Lavanda Suave & Ciruela Editorial',
      desc: 'Lavanda #F6F4FA · Ciruela · Violeta · Salvia · Coral',
      themeColor: '#1E192B',
      swatches: ['#F6F4FA', '#FFFFFF', '#1E192B', '#6D28D9', '#15803D', '#EA580C']
    },
    {
      id: 'espresso',
      name: 'Arena & Espresso Minimalista',
      desc: 'Arena #EFECE6 · Marfil · Espresso · Bronce · Oliva',
      themeColor: '#231F1D',
      swatches: ['#EFECE6', '#FAF9F6', '#231F1D', '#B45309', '#4D7C0F']
    }
  ];

  const CURRENCIES = ['USD', 'BS', 'COP'];
  const STAGES = ['cotizando', 'apartado', 'entregar'];
  const ALL_STAGES = ['cotizando', 'apartado', 'entregar', 'entregado', 'cancelado'];
  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
  const rafRegistry = new WeakMap();

  const defaultSettings = () => ({
    exchangeRate: 0,
    copRate: 0,
    monthlyGoal: 0,
    activeCurrency: 'USD'
  });

  let currentUser = null;
  let authMode = 'login';
  let orders = [];
  let products = [];
  let settings = defaultSettings();

  let currentTheme = 'warm-tech';
  try {
    currentTheme = localStorage.getItem(THEME_STORAGE_KEY) || 'warm-tech';
  } catch {
    currentTheme = 'warm-tech';
  }

  let activeTab = 'overview';
  let selectedCustomerName = '';
  let customerSegmentFilter = 'all';
  let draggedOrderId = null;

  let unsubOrders = null;
  let unsubProducts = null;
  let unsubSettings = null;
  let settingsSaveTimer = null;

  let syncState = {
    ordersReady: false,
    productsReady: false,
    ordersPending: false,
    productsPending: false,
    settingsPending: false,
    errorText: ''
  };

  const urlParams = new URLSearchParams(window.location.search);
  let pendingUrlAction =
    urlParams.get('tab') || urlParams.get('action')
      ? { tab: urlParams.get('tab'), action: urlParams.get('action') }
      : null;

  // ==========================================
  // 2. UTILIDADES DE SEGURIDAD, NORMALIZACIÓN Y FORMATO
  // ==========================================
  function safeNum(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function safeDocId(val, fallback) {
    const clean = String(val || '').trim().replace(/[\/#?]+/g, '-');
    return clean || fallback;
  }

  function generateOrderDocId() {
    return `ord_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function generateProductId() {
    return `PR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  }

  function inferCreatedAtMs(raw, fallbackIndex = 0) {
    const existing = safeNum(raw?.createdAtMs, 0);
    if (existing > 0) return existing;
    const numId = parseInt(String(raw?.id || '').replace(/\D/g, ''), 10);
    return Number.isFinite(numId) && numId > 0 ? numId : fallbackIndex;
  }

  function debounce(fn, delay = 140) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  function normalizeOrder(raw, index = 0) {
    if (!raw || typeof raw !== 'object') return null;
    const total = Math.max(safeNum(raw.total), 0);
    const paid = Math.min(Math.max(safeNum(raw.paid), 0), total);
    const stage = ALL_STAGES.includes(raw.stage) ? raw.stage : 'cotizando';
    const payments = Array.isArray(raw.payments)
      ? raw.payments
          .filter((p) => p && typeof p === 'object' && safeNum(p.amount) > 0)
          .map((p) => ({
            amount: safeNum(p.amount),
            method: String(p.method || 'Pago Móvil'),
            date: String(p.date || '')
          }))
      : [];

    const id = String(raw.id || `CT-${101 + index}`).trim() || `CT-${101 + index}`;
    const docId = safeDocId(raw._docId || raw.docId || id, `ord_${index}`);

    return {
      docId,
      id,
      customer: String(raw.customer || 'Cliente').trim() || 'Cliente',
      phone: String(raw.phone || '').replace(/\D/g, ''),
      segment: String(raw.segment || 'Detal'),
      product: String(raw.product || 'Producto').trim() || 'Producto',
      qty: Math.max(parseInt(raw.qty, 10) || 1, 1),
      costTotal: Math.max(safeNum(raw.costTotal), 0),
      total,
      paid,
      stage,
      method: String(raw.method || 'Pago Móvil'),
      channel: String(raw.channel || 'WhatsApp'),
      delivery: String(raw.delivery || 'Acordar entrega').trim() || 'Acordar entrega',
      payments,
      createdAtMs: inferCreatedAtMs(raw, index)
    };
  }

  function toOrderPayload(o) {
    return {
      docId: o.docId,
      id: o.id,
      customer: o.customer,
      phone: o.phone,
      segment: o.segment,
      product: o.product,
      qty: o.qty,
      costTotal: o.costTotal,
      total: o.total,
      paid: o.paid,
      stage: o.stage,
      method: o.method,
      channel: o.channel,
      delivery: o.delivery,
      payments: Array.isArray(o.payments) ? o.payments : [],
      createdAtMs: safeNum(o.createdAtMs, Date.now())
    };
  }

  function normalizeProduct(raw, index = 0) {
    if (!raw || typeof raw !== 'object') return null;
    const id = safeDocId(raw._docId || raw.id, `PR-${1000 + index}`);
    return {
      id,
      name: String(raw.name || 'Producto').trim() || 'Producto',
      category: String(raw.category || 'General').trim() || 'General',
      stock: Math.max(parseInt(raw.stock, 10) || 0, 0),
      cost: Math.max(safeNum(raw.cost), 0),
      price: Math.max(safeNum(raw.price), 0),
      createdAtMs: inferCreatedAtMs(raw, index)
    };
  }

  function toProductPayload(p) {
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      stock: p.stock,
      cost: p.cost,
      price: p.price,
      createdAtMs: safeNum(p.createdAtMs, Date.now())
    };
  }

  function sortOrders(list) {
    return [...list].sort((a, b) => {
      const diff = safeNum(b.createdAtMs) - safeNum(a.createdAtMs);
      if (diff !== 0) return diff;
      const numA = parseInt(String(a.id).replace(/\D/g, ''), 10) || 0;
      const numB = parseInt(String(b.id).replace(/\D/g, ''), 10) || 0;
      return numB - numA;
    });
  }

  function sortProducts(list) {
    return [...list].sort((a, b) => safeNum(b.createdAtMs) - safeNum(a.createdAtMs));
  }

  function findOrder(key) {
    return orders.find((o) => o.docId === key || o.id === key);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMoney(usd) {
    const num = safeNum(usd);
    if (settings.activeCurrency === 'BS') {
      const bs = num * safeNum(settings.exchangeRate);
      return `Bs. ${bs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (settings.activeCurrency === 'COP') {
      const cop = num * safeNum(settings.copRate);
      return `COP ${cop.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
    }
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function applyTheme(themeId, syncCloud = false) {
    const found = THEMES.find((t) => t.id === themeId) || THEMES[0];
    currentTheme = found.id;
    if (found.id === 'warm-tech') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', found.id);
    }
    const meta = document.getElementById('metaThemeColor');
    if (meta) meta.setAttribute('content', found.themeColor);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, found.id);
    } catch {
      // Ignorar
    }
    if (syncCloud && currentUser) {
      persistSettings();
    }
  }

  applyTheme(currentTheme, false);

  // ==========================================
  // 3. SINCRONIZACIÓN CON FIRESTORE
  // ==========================================
  const syncBadge = document.getElementById('syncBadge');
  const mobileSyncStatus = document.getElementById('mobileSyncStatus');
  const offlineBadge = document.getElementById('offlineBadge');
  const rateInput = document.getElementById('rateInput');
  const copRateInput = document.getElementById('copRateInput');
  const monthlyGoalInput = document.getElementById('monthlyGoalInput');

  function updateSyncBadge() {
    const online = navigator.onLine;
    if (offlineBadge) offlineBadge.hidden = online;

    if (!currentUser) {
      if (syncBadge) syncBadge.hidden = true;
      return;
    }

    if (!online) {
      if (syncBadge) syncBadge.hidden = true;
      if (mobileSyncStatus) mobileSyncStatus.textContent = 'Sin conexión (cambios en espera)';
      return;
    }

    if (syncBadge) {
      syncBadge.hidden = false;
      syncBadge.classList.remove('badge-forest', 'badge-ochre', 'badge-terracotta');

      if (syncState.errorText) {
        syncBadge.classList.add('badge-terracotta');
        syncBadge.textContent = syncState.errorText;
        if (mobileSyncStatus) mobileSyncStatus.textContent = syncState.errorText;
      } else if (syncState.ordersPending || syncState.productsPending || syncState.settingsPending) {
        syncBadge.classList.add('badge-ochre');
        syncBadge.textContent = 'Guardando...';
        if (mobileSyncStatus) mobileSyncStatus.textContent = 'Sincronizando cambios...';
      } else if (!syncState.ordersReady || !syncState.productsReady) {
        syncBadge.classList.add('badge-ochre');
        syncBadge.textContent = 'Sincronizando...';
        if (mobileSyncStatus) mobileSyncStatus.textContent = 'Cargando datos de la nube...';
      } else {
        syncBadge.classList.add('badge-forest');
        syncBadge.textContent = 'Sincronizado';
        if (mobileSyncStatus) mobileSyncStatus.textContent = 'Sincronizado en tiempo real';
      }
    }
  }

  function handleSnapshotError(err) {
    console.error('Error Firestore:', err);
    if (err?.code === 'permission-denied') {
      syncState.errorText = 'Sin permisos Firestore';
    } else if (err?.code === 'failed-precondition' || err?.code === 'not-found') {
      syncState.errorText = 'Revisa Firestore DB';
    } else {
      syncState.errorText = 'Error al sincronizar';
    }
    updateSyncBadge();
  }

  function persistOrder(order) {
    if (!currentUser) return Promise.resolve();
    syncState.errorText = '';
    return saveUserDoc(currentUser.uid, 'orders', order.docId, toOrderPayload(order)).catch(
      handleSnapshotError
    );
  }

  function persistRemoveOrder(docId) {
    if (!currentUser) return Promise.resolve();
    syncState.errorText = '';
    return deleteUserDoc(currentUser.uid, 'orders', docId).catch(handleSnapshotError);
  }

  function persistProduct(prod) {
    if (!currentUser) return Promise.resolve();
    syncState.errorText = '';
    return saveUserDoc(currentUser.uid, 'products', prod.id, toProductPayload(prod)).catch(
      handleSnapshotError
    );
  }

  function persistRemoveProduct(prodId) {
    if (!currentUser) return Promise.resolve();
    syncState.errorText = '';
    return deleteUserDoc(currentUser.uid, 'products', prodId).catch(handleSnapshotError);
  }

  function persistSettings() {
    if (!currentUser) return Promise.resolve();
    syncState.errorText = '';
    const payload = {
      exchangeRate: safeNum(settings.exchangeRate),
      copRate: safeNum(settings.copRate),
      monthlyGoal: safeNum(settings.monthlyGoal),
      activeCurrency: CURRENCIES.includes(settings.activeCurrency) ? settings.activeCurrency : 'USD',
      theme: currentTheme
    };
    return saveUserDoc(currentUser.uid, 'meta', 'settings', payload).catch(handleSnapshotError);
  }

  function schedulePersistSettings(delay = 500) {
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(() => {
      persistSettings();
    }, delay);
  }

  function syncSettingsInputsFromState() {
    if (rateInput && document.activeElement !== rateInput) {
      rateInput.value = settings.exchangeRate || '';
    }
    if (copRateInput && document.activeElement !== copRateInput) {
      copRateInput.value = settings.copRate || '';
    }
    if (monthlyGoalInput && document.activeElement !== monthlyGoalInput) {
      monthlyGoalInput.value = settings.monthlyGoal || '';
    }
    updateCurrencyButtonLabel();
  }

  function cleanupSubscriptions() {
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = null;
    if (typeof unsubOrders === 'function') unsubOrders();
    if (typeof unsubProducts === 'function') unsubProducts();
    if (typeof unsubSettings === 'function') unsubSettings();
    unsubOrders = null;
    unsubProducts = null;
    unsubSettings = null;
  }

  function resetLocalState() {
    orders = [];
    products = [];
    settings = defaultSettings();
    selectedCustomerName = '';
    customerSegmentFilter = 'all';
    draggedOrderId = null;
    activeTab = 'overview';

    syncState = {
      ordersReady: false,
      productsReady: false,
      ordersPending: false,
      productsPending: false,
      settingsPending: false,
      errorText: ''
    };

    if (rateInput) rateInput.value = '';
    if (copRateInput) copRateInput.value = '';
    if (monthlyGoalInput) monthlyGoalInput.value = '';
    const searchInput = document.getElementById('searchOrdersInput');
    if (searchInput) searchInput.value = '';
    const financeFilter = document.getElementById('financeStatusFilter');
    if (financeFilter) financeFilter.value = 'all';

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === 'view-overview');
    });
    document.querySelectorAll('.nav-pill, .rail-btn, .mnav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === 'overview');
    });
    document.querySelectorAll('.modal-backdrop.open').forEach((m) => closeModal(m.id));
    updateCurrencyButtonLabel();
    renderActiveView();
    updateSyncBadge();
  }

  function startUserSubscriptions(uid) {
    updateSyncBadge();

    unsubOrders = subscribeUserCollection(
      uid,
      'orders',
      (rawItems, meta) => {
        orders = sortOrders(rawItems.map((item, idx) => normalizeOrder(item, idx)).filter(Boolean));
        if (!selectedCustomerName && orders.length) {
          selectedCustomerName = orders[0].customer;
        }
        syncState.ordersReady = true;
        syncState.ordersPending = Boolean(meta?.hasPendingWrites);
        syncState.errorText = '';
        renderActiveView();
        updateSyncBadge();
      },
      handleSnapshotError
    );

    unsubProducts = subscribeUserCollection(
      uid,
      'products',
      (rawItems, meta) => {
        products = sortProducts(
          rawItems.map((item, idx) => normalizeProduct(item, idx)).filter(Boolean)
        );
        syncState.productsReady = true;
        syncState.productsPending = Boolean(meta?.hasPendingWrites);
        syncState.errorText = '';
        renderActiveView();
        updateSyncBadge();
      },
      handleSnapshotError
    );

    unsubSettings = subscribeUserDoc(
      uid,
      'meta',
      'settings',
      (remote, meta) => {
        syncState.settingsPending = Boolean(meta?.hasPendingWrites);
        if (remote) {
          settings = {
            exchangeRate: Math.max(safeNum(remote.exchangeRate), 0),
            copRate: Math.max(safeNum(remote.copRate), 0),
            monthlyGoal: Math.max(safeNum(remote.monthlyGoal), 0),
            activeCurrency: CURRENCIES.includes(remote.activeCurrency)
              ? remote.activeCurrency
              : 'USD'
          };
          if (remote.theme && THEMES.some((t) => t.id === remote.theme) && remote.theme !== currentTheme) {
            applyTheme(remote.theme, false);
          }
          syncSettingsInputsFromState();
          renderActiveView();
        }
        updateSyncBadge();
      },
      handleSnapshotError
    );
  }

  // ==========================================
  // 4. PANTALLA DE LOGIN (EMAIL + GOOGLE)
  // ==========================================
  const authScreen = document.getElementById('authScreen');
  const authLoadingState = document.getElementById('authLoadingState');
  const authCard = document.getElementById('authCard');
  const authMessage = document.getElementById('authMessage');
  const authEmailForm = document.getElementById('authEmailForm');
  const authEmailInput = document.getElementById('authEmailInput');
  const authPasswordInput = document.getElementById('authPasswordInput');
  const btnTogglePassword = document.getElementById('btnTogglePassword');
  const btnForgotPassword = document.getElementById('btnForgotPassword');
  const btnAuthSubmit = document.getElementById('btnAuthSubmit');
  const btnGoogleSignIn = document.getElementById('btnGoogleSignIn');
  const appShell = document.getElementById('appShell');
  const accountChip = document.getElementById('accountChip');
  const accountEmailLabel = document.getElementById('accountEmailLabel');
  const mobileAccountEmail = document.getElementById('mobileAccountEmail');

  function getAuthErrorMessage(err) {
    switch (err?.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Correo o contraseña incorrectos.';
      case 'auth/email-already-in-use':
        return 'Ese correo ya está registrado. Cambia a "Iniciar sesión".';
      case 'auth/weak-password':
        return 'La contraseña debe tener al menos 6 caracteres.';
      case 'auth/invalid-email':
        return 'Ingresa un correo electrónico válido.';
      case 'auth/too-many-requests':
        return 'Demasiados intentos seguidos. Espera unos minutos e intenta de nuevo.';
      case 'auth/popup-closed-by-user':
        return 'Cerraste la ventana de Google antes de completar el acceso.';
      case 'auth/popup-blocked':
        return 'El navegador bloqueó la ventana emergente. Permítela para continuar con Google.';
      case 'auth/unauthorized-domain':
        return 'Este dominio no está autorizado en Firebase (Authentication → Configuración → Dominios autorizados).';
      case 'auth/network-request-failed':
        return 'Sin conexión a internet. Verifica tu red e intenta de nuevo.';
      case 'auth/operation-not-allowed':
        return 'Este método de acceso aún no está activado en Firebase Authentication.';
      default:
        return 'No se pudo completar la operación. Verifica tus datos o conexión.';
    }
  }

  function showAuthMsg(text, type = 'error') {
    if (!authMessage) return;
    authMessage.textContent = text;
    authMessage.classList.remove('is-error', 'is-success');
    authMessage.classList.add(type === 'success' ? 'is-success' : 'is-error');
    authMessage.hidden = false;
  }

  function clearAuthMsg() {
    if (!authMessage) return;
    authMessage.hidden = true;
    authMessage.textContent = '';
  }

  function setAuthMode(mode) {
    authMode = mode === 'register' ? 'register' : 'login';
    document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
      const active = btn.dataset.authMode === authMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    if (btnAuthSubmit) {
      btnAuthSubmit.textContent = authMode === 'register' ? 'Crear cuenta' : 'Iniciar sesión';
    }
    if (btnForgotPassword) {
      btnForgotPassword.hidden = authMode === 'register';
    }
    if (authPasswordInput) {
      authPasswordInput.setAttribute(
        'autocomplete',
        authMode === 'register' ? 'new-password' : 'current-password'
      );
    }
    clearAuthMsg();
  }

  function setAuthBusy(busy) {
    if (btnAuthSubmit) {
      btnAuthSubmit.disabled = busy;
      btnAuthSubmit.textContent = busy
        ? authMode === 'register'
          ? 'Creando cuenta...'
          : 'Ingresando...'
        : authMode === 'register'
        ? 'Crear cuenta'
        : 'Iniciar sesión';
    }
    if (btnGoogleSignIn) btnGoogleSignIn.disabled = busy;
    if (btnForgotPassword) btnForgotPassword.disabled = busy;
  }

  function showAuthScreen() {
    document.body.classList.add('auth-locked');
    if (appShell) appShell.inert = true;
    if (authScreen) authScreen.hidden = false;
    if (authLoadingState) authLoadingState.hidden = true;
    if (authCard) authCard.hidden = false;
    if (accountChip) accountChip.hidden = true;
    setAuthMode(authMode);
  }

  function hideAuthScreen() {
    document.body.classList.remove('auth-locked');
    if (appShell) appShell.inert = false;
    if (authScreen) authScreen.hidden = true;
    if (authLoadingState) authLoadingState.hidden = true;
    clearAuthMsg();
  }

  function updateAccountUi(user) {
    const label = user?.email || user?.displayName || 'Cuenta activa';
    if (accountChip) accountChip.hidden = false;
    if (accountEmailLabel) {
      accountEmailLabel.textContent = label;
      accountEmailLabel.title = label;
    }
    if (mobileAccountEmail) mobileAccountEmail.textContent = label;
  }

  document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => setAuthMode(btn.dataset.authMode));
  });

  btnTogglePassword?.addEventListener('click', () => {
    if (!authPasswordInput) return;
    const show = authPasswordInput.type === 'password';
    authPasswordInput.type = show ? 'text' : 'password';
    btnTogglePassword.textContent = show ? 'Ocultar' : 'Ver';
  });

  authEmailForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthMsg();

    const email = (authEmailInput?.value || '').trim();
    const password = authPasswordInput?.value || '';

    if (!email || !email.includes('@')) {
      showAuthMsg('Ingresa un correo electrónico válido.');
      authEmailInput?.focus();
      return;
    }
    if (password.length < 6) {
      showAuthMsg('La contraseña debe tener al menos 6 caracteres.');
      authPasswordInput?.focus();
      return;
    }

    setAuthBusy(true);
    try {
      if (authMode === 'register') {
        await registerWithEmail(email, password);
      } else {
        await loginWithEmail(email, password);
      }
      if (authPasswordInput) authPasswordInput.value = '';
    } catch (err) {
      showAuthMsg(getAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  });

  btnForgotPassword?.addEventListener('click', async () => {
    clearAuthMsg();
    const email = (authEmailInput?.value || '').trim();
    if (!email || !email.includes('@')) {
      showAuthMsg('Escribe tu correo arriba y vuelve a pulsar "¿Olvidaste tu contraseña?".');
      authEmailInput?.focus();
      return;
    }
    setAuthBusy(true);
    try {
      await resetPassword(email);
      showAuthMsg(
        'Te enviamos un enlace para restablecer tu contraseña. Revisa tu bandeja o spam.',
        'success'
      );
    } catch (err) {
      showAuthMsg(getAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  });

  btnGoogleSignIn?.addEventListener('click', async () => {
    clearAuthMsg();
    setAuthBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      showAuthMsg(getAuthErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  });

  async function handleLogout() {
    closeModal('mobileSettingsModal');
    try {
      await logout();
    } catch (err) {
      console.error('Error al cerrar sesión:', err);
    }
  }

  // ==========================================
  // 5. UTILIDADES VISUALES Y ANIMACIÓN
  // ==========================================
  function updateCurrencyButtonLabel() {
    const btn = document.getElementById('toggleCurrencyBtn');
    const labels = {
      USD: 'Moneda: $',
      BS: 'Moneda: Bs',
      COP: 'Moneda: COP'
    };
    if (btn) btn.textContent = labels[settings.activeCurrency] || 'Moneda: $';
  }

  function animateNumbers(rootEl) {
    if (!rootEl || REDUCED_MOTION.matches) return;
    rootEl.querySelectorAll('[data-usd]').forEach((el) => {
      const prevRaf = rafRegistry.get(el);
      if (prevRaf) cancelAnimationFrame(prevRaf);

      const usd = safeNum(el.dataset.usd);
      const mult =
        settings.activeCurrency === 'BS'
          ? safeNum(settings.exchangeRate)
          : settings.activeCurrency === 'COP'
          ? safeNum(settings.copRate)
          : 1;
      const target = usd * mult;
      if (target === 0) {
        el.textContent = formatMoney(0);
        return;
      }
      const startTime = performance.now();
      const duration = 240;
      const tick = (now) => {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = formatMoney(usd * eased);
        if (progress < 1) {
          rafRegistry.set(el, requestAnimationFrame(tick));
        } else {
          rafRegistry.delete(el);
        }
      };
      rafRegistry.set(el, requestAnimationFrame(tick));
    });
  }

  function syncProductSelectOptions() {
    const select = document.getElementById('orderProductSelect');
    if (!select) return;
    select.innerHTML =
      `<option value="">-- Producto manual --</option>` +
      products
        .map(
          (p) =>
            `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${formatMoney(p.price)} · Stock: ${safeNum(p.stock)})</option>`
        )
        .join('');
  }

  // ==========================================
  // 6. RENDERIZADORES POR VISTA
  // ==========================================
  function renderMobileOverview() {
    const validOrders = orders.filter((o) => o && o.stage !== 'cancelado');
    const totalSales = validOrders.reduce((acc, o) => acc + safeNum(o.total), 0);
    const totalCollected = validOrders.reduce((acc, o) => acc + safeNum(o.paid), 0);
    const totalPending = Math.max(totalSales - totalCollected, 0);
    const goal = safeNum(settings.monthlyGoal);
    const pctGoal = goal > 0 ? Math.min(Math.round((totalSales / goal) * 100), 100) : 0;

    const rateText = document.getElementById('mobileRateText');
    if (rateText) {
      const bs = safeNum(settings.exchangeRate).toFixed(2);
      const cop = safeNum(settings.copRate).toLocaleString('es-CO', { maximumFractionDigits: 0 });
      rateText.textContent = `⇄ Tasa: Bs. ${bs} · COP ${cop}`;
    }

    const chip = document.getElementById('mobileCurrencyChip');
    if (chip) {
      chip.textContent =
        settings.activeCurrency === 'BS' ? 'Bs.' : settings.activeCurrency === 'COP' ? 'COP' : '$ USD';
    }

    const salesEl = document.getElementById('mobileHeroSales');
    const goalTextEl = document.getElementById('mobileHeroGoalText');
    const goalFillEl = document.getElementById('mobileHeroGoalFill');
    const colEl = document.getElementById('mobileKpiCollected');
    const penEl = document.getElementById('mobileKpiPending');

    if (salesEl) salesEl.textContent = formatMoney(totalSales);
    if (goalTextEl) {
      goalTextEl.textContent = `Meta mensual: ${pctGoal}% completado (${formatMoney(goal)})`;
    }
    if (goalFillEl) goalFillEl.style.width = `${pctGoal}%`;
    if (colEl) colEl.textContent = formatMoney(totalCollected);
    if (penEl) penEl.textContent = formatMoney(totalPending);

    const listEl = document.getElementById('mobileOrdersList');
    if (!listEl) return;

    listEl.innerHTML = validOrders.length
      ? validOrders
          .map((o) => {
            const rest = Math.max(safeNum(o.total) - safeNum(o.paid), 0);
            const isDone = o.stage === 'entregado';
            const isPending = !isDone && rest > 0;
            const waMsg = encodeURIComponent(
              `Hola ${o.customer}, te escribo de Coteria sobre tu pedido: ${o.product}.`
            );
            return `
              <div class="mobile-order-card ${isPending ? 'is-pending' : ''}" data-action="detail-order" data-id="${escapeHtml(o.docId)}">
                <div class="moc-top">
                  <div class="moc-left">
                    <strong>${escapeHtml(o.customer)}</strong>
                    <span>${escapeHtml(o.product)} · ${escapeHtml(o.delivery)}</span>
                  </div>
                  <div class="moc-right">
                    <strong>${formatMoney(o.total)}</strong>
                    ${
                      isDone
                        ? `<span class="moc-badge-done">Entregado ✓</span>`
                        : rest > 0
                        ? `<span class="moc-badge-pending">Falta ${formatMoney(rest)}</span>`
                        : `<span class="moc-badge-done">Pagado ✓</span>`
                    }
                  </div>
                </div>
                <div class="moc-actions">
                  <a class="moc-icon-btn" href="https://wa.me/${encodeURIComponent(o.phone)}?text=${waMsg}" target="_blank" rel="noopener noreferrer" data-action="stop-prop" aria-label="WhatsApp">✆</a>
                  <button type="button" class="moc-icon-btn" data-action="edit-order" data-id="${escapeHtml(o.docId)}" aria-label="Editar">✎</button>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="empty-box">No hay pedidos por atender. Toca el botón <strong>+</strong> para crear uno.</div>`;
  }

  function renderOverview() {
    const validOrders = orders.filter((o) => o && o.stage !== 'cancelado');
    const totalSales = validOrders.reduce((acc, o) => acc + safeNum(o.total), 0);
    const totalCost = validOrders.reduce((acc, o) => acc + safeNum(o.costTotal), 0);
    const netProfit = totalSales - totalCost;
    const totalCollected = validOrders.reduce((acc, o) => acc + safeNum(o.paid), 0);
    const totalPending = Math.max(totalSales - totalCollected, 0);

    const kpiContainer = document.getElementById('overviewKpis');
    if (kpiContainer) {
      kpiContainer.innerHTML = `
        <div class="kpi-card" style="--stagger:0">
          <div class="kpi-label">Ventas Totales Activas</div>
          <div class="kpi-val" data-usd="${totalSales}">${formatMoney(totalSales)}</div>
          <span class="badge badge-forest">${validOrders.length} pedidos válidos</span>
        </div>
        <div class="kpi-card" style="--stagger:1">
          <div class="kpi-label">Ganancia Neta Real</div>
          <div class="kpi-val" data-usd="${netProfit}">${formatMoney(netProfit)}</div>
          <span class="badge badge-forest">Descontando costos de mercancía</span>
        </div>
        <div class="kpi-card" style="--stagger:2">
          <div class="kpi-label">Cobrado en Caja</div>
          <div class="kpi-val" data-usd="${totalCollected}">${formatMoney(totalCollected)}</div>
          <span class="badge badge-dark">Dinero ya recibido</span>
        </div>
        <div class="kpi-card" style="--stagger:3">
          <div class="kpi-label">Por Cobrar (Abonos)</div>
          <div class="kpi-val" data-usd="${totalPending}">${formatMoney(totalPending)}</div>
          <span class="badge badge-terracotta">Saldos pendientes</span>
        </div>
      `;
      animateNumbers(kpiContainer);
    }

    const byStage = [
      { label: 'Cotizando', val: orders.filter((o) => o.stage === 'cotizando').reduce((a, b) => a + safeNum(b.total), 0), color: 'var(--color-ochre)' },
      { label: 'Apartado', val: orders.filter((o) => o.stage === 'apartado').reduce((a, b) => a + safeNum(b.total), 0), color: 'var(--color-forest)' },
      { label: 'Por Entregar', val: orders.filter((o) => o.stage === 'entregar').reduce((a, b) => a + safeNum(b.total), 0), color: 'var(--color-terracotta)' },
      { label: 'Entregados', val: orders.filter((o) => o.stage === 'entregado').reduce((a, b) => a + safeNum(b.total), 0), color: 'var(--bg-dark)' }
    ];
    const maxStage = Math.max(...byStage.map((s) => s.val), 0);

    const revenueChartEl = document.getElementById('revenueChart');
    if (revenueChartEl) {
      revenueChartEl.innerHTML = byStage
        .map((s) => {
          const pct = maxStage > 0 ? Math.max(Math.round((s.val / maxStage) * 100), s.val > 0 ? 8 : 4) : 4;
          return `
            <div class="bar-col">
              <span class="bar-val">${formatMoney(s.val)}</span>
              <div class="bar-fill" style="height:${pct}%; background:${s.val > 0 ? s.color : 'var(--bg-track)'}"></div>
              <span class="bar-label">${s.label}</span>
            </div>
          `;
        })
        .join('');
    }

    const goal = safeNum(settings.monthlyGoal);
    const pctGoal = goal > 0 ? Math.min(Math.round((totalSales / goal) * 100), 100) : 0;

    const quotaPercentEl = document.getElementById('quotaPercent');
    const quotaCircleEl = document.getElementById('quotaCircle');
    const quotaAmountEl = document.getElementById('quotaAmount');
    if (quotaPercentEl) quotaPercentEl.textContent = `${pctGoal}%`;
    if (quotaCircleEl) {
      quotaCircleEl.style.background = `conic-gradient(var(--color-forest) 0% ${pctGoal}%, var(--bg-track) ${pctGoal}% 100%)`;
    }
    if (quotaAmountEl) quotaAmountEl.textContent = `${formatMoney(totalSales)} / ${formatMoney(goal)}`;

    const activePipe = orders.filter((o) => STAGES.includes(o.stage));
    const sum = activePipe.length;
    const cCot = activePipe.filter((o) => o.stage === 'cotizando').length;
    const cApa = activePipe.filter((o) => o.stage === 'apartado').length;
    const cEnt = activePipe.filter((o) => o.stage === 'entregar').length;

    const stageMixBarEl = document.getElementById('stageMixBar');
    if (stageMixBarEl) {
      stageMixBarEl.innerHTML =
        sum > 0
          ? `
            <div style="width:${(cCot / sum) * 100}%; background: var(--color-ochre)"></div>
            <div style="width:${(cApa / sum) * 100}%; background: var(--color-forest)"></div>
            <div style="width:${(cEnt / sum) * 100}%; background: var(--color-terracotta)"></div>
          `
          : '';
    }

    const urgent = orders.filter((o) => o && o.stage !== 'cancelado');
    const hotDealsEl = document.getElementById('hotDealsGrid');
    if (hotDealsEl) {
      hotDealsEl.innerHTML = urgent.length
        ? urgent
            .map((o) => {
              const pending = Math.max(safeNum(o.total) - safeNum(o.paid), 0);
              const isClosed = o.stage === 'entregado';
              return `
                <div class="deal-highlight ${isClosed ? 'is-closed' : ''}" data-action="detail-order" data-id="${escapeHtml(o.docId)}">
                  <div class="top-meta">
                    <span>${escapeHtml(o.id)} · ${escapeHtml(String(o.stage).toUpperCase())}</span>
                    <span>${escapeHtml(o.method)}</span>
                  </div>
                  <h4>${escapeHtml(o.product)}</h4>
                  <div style="font-size:13px; opacity:0.9">${escapeHtml(o.customer)} · ${escapeHtml(o.delivery)}</div>
                  <div class="amount">${formatMoney(o.total)}</div>
                  <div style="font-size:11px; margin-top:4px; opacity:0.95">
                    ${isClosed ? 'Entregado y cerrado ✓' : pending > 0 ? `Falta cobrar: ${formatMoney(pending)}` : 'Pagado completo ✓'}
                  </div>
                </div>
              `;
            })
            .join('')
        : `
          <div class="empty-box">
            Aún no tienes pedidos en curso en Coteria. Usa <strong>+ Producto</strong> para cargar tu catálogo y <strong>+ Nuevo Pedido</strong> para registrar tu primera venta.
          </div>
        `;
    }

    renderMobileOverview();
  }

  function renderPipeline() {
    const query = (document.getElementById('searchOrdersInput')?.value || '').toLowerCase();

    STAGES.forEach((stage) => {
      const list = orders.filter(
        (o) =>
          o &&
          o.stage === stage &&
          (String(o.customer || '').toLowerCase().includes(query) ||
            String(o.product || '').toLowerCase().includes(query))
      );
      const countEl = document.getElementById(`count-${stage}`);
      const colEl = document.getElementById(`col-${stage}`);
      if (countEl) countEl.textContent = list.length;
      if (colEl) {
        colEl.innerHTML =
          list
            .map((o) => {
              const pending = Math.max(safeNum(o.total) - safeNum(o.paid), 0);
              const stageClass = `stage-${escapeHtml(o.stage)}`;
              return `
                <div class="k-card ${stageClass}" draggable="true" data-drag-id="${escapeHtml(o.docId)}" data-action="detail-order" data-id="${escapeHtml(o.docId)}">
                  <div class="k-card-title">${escapeHtml(o.product)}</div>
                  <div class="k-card-sub">${escapeHtml(o.customer)} · ${escapeHtml(o.delivery)}</div>
                  <div style="margin-top:8px;">
                    <span class="badge ${pending > 0 ? 'badge-ochre' : 'badge-forest'}">
                      ${pending > 0 ? `Debe ${formatMoney(pending)}` : 'Solvente'}
                    </span>
                    <span class="badge badge-dark">${escapeHtml(o.method)}</span>
                  </div>
                  <div class="k-card-footer">
                    <strong>${formatMoney(o.total)}</strong>
                    <div class="k-card-actions">
                      <button type="button" class="mini-move-btn" title="Editar pedido" data-action="edit-order" data-id="${escapeHtml(o.docId)}">✎</button>
                      ${stage !== 'cotizando' ? `<button type="button" class="mini-move-btn" data-action="move-order" data-dir="-1" data-id="${escapeHtml(o.docId)}">←</button>` : ''}
                      ${stage !== 'entregar' ? `<button type="button" class="mini-move-btn" data-action="move-order" data-dir="1" data-id="${escapeHtml(o.docId)}">Avanzar →</button>` : ''}
                      ${stage === 'entregar' ? `<button type="button" class="mini-move-btn" data-action="stage-order" data-stage="entregado" data-id="${escapeHtml(o.docId)}">✓ Cerrar</button>` : ''}
                    </div>
                  </div>
                </div>
              `;
            })
            .join('') || '<p class="subtitle" style="padding:12px;">Sin pedidos en esta columna</p>';
      }
    });

    const wonCount = orders.filter((o) => o.stage === 'entregado').length;
    const lostCount = orders.filter((o) => o.stage === 'cancelado').length;
    const wonEl = document.getElementById('count-entregado-text');
    const lostEl = document.getElementById('count-cancelado-text');
    if (wonEl) wonEl.textContent = `${wonCount} pedidos completados`;
    if (lostEl) lostEl.textContent = `${lostCount} pedidos cancelados`;
  }

  function renderInventory() {
    const totalUnits = products.reduce((a, p) => a + safeNum(p.stock), 0);
    const capitalCost = products.reduce((a, p) => a + safeNum(p.cost) * safeNum(p.stock), 0);
    const potentialRevenue = products.reduce((a, p) => a + safeNum(p.price) * safeNum(p.stock), 0);

    const kpiContainer = document.getElementById('inventoryKpis');
    if (kpiContainer) {
      kpiContainer.innerHTML = `
        <div class="kpi-card" style="--stagger:0">
          <div class="kpi-label">Unidades en Stock</div>
          <div class="kpi-val">${totalUnits} unds</div>
          <span class="badge badge-dark">${products.length} referencias</span>
        </div>
        <div class="kpi-card" style="--stagger:1">
          <div class="kpi-label">Capital Invertido en Stock</div>
          <div class="kpi-val" data-usd="${capitalCost}">${formatMoney(capitalCost)}</div>
          <span class="badge badge-ochre">Costo de mercancía</span>
        </div>
        <div class="kpi-card" style="--stagger:2">
          <div class="kpi-label">Venta Proyectada del Stock</div>
          <div class="kpi-val" data-usd="${potentialRevenue}">${formatMoney(potentialRevenue)}</div>
          <span class="badge badge-forest">Ganancia potencial: ${formatMoney(potentialRevenue - capitalCost)}</span>
        </div>
      `;
      animateNumbers(kpiContainer);
    }

    const tbody = document.getElementById('inventoryTableBody');
    if (tbody) {
      tbody.innerHTML = products.length
        ? products
            .map((p) => {
              const margin = safeNum(p.price) - safeNum(p.cost);
              return `
                <tr>
                  <td><strong>${escapeHtml(p.name)}</strong></td>
                  <td><span class="badge badge-dark">${escapeHtml(p.category)}</span></td>
                  <td>${formatMoney(p.cost)}</td>
                  <td><strong>${formatMoney(p.price)}</strong></td>
                  <td><span class="badge badge-forest">+${formatMoney(margin)}</span></td>
                  <td>
                    <span class="badge ${safeNum(p.stock) <= 3 ? 'badge-terracotta' : 'badge-forest'}">
                      ${safeNum(p.stock)} disp.
                    </span>
                  </td>
                  <td>
                    <button type="button" class="mini-move-btn" data-action="stock-delta" data-delta="1" data-id="${escapeHtml(p.id)}">+1</button>
                    <button type="button" class="mini-move-btn" data-action="stock-delta" data-delta="-1" data-id="${escapeHtml(p.id)}">-1</button>
                    <button type="button" class="mini-move-btn" data-action="edit-product" data-id="${escapeHtml(p.id)}">Editar</button>
                    <button type="button" class="mini-move-btn danger" data-action="delete-product" data-id="${escapeHtml(p.id)}">Eliminar</button>
                  </td>
                </tr>
              `;
            })
            .join('')
        : `
          <tr>
            <td colspan="7" style="text-align:center; padding:24px; color:var(--text-secondary);">
              Tu inventario en Coteria está vacío. Pulsa <strong>+ Agregar Producto</strong> para cargar tu mercancía con costo y precio real.
            </td>
          </tr>
        `;
    }
  }

  function renderCustomers() {
    const map = {};
    orders
      .filter((o) => o && o.stage !== 'cancelado')
      .forEach((o) => {
        const key = String(o.customer || '').trim();
        if (!key) return;
        if (!map[key]) {
          map[key] = {
            name: key,
            phone: o.phone || '',
            segment: o.segment || 'Detal',
            delivery: o.delivery || '',
            totalSpent: 0,
            orders: []
          };
        }
        map[key].totalSpent += safeNum(o.total);
        map[key].orders.push(o);
      });

    let customers = Object.values(map);
    if (customerSegmentFilter !== 'all') {
      customers = customers.filter((c) => c.segment === customerSegmentFilter);
    }

    if (!customers.find((c) => c.name === selectedCustomerName) && customers.length) {
      selectedCustomerName = customers[0].name;
    }

    const activeCust = customers.find((c) => c.name === selectedCustomerName);
    const detailEl = document.getElementById('customerDetailPanel');

    if (detailEl) {
      if (activeCust) {
        const waText = encodeURIComponent(
          `Hola ${activeCust.name}, te escribo de Coteria respecto a tu pedido.`
        );
        detailEl.innerHTML = `
          <span class="badge badge-forest">${escapeHtml(activeCust.segment)}</span>
          <h2 style="margin:10px 0 4px;">${escapeHtml(activeCust.name)}</h2>
          <p class="subtitle">📍 ${escapeHtml(activeCust.delivery)}</p>
          <p class="subtitle" style="margin-bottom:14px;">📱 +${escapeHtml(activeCust.phone)}</p>
          <div style="background:var(--bg-canvas); padding:14px; border-radius:14px; margin-bottom:14px;">
            <div class="subtitle">Total comprado</div>
            <strong style="font-size:22px;">${formatMoney(activeCust.totalSpent)}</strong>
          </div>
          <a href="https://wa.me/${encodeURIComponent(activeCust.phone)}?text=${waText}" target="_blank" rel="noopener noreferrer" class="btn-primary">
            Escribir por WhatsApp
          </a>
          <h4 style="margin:16px 0 8px; font-size:13px;">Historial de Pedidos (${activeCust.orders.length})</h4>
          ${activeCust.orders
            .map(
              (ord) => `
                <div style="padding:8px 0; border-top:1px solid var(--border-subtle); font-size:12px; display:flex; justify-content:space-between; gap:8px;">
                  <span><strong>${escapeHtml(ord.product)}</strong></span>
                  <span>${formatMoney(ord.total)}</span>
                </div>
              `
            )
            .join('')}
        `;
      } else {
        detailEl.innerHTML = `<p class="subtitle">No hay clientes registrados aún. Al crear pedidos aparecerán aquí automáticamente.</p>`;
      }
    }

    const listGridEl = document.getElementById('customerListGrid');
    if (listGridEl) {
      listGridEl.innerHTML = customers.length
        ? customers
            .map(
              (c) => `
                <div class="cust-item ${c.name === selectedCustomerName ? 'selected' : ''}" data-action="select-customer" data-name="${escapeHtml(c.name)}">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <strong>${escapeHtml(c.name)}</strong>
                    <span class="badge badge-ochre">${escapeHtml(c.segment)}</span>
                  </div>
                  <div class="subtitle">${escapeHtml(c.delivery)}</div>
                  <div style="margin-top:10px; font-weight:700;">${formatMoney(c.totalSpent)} <span class="subtitle">(${c.orders.length} ped.)</span></div>
                </div>
              `
            )
            .join('')
        : `<div class="empty-box">Cartera vacía. Registra un pedido para crear la ficha del cliente.</div>`;
    }
  }

  function renderFinance() {
    const valid = orders.filter((o) => o && o.stage !== 'cancelado');
    const totalSales = valid.reduce((a, b) => a + safeNum(b.total), 0);
    const totalPaid = valid.reduce((a, b) => a + safeNum(b.paid), 0);
    const totalDue = Math.max(totalSales - totalPaid, 0);

    const rateLabel =
      settings.activeCurrency === 'COP'
        ? `COP ${safeNum(settings.copRate).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`
        : `Bs. ${safeNum(settings.exchangeRate).toFixed(2)}`;

    const kpiContainer = document.getElementById('financeKpis');
    if (kpiContainer) {
      kpiContainer.innerHTML = `
        <div class="kpi-card" style="--stagger:0">
          <div class="kpi-label">Recaudado Total</div>
          <div class="kpi-val" data-usd="${totalPaid}">${formatMoney(totalPaid)}</div>
          <span class="badge badge-forest">Confirmado en caja</span>
        </div>
        <div class="kpi-card" style="--stagger:1">
          <div class="kpi-label">Cuentas por Cobrar</div>
          <div class="kpi-val" data-usd="${totalDue}">${formatMoney(totalDue)}</div>
          <span class="badge badge-terracotta">Saldos pendientes</span>
        </div>
        <div class="kpi-card" style="--stagger:2">
          <div class="kpi-label">Tasa Activa (${settings.activeCurrency === 'COP' ? 'COP/$' : 'Bs/$'})</div>
          <div class="kpi-val">${rateLabel}</div>
          <span class="badge badge-dark">Conversión en vivo</span>
        </div>
      `;
      animateNumbers(kpiContainer);
    }

    const filterEl = document.getElementById('financeStatusFilter');
    const filter = filterEl ? filterEl.value : 'all';
    let filtered = valid;
    if (filter === 'pending') filtered = valid.filter((o) => safeNum(o.total) - safeNum(o.paid) > 0);
    if (filter === 'paid') filtered = valid.filter((o) => safeNum(o.total) - safeNum(o.paid) <= 0);
    if (filter === 'canceled') filtered = orders.filter((o) => o && o.stage === 'cancelado');

    const tbody = document.getElementById('financeTableBody');
    if (tbody) {
      tbody.innerHTML = filtered.length
        ? filtered
            .map((o) => {
              const rest = Math.max(safeNum(o.total) - safeNum(o.paid), 0);
              const isCanceled = o.stage === 'cancelado';
              return `
                <tr>
                  <td><strong>${escapeHtml(o.id)}</strong></td>
                  <td>${escapeHtml(o.customer)}</td>
                  <td>${escapeHtml(o.product)}</td>
                  <td>${escapeHtml(o.method)}</td>
                  <td>${formatMoney(o.total)}</td>
                  <td>${formatMoney(o.paid)}</td>
                  <td><strong>${formatMoney(rest)}</strong></td>
                  <td>
                    <span class="badge ${isCanceled ? 'badge-terracotta' : rest <= 0 ? 'badge-forest' : 'badge-ochre'}">
                      ${isCanceled ? 'Cancelado' : rest <= 0 ? 'Pagado' : 'Abonado'}
                    </span>
                  </td>
                  <td>
                    <button type="button" class="mini-move-btn" data-action="detail-order" data-id="${escapeHtml(o.docId)}">Abonar / Nota</button>
                    <button type="button" class="mini-move-btn" data-action="edit-order" data-id="${escapeHtml(o.docId)}">Editar</button>
                    <button type="button" class="mini-move-btn danger" data-action="delete-order" data-id="${escapeHtml(o.docId)}">✕</button>
                  </td>
                </tr>
              `;
            })
            .join('')
        : `
          <tr>
            <td colspan="9" style="text-align:center; padding:24px; color:var(--text-secondary);">
              No hay movimientos registrados para este filtro.
            </td>
          </tr>
        `;
    }
  }

  function renderGrowth() {
    const valid = orders.filter((o) => o && o.stage !== 'cancelado');
    const total = valid.reduce((a, b) => a + safeNum(b.total), 0);
    const totalCost = valid.reduce((a, b) => a + safeNum(b.costTotal), 0);
    const netProfit = total - totalCost;
    const avgTicket = valid.length > 0 ? total / valid.length : 0;
    const marginPct = total > 0 ? Math.round((netProfit / total) * 100) : 0;

    const kpiContainer = document.getElementById('growthKpis');
    if (kpiContainer) {
      kpiContainer.innerHTML = `
        <div class="kpi-card" style="--stagger:0">
          <div class="kpi-label">Ticket Promedio</div>
          <div class="kpi-val" data-usd="${avgTicket}">${formatMoney(avgTicket)}</div>
          <span class="badge badge-forest">Promedio por venta</span>
        </div>
        <div class="kpi-card" style="--stagger:1">
          <div class="kpi-label">Ganancia Neta Acumulada</div>
          <div class="kpi-val" data-usd="${netProfit}">${formatMoney(netProfit)}</div>
          <span class="badge badge-ochre">Margen real: ${marginPct}%</span>
        </div>
      `;
      animateNumbers(kpiContainer);
    }

    const segments = [
      { name: 'Mayorista', color: 'var(--color-forest)' },
      { name: 'Frecuente', color: 'var(--color-ochre)' },
      { name: 'Detal', color: 'var(--color-terracotta)' }
    ];

    const segEl = document.getElementById('segmentBreakdown');
    if (segEl) {
      segEl.innerHTML = segments
        .map((s) => {
          const sum = valid.filter((o) => o.segment === s.name).reduce((a, b) => a + safeNum(b.total), 0);
          const pct = total > 0 ? Math.round((sum / total) * 100) : 0;
          return `
            <div class="progress-row">
              <div class="progress-row-head">
                <span>${s.name}</span>
                <span>${formatMoney(sum)} (${pct}%)</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%; background:${s.color}"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    const channels = ['WhatsApp', 'Instagram', 'TikTok', 'Referido', 'Marketplace'];
    const chEl = document.getElementById('channelsList');
    if (chEl) {
      chEl.innerHTML = channels
        .map((ch) => {
          const count = valid.filter((o) => o.channel === ch).length;
          const pct = valid.length > 0 ? Math.round((count / valid.length) * 100) : 0;
          return `
            <div class="progress-row">
              <div class="progress-row-head">
                <span>${ch}</span>
                <span>${count} ventas (${pct}%)</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%; background:var(--bg-dark)"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  const VIEW_RENDERERS = {
    overview: renderOverview,
    pipeline: renderPipeline,
    inventory: renderInventory,
    customers: renderCustomers,
    finance: renderFinance,
    growth: renderGrowth
  };

  function renderActiveView() {
    try {
      const fn = VIEW_RENDERERS[activeTab];
      if (fn) fn();
      syncProductSelectOptions();
    } catch (err) {
      console.error('Error al renderizar vista:', err);
    }
  }

  // ==========================================
  // 7. MODALES Y DETALLE
  // ==========================================
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => el.classList.add('visible'));
    });
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('visible');
    const delay = REDUCED_MOTION.matches ? 0 : 240;
    setTimeout(() => {
      if (!el.classList.contains('visible')) el.classList.remove('open');
    }, delay);
  }

  function openMobileSettingsModal() {
    const mRate = document.getElementById('mRateInput');
    const mCop = document.getElementById('mCopRateInput');
    const mGoal = document.getElementById('mGoalInput');
    if (mRate) mRate.value = settings.exchangeRate || '';
    if (mCop) mCop.value = settings.copRate || '';
    if (mGoal) mGoal.value = settings.monthlyGoal || '';
    openModal('mobileSettingsModal');
  }

  function openThemePickerModal() {
    const container = document.getElementById('themeOptionsList');
    if (!container) return;
    container.innerHTML = THEMES.map(
      (t) => `
        <button type="button" class="theme-option ${t.id === currentTheme ? 'active' : ''}" data-action="select-theme" data-theme-id="${escapeHtml(t.id)}">
          <div>
            <strong style="display:block; font-size:14px;">${escapeHtml(t.name)}</strong>
            <span class="subtitle" style="font-size:12px;">${escapeHtml(t.desc)}</span>
          </div>
          <div class="theme-swatches">
            ${t.swatches.map((hex) => `<span class="swatch-dot" style="background:${escapeHtml(hex)}"></span>`).join('')}
          </div>
        </button>
      `
    ).join('');
    openModal('themeModal');
  }

  function openCreateOrderModal() {
    syncProductSelectOptions();
    const form = document.getElementById('orderForm');
    if (!form) return;
    form.reset();
    document.getElementById('orderIdField').value = '';
    document.getElementById('orderModalTitle').textContent = 'Registrar Nuevo Pedido';
    document.getElementById('orderSubmitBtn').textContent = 'Guardar Pedido';
    document.getElementById('orderStageSelect').value = 'auto';
    openModal('orderFormModal');
  }

  function openEditOrder(docId) {
    const o = findOrder(docId);
    if (!o) return;
    closeModal('detailModal');
    syncProductSelectOptions();

    const form = document.getElementById('orderForm');
    if (!form) return;
    form.reset();
    document.getElementById('orderIdField').value = o.docId;
    document.getElementById('orderModalTitle').textContent = `Editar Pedido ${o.id}`;
    document.getElementById('orderSubmitBtn').textContent = 'Guardar Cambios';

    form.elements.customer.value = o.customer || '';
    form.elements.phone.value = o.phone || '';
    form.elements.qty.value = o.qty || 1;
    form.elements.product.value = o.product || '';
    form.elements.unitCost.value = safeNum(o.costTotal).toFixed(2);
    form.elements.total.value = safeNum(o.total).toFixed(2);
    form.elements.paid.value = safeNum(o.paid).toFixed(2);
    form.elements.stage.value = o.stage || 'cotizando';
    form.elements.segment.value = o.segment || 'Detal';
    form.elements.method.value = o.method || 'Pago Móvil';
    form.elements.channel.value = o.channel || 'WhatsApp';
    form.elements.delivery.value = o.delivery || '';

    openModal('orderFormModal');
  }

  function openCreateProductModal() {
    const form = document.getElementById('productForm');
    if (!form) return;
    form.reset();
    document.getElementById('productIdField').value = '';
    document.getElementById('productModalTitle').textContent = 'Agregar Producto al Catálogo';
    document.getElementById('productSubmitBtn').textContent = 'Guardar Producto';
    openModal('productFormModal');
  }

  function openEditProduct(id) {
    const p = products.find((item) => item.id === id);
    if (!p) return;
    const form = document.getElementById('productForm');
    if (!form) return;
    form.reset();
    document.getElementById('productIdField').value = p.id;
    document.getElementById('productModalTitle').textContent = 'Editar Producto';
    document.getElementById('productSubmitBtn').textContent = 'Guardar Cambios';

    form.elements.name.value = p.name || '';
    form.elements.category.value = p.category || '';
    form.elements.stock.value = safeNum(p.stock);
    form.elements.cost.value = safeNum(p.cost).toFixed(2);
    form.elements.price.value = safeNum(p.price).toFixed(2);
    openModal('productFormModal');
  }

  function openOrderDetail(docId, justPaid = false) {
    const o = findOrder(docId);
    if (!o) return;

    const total = safeNum(o.total);
    const paid = safeNum(o.paid);
    const rest = Math.max(total - paid, 0);
    const isPaidFull = total > 0 && rest <= 0;
    const rate = safeNum(settings.exchangeRate);
    const copRate = safeNum(settings.copRate);
    const bsTotal = (total * rate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const bsRest = (rest * rate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const copTotal = (total * copRate).toLocaleString('es-CO', { maximumFractionDigits: 0 });
    const copRest = (rest * copRate).toLocaleString('es-CO', { maximumFractionDigits: 0 });

    const extraTotalTag = `${rate > 0 ? ` / Bs. ${bsTotal}` : ''}${copRate > 0 ? ` / COP ${copTotal}` : ''}`;
    const extraRestTag = `${rate > 0 ? ` / Bs. ${bsRest}` : ''}${copRate > 0 ? ` / COP ${copRest}` : ''}`;

    const msg = encodeURIComponent(
      `*NOTA DE ENTREGA ${o.id} — Coteria*\n` +
        `Cliente: ${o.customer}\n` +
        `Producto: ${o.product}\n` +
        `Total: $${total.toFixed(2)}${extraTotalTag}\n` +
        `Abonado: $${paid.toFixed(2)}\n` +
        `Saldo pendiente: $${rest.toFixed(2)}${extraRestTag}\n` +
        `Entrega: ${o.delivery}`
    );

    const historyHtml =
      (Array.isArray(o.payments) ? o.payments : [])
        .map(
          (p) => `
            <div style="display:flex; justify-content:space-between; font-size:12px; opacity:0.9; padding:4px 0;">
              <span>${escapeHtml(p.date)} · ${escapeHtml(p.method)}</span>
              <strong>+$${safeNum(p.amount).toFixed(2)}</strong>
            </div>
          `
        )
        .join('') || `<p style="font-size:12px; opacity:0.7;">Sin abonos registrados aún.</p>`;

    const detailContainer = document.getElementById('detailModalContent');
    if (!detailContainer) return;

    detailContainer.innerHTML = `
      <div class="modal-head">
        <span>Nota Digital ${escapeHtml(o.id)} (${escapeHtml(String(o.stage).toUpperCase())})</span>
        <button type="button" class="icon-close" data-close="detailModal" aria-label="Cerrar">✕</button>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:4px;">
        <h2 style="font-size:21px;">${escapeHtml(o.product)}</h2>
        ${isPaidFull ? `<span class="paid-stamp-badge ${justPaid ? 'just-updated' : ''}">PAGADO</span>` : ''}
      </div>
      <p style="opacity:0.8; font-size:13px; margin-bottom:14px;">${escapeHtml(o.customer)} · ${escapeHtml(o.delivery)}</p>

      <div style="background:rgba(255,255,255,0.08); padding:14px; border-radius:16px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:6px;">
          <span>Total del pedido:</span>
          <strong>$${total.toFixed(2)}${extraTotalTag}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:6px;">
          <span>Total abonado:</span>
          <strong class="${justPaid ? 'just-updated' : ''}">$${paid.toFixed(2)}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; gap:8px; padding-top:8px; border-top:1px solid rgba(255,255,255,0.15);">
          <span>Saldo por cobrar:</span>
          <strong style="color:#F3C66F;">$${rest.toFixed(2)}${extraRestTag}</strong>
        </div>
      </div>

      ${
        rest > 0 && o.stage !== 'cancelado'
          ? `
            <div style="margin-bottom:14px;">
              <strong style="font-size:12px;">Registrar Nuevo Abono ($):</strong>
              <form class="abono-form" id="partialPaymentForm" data-id="${escapeHtml(o.docId)}">
                <input type="number" step="0.01" min="0.01" max="${rest.toFixed(2)}" name="amount" placeholder="Monto $" required style="width:110px;" />
                <select name="method">
                  <option value="Pago Móvil">Pago Móvil</option>
                  <option value="Zelle">Zelle</option>
                  <option value="Binance USDT">Binance USDT</option>
                  <option value="Efectivo $">Efectivo $</option>
                  <option value="Pesos COP">Pesos COP</option>
                  <option value="Transferencia Bs">Transferencia Bs</option>
                </select>
                <button type="submit" class="btn-primary" style="background:#D1982D; color:#171715;">+ Abonar</button>
              </form>
            </div>
          `
          : ''
      }

      <div style="margin-bottom:16px;">
        <strong style="font-size:12px; display:block; margin-bottom:4px;">Historial de Pagos:</strong>
        ${historyHtml}
      </div>

      <div style="display:flex; flex-wrap:wrap; gap:8px; justify-content:space-between;">
        <a href="https://wa.me/${encodeURIComponent(o.phone)}?text=${msg}" target="_blank" rel="noopener noreferrer" class="btn-primary" style="background:#fff; color:#171715;">
          Enviar Nota por WhatsApp
        </a>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn-secondary" style="background:rgba(255,255,255,0.16); color:#fff; border:none;" data-action="edit-order" data-id="${escapeHtml(o.docId)}">
            Editar Pedido
          </button>
          <button type="button" class="btn-secondary" style="background:rgba(181,67,38,0.45); color:#fff; border:none;" data-action="delete-order" data-id="${escapeHtml(o.docId)}">
            Eliminar
          </button>
        </div>
      </div>
    `;

    openModal('detailModal');
  }

  // ==========================================
  // 8. ACCIONES DE NEGOCIO Y EVENTOS
  // ==========================================
  function setOrderStage(docId, newStage) {
    if (!currentUser) return;
    const order = findOrder(docId);
    if (!order || !ALL_STAGES.includes(newStage)) return;
    order.stage = newStage;
    renderActiveView();
    persistOrder(order);
  }

  function moveOrder(docId, dir) {
    const order = findOrder(docId);
    if (!order) return;
    const next = STAGES[STAGES.indexOf(order.stage) + dir];
    if (next) setOrderStage(order.docId, next);
  }

  function deleteOrder(docId) {
    if (!currentUser) return;
    const order = findOrder(docId);
    if (!order) return;
    if (!confirm('¿Seguro que deseas eliminar este pedido de Coteria?')) return;
    orders = orders.filter((o) => o.docId !== order.docId);
    closeModal('detailModal');
    renderActiveView();
    persistRemoveOrder(order.docId);
  }

  function adjustStock(id, delta) {
    if (!currentUser) return;
    const prod = products.find((p) => p.id === id);
    if (!prod) return;
    prod.stock = Math.max(0, safeNum(prod.stock) + delta);
    renderActiveView();
    persistProduct(prod);
  }

  function deleteProduct(id) {
    if (!currentUser) return;
    if (!confirm('¿Eliminar este producto del inventario?')) return;
    products = products.filter((p) => p.id !== id);
    renderActiveView();
    persistRemoveProduct(id);
  }

  function switchTab(tabId) {
    if (!VIEW_RENDERERS[tabId] || tabId === activeTab) return;
    activeTab = tabId;
    document.querySelectorAll('.view-section').forEach((sec) => sec.classList.remove('active'));
    document.querySelectorAll('.nav-pill, .rail-btn, .mnav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.getElementById(`view-${tabId}`)?.classList.add('active');
    renderActiveView();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop.open').forEach((m) => closeModal(m.id));
    }
  });

  document.addEventListener('click', (e) => {
    const stopEl = e.target.closest('[data-action="stop-prop"]');
    if (stopEl) {
      e.stopPropagation();
      return;
    }

    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      switchTab(tabBtn.dataset.tab);
      return;
    }

    const closeBtn = e.target.closest('[data-close]');
    if (closeBtn) {
      closeModal(closeBtn.dataset.close);
      return;
    }

    if (e.target.classList.contains('modal-backdrop')) {
      closeModal(e.target.id);
      return;
    }

    const filterBtn = e.target.closest('#customerFilters .filter-pill');
    if (filterBtn) {
      document.querySelectorAll('#customerFilters .filter-pill').forEach((b) => b.classList.remove('active'));
      filterBtn.classList.add('active');
      customerSegmentFilter = filterBtn.dataset.segment;
      renderCustomers();
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    e.stopPropagation();
    const { action, id, dir, stage, delta, name, themeId } = actionEl.dataset;
    switch (action) {
      case 'open-theme-picker':
        openThemePickerModal();
        break;
      case 'select-theme':
        applyTheme(themeId, true);
        openThemePickerModal();
        break;
      case 'logout':
        handleLogout();
        break;
      case 'open-mobile-settings':
        if (!currentUser) return;
        openMobileSettingsModal();
        break;
      case 'trigger-export':
        document.getElementById('btnExportBackup')?.click();
        break;
      case 'trigger-import':
        document.getElementById('btnImportBackup')?.click();
        break;
      case 'trigger-reset':
        closeModal('mobileSettingsModal');
        document.getElementById('btnResetSystem')?.click();
        break;
      case 'open-new-order':
        if (!currentUser) return;
        openCreateOrderModal();
        break;
      case 'open-new-product':
        if (!currentUser) return;
        openCreateProductModal();
        break;
      case 'detail-order':
        openOrderDetail(id);
        break;
      case 'edit-order':
        openEditOrder(id);
        break;
      case 'move-order':
        moveOrder(id, Number(dir));
        break;
      case 'stage-order':
        setOrderStage(id, stage);
        break;
      case 'delete-order':
        deleteOrder(id);
        break;
      case 'stock-delta':
        adjustStock(id, Number(delta));
        break;
      case 'edit-product':
        openEditProduct(id);
        break;
      case 'delete-product':
        deleteProduct(id);
        break;
      case 'select-customer':
        selectedCustomerName = name;
        renderCustomers();
        break;
    }
  });

  // Drag & Drop Kanban
  document.addEventListener('dragstart', (e) => {
    const card = e.target.closest('[data-drag-id]');
    if (!card) return;
    draggedOrderId = card.dataset.dragId;
    card.classList.add('dragging');
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });

  document.addEventListener('dragend', () => {
    draggedOrderId = null;
    document.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
    document.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
  });

  document.querySelectorAll('.kanban-col, .drop-zone').forEach((zone) => {
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('drag-over');
    });
    zone.addEventListener('dragleave', (e) => {
      if (!zone.contains(e.relatedTarget)) zone.classList.remove('drag-over');
    });
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      if (draggedOrderId && zone.dataset.stage) {
        setOrderStage(draggedOrderId, zone.dataset.stage);
        draggedOrderId = null;
      }
    });
  });

  // Controles superiores y filtros con debounce
  const debouncedRenderActive = debounce(renderActiveView, 140);
  const debouncedRenderOverview = debounce(renderOverview, 140);
  const debouncedRenderPipeline = debounce(renderPipeline, 120);

  if (rateInput) {
    rateInput.addEventListener('input', (e) => {
      if (!currentUser) return;
      settings.exchangeRate = Math.max(parseFloat(e.target.value) || 0, 0);
      schedulePersistSettings(500);
      debouncedRenderActive();
    });
  }

  if (copRateInput) {
    copRateInput.addEventListener('input', (e) => {
      if (!currentUser) return;
      settings.copRate = Math.max(parseFloat(e.target.value) || 0, 0);
      schedulePersistSettings(500);
      debouncedRenderActive();
    });
  }

  if (monthlyGoalInput) {
    monthlyGoalInput.addEventListener('input', (e) => {
      if (!currentUser) return;
      settings.monthlyGoal = Math.max(parseFloat(e.target.value) || 0, 0);
      schedulePersistSettings(500);
      debouncedRenderOverview();
    });
  }

  updateCurrencyButtonLabel();

  function cycleCurrency() {
    if (!currentUser) return;
    const nextIdx = (CURRENCIES.indexOf(settings.activeCurrency) + 1) % CURRENCIES.length;
    settings.activeCurrency = CURRENCIES[nextIdx];
    updateCurrencyButtonLabel();
    renderActiveView();
    schedulePersistSettings(250);
  }

  document.getElementById('toggleCurrencyBtn')?.addEventListener('click', cycleCurrency);
  document.getElementById('mobileCurrencyChip')?.addEventListener('click', cycleCurrency);

  document.getElementById('mobileSettingsForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentUser) return;
    const fd = new FormData(e.target);
    settings.exchangeRate = Math.max(parseFloat(fd.get('exchangeRate')) || 0, 0);
    settings.copRate = Math.max(parseFloat(fd.get('copRate')) || 0, 0);
    settings.monthlyGoal = Math.max(parseFloat(fd.get('monthlyGoal')) || 0, 0);
    if (rateInput) rateInput.value = settings.exchangeRate || '';
    if (copRateInput) copRateInput.value = settings.copRate || '';
    if (monthlyGoalInput) monthlyGoalInput.value = settings.monthlyGoal || '';
    clearTimeout(settingsSaveTimer);
    persistSettings();
    closeModal('mobileSettingsModal');
    renderActiveView();
  });

  document.getElementById('searchOrdersInput')?.addEventListener('input', debouncedRenderPipeline);
  document.getElementById('financeStatusFilter')?.addEventListener('change', renderFinance);

  const orderProductSelect = document.getElementById('orderProductSelect');
  const orderQtyInput = document.getElementById('orderQtyInput');

  function syncProductToOrderForm() {
    if (!orderProductSelect || !orderQtyInput) return;
    const prod = products.find((p) => p.id === orderProductSelect.value);
    const qty = Math.max(parseInt(orderQtyInput.value, 10) || 1, 1);
    if (!prod) return;
    document.getElementById('orderProductNameInput').value = `${qty}x ${prod.name}`;
    document.getElementById('orderCostInput').value = (safeNum(prod.cost) * qty).toFixed(2);
    document.getElementById('orderTotalInput').value = (safeNum(prod.price) * qty).toFixed(2);
  }

  orderProductSelect?.addEventListener('change', syncProductToOrderForm);
  orderQtyInput?.addEventListener('input', syncProductToOrderForm);

  document.getElementById('productForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentUser) return;
    const fd = new FormData(e.target);
    const editId = fd.get('productId');
    const payload = {
      name: String(fd.get('name') || '').trim(),
      category: String(fd.get('category') || '').trim(),
      stock: Math.max(parseInt(fd.get('stock'), 10) || 0, 0),
      cost: Math.max(parseFloat(fd.get('cost')) || 0, 0),
      price: Math.max(parseFloat(fd.get('price')) || 0, 0)
    };

    let savedProd;
    if (editId) {
      const idx = products.findIndex((p) => p.id === editId);
      if (idx === -1) return;
      savedProd = { ...products[idx], ...payload };
      products[idx] = savedProd;
    } else {
      savedProd = {
        id: generateProductId(),
        ...payload,
        createdAtMs: Date.now()
      };
      products.unshift(savedProd);
    }

    e.target.reset();
    closeModal('productFormModal');
    renderActiveView();
    persistProduct(savedProd);
  });

  document.getElementById('orderForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentUser) return;
    const fd = new FormData(e.target);
    const editDocId = fd.get('orderId');
    const total = Math.max(parseFloat(fd.get('total')) || 0, 0);
    const paid = Math.min(Math.max(parseFloat(fd.get('paid')) || 0, 0), total);
    const costTotal = Math.max(parseFloat(fd.get('unitCost')) || 0, 0);
    const qty = Math.max(parseInt(fd.get('qty'), 10) || 1, 1);
    const selectedStage = fd.get('stage');
    const autoStage = paid >= total && total > 0 ? 'entregar' : paid > 0 ? 'apartado' : 'cotizando';
    const finalStage = selectedStage === 'auto' ? autoStage : selectedStage;
    const today = new Date().toLocaleDateString('es-VE');

    let savedOrder;
    if (editDocId) {
      const idx = orders.findIndex((o) => o.docId === editDocId || o.id === editDocId);
      if (idx === -1) return;
      const prev = orders[idx];
      let updatedPayments = [...(Array.isArray(prev.payments) ? prev.payments : [])];
      if (paid !== safeNum(prev.paid)) {
        const diff = paid - safeNum(prev.paid);
        if (diff > 0) {
          updatedPayments.push({
            amount: diff,
            method: String(fd.get('method') || 'Pago Móvil'),
            date: `${today} (ajuste)`
          });
        } else {
          updatedPayments =
            paid > 0
              ? [{ amount: paid, method: String(fd.get('method') || 'Pago Móvil'), date: `${today} (editado)` }]
              : [];
        }
      }

      savedOrder = {
        ...prev,
        customer: String(fd.get('customer') || '').trim(),
        phone: String(fd.get('phone') || '').replace(/\D/g, ''),
        segment: String(fd.get('segment') || 'Detal'),
        product: String(fd.get('product') || '').trim(),
        qty,
        costTotal,
        total,
        paid,
        stage: ALL_STAGES.includes(finalStage) ? finalStage : prev.stage,
        method: String(fd.get('method') || 'Pago Móvil'),
        channel: String(fd.get('channel') || 'WhatsApp'),
        delivery: String(fd.get('delivery') || '').trim() || 'Acordar entrega',
        payments: updatedPayments
      };
      orders[idx] = savedOrder;
    } else {
      const prodId = fd.get('productId');
      if (prodId) {
        const prod = products.find((p) => p.id === prodId);
        if (prod) {
          prod.stock = Math.max(0, safeNum(prod.stock) - qty);
          persistProduct(prod);
        }
      }

      const nextNum =
        orders.reduce((max, o) => {
          const n = parseInt(String(o.id).replace(/\D/g, ''), 10) || 100;
          return Math.max(max, n);
        }, 100) + 1;

      savedOrder = {
        docId: generateOrderDocId(),
        id: `CT-${nextNum}`,
        customer: String(fd.get('customer') || '').trim(),
        phone: String(fd.get('phone') || '').replace(/\D/g, ''),
        segment: String(fd.get('segment') || 'Detal'),
        product: String(fd.get('product') || '').trim(),
        qty,
        costTotal,
        total,
        paid,
        stage: ALL_STAGES.includes(finalStage) ? finalStage : 'cotizando',
        method: String(fd.get('method') || 'Pago Móvil'),
        channel: String(fd.get('channel') || 'WhatsApp'),
        delivery: String(fd.get('delivery') || '').trim() || 'Acordar entrega',
        payments:
          paid > 0
            ? [{ amount: paid, method: String(fd.get('method') || 'Pago Móvil'), date: today }]
            : [],
        createdAtMs: Date.now()
      };
      orders.unshift(savedOrder);
    }

    e.target.reset();
    closeModal('orderFormModal');
    renderActiveView();
    persistOrder(savedOrder);
  });

  // Registro de abono parcial dentro del modal detalle
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'partialPaymentForm') return;
    e.preventDefault();
    if (!currentUser) return;
    const docId = e.target.dataset.id;
    const o = findOrder(docId);
    if (!o || o.stage === 'cancelado') return;

    const fd = new FormData(e.target);
    const amount = parseFloat(fd.get('amount')) || 0;
    const method = String(fd.get('method') || 'Pago Móvil');
    if (amount <= 0) return;

    o.paid = Math.min(safeNum(o.total), safeNum(o.paid) + amount);
    o.method = method;
    if (!Array.isArray(o.payments)) o.payments = [];
    o.payments.push({ amount, method, date: new Date().toLocaleDateString('es-VE') });

    if (o.stage !== 'entregado' && o.stage !== 'cancelado') {
      if (o.stage === 'cotizando') o.stage = 'apartado';
      if (o.paid >= safeNum(o.total)) o.stage = 'entregar';
    }

    renderActiveView();
    openOrderDetail(o.docId, true);
    persistOrder(o);
  });

  // ==========================================
  // 9. EXPORTACIÓN, RESPALDO Y REINICIO (SINCRONIZADOS)
  // ==========================================
  function downloadFile(content, mimeType, filename) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.getElementById('btnExportCsv')?.addEventListener('click', () => {
    const headers = ['Nota', 'Cliente', 'Telefono', 'Segmento', 'Producto', 'Costo_USD', 'Total_USD', 'Abonado_USD', 'Restante_USD', 'Metodo', 'Canal', 'Estado'];
    const rows = orders.map((o) => [
      o.id,
      `"${String(o.customer || '').replace(/"/g, '""')}"`,
      o.phone || '',
      o.segment || '',
      `"${String(o.product || '').replace(/"/g, '""')}"`,
      safeNum(o.costTotal).toFixed(2),
      safeNum(o.total).toFixed(2),
      safeNum(o.paid).toFixed(2),
      Math.max(safeNum(o.total) - safeNum(o.paid), 0).toFixed(2),
      o.method || '',
      o.channel || '',
      o.stage || ''
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    downloadFile(csv, 'text/csv;charset=utf-8;', `ventas_coteria_${new Date().toISOString().slice(0, 10)}.csv`);
  });

  document.getElementById('btnExportBackup')?.addEventListener('click', () => {
    const backup = JSON.stringify(
      {
        app: 'Coteria',
        orders: orders.map(toOrderPayload),
        products: products.map(toProductPayload),
        settings,
        exportedAt: new Date().toISOString()
      },
      null,
      2
    );
    downloadFile(backup, 'application/json', `respaldo_coteria_${new Date().toISOString().slice(0, 10)}.json`);
  });

  const importFileInput = document.getElementById('importFileInput');
  document.getElementById('btnImportBackup')?.addEventListener('click', () => importFileInput?.click());

  importFileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!Array.isArray(data.orders) || !Array.isArray(data.products)) {
          alert('El archivo JSON no tiene un formato válido de respaldo de Coteria.');
          return;
        }
        const seenOrderIds = new Set();
        const cleanOrders = data.orders
          .map((o, i) => {
            const norm = normalizeOrder(o, i);
            if (!norm) return null;
            if (seenOrderIds.has(norm.docId)) {
              norm.docId = `${norm.docId}_${i}`;
            }
            seenOrderIds.add(norm.docId);
            return norm;
          })
          .filter(Boolean);

        const seenProdIds = new Set();
        const cleanProducts = data.products
          .map((p, i) => {
            const norm = normalizeProduct(p, i);
            if (!norm) return null;
            if (seenProdIds.has(norm.id)) {
              norm.id = `${norm.id}_${i}`;
            }
            seenProdIds.add(norm.id);
            return norm;
          })
          .filter(Boolean);

        if (
          !confirm(
            `Se subirán ${cleanOrders.length} pedidos y ${cleanProducts.length} productos a tu cuenta en la nube, reemplazando los actuales. ¿Continuar?`
          )
        ) {
          return;
        }

        const oldOrderIds = orders.map((o) => o.docId);
        const oldProdIds = products.map((p) => p.id);

        orders = sortOrders(cleanOrders);
        products = sortProducts(cleanProducts);
        if (data.settings && typeof data.settings === 'object') {
          settings = {
            exchangeRate: Math.max(safeNum(data.settings.exchangeRate), 0),
            copRate: Math.max(safeNum(data.settings.copRate), 0),
            monthlyGoal: Math.max(safeNum(data.settings.monthlyGoal), 0),
            activeCurrency: CURRENCIES.includes(data.settings.activeCurrency)
              ? data.settings.activeCurrency
              : 'USD'
          };
          syncSettingsInputsFromState();
        }
        selectedCustomerName = orders[0]?.customer || '';
        renderActiveView();

        await replaceUserCollection(
          currentUser.uid,
          'orders',
          orders.map(toOrderPayload),
          oldOrderIds,
          (item) => item.docId
        );
        await replaceUserCollection(
          currentUser.uid,
          'products',
          products.map(toProductPayload),
          oldProdIds,
          (item) => item.id
        );
        await persistSettings();

        alert('Respaldo de Coteria restaurado y sincronizado en la nube.');
      } catch (err) {
        console.error(err);
        alert('No se pudo restaurar el respaldo. Verifica el archivo JSON y tu conexión.');
      } finally {
        importFileInput.value = '';
      }
    };
    reader.readAsText(file);
  });

  document.getElementById('btnResetSystem')?.addEventListener('click', async () => {
    if (!currentUser) return;
    if (!confirm('¿Deseas borrar TODOS los pedidos, productos, tasas y meta en la nube y en tus dispositivos?')) {
      return;
    }
    if (!confirm('Esta acción no se puede deshacer si no has descargado un respaldo. ¿Confirmar reinicio total?')) {
      return;
    }

    const oldOrderIds = orders.map((o) => o.docId);
    const oldProdIds = products.map((p) => p.id);

    orders = [];
    products = [];
    settings = defaultSettings();
    selectedCustomerName = '';
    syncSettingsInputsFromState();
    renderActiveView();

    try {
      clearTimeout(settingsSaveTimer);
      await replaceUserCollection(currentUser.uid, 'orders', [], oldOrderIds, (item) => item.docId);
      await replaceUserCollection(currentUser.uid, 'products', [], oldProdIds, (item) => item.id);
      await persistSettings();
    } catch (err) {
      handleSnapshotError(err);
    }
  });

  // ==========================================
  // 10. MODO PWA (SERVICE WORKER, OFFLINE E INSTALACIÓN)
  // ==========================================
  window.addEventListener('online', updateSyncBadge);
  window.addEventListener('offline', updateSyncBadge);
  updateSyncBadge();

  let deferredInstallPrompt = null;
  const btnInstallPwa = document.getElementById('btnInstallPwa');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (btnInstallPwa) btnInstallPwa.hidden = false;
  });

  btnInstallPwa?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    btnInstallPwa.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (btnInstallPwa) btnInstallPwa.hidden = true;
  });

  if (
    'serviceWorker' in navigator &&
    (window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1')
  ) {
    let hasReloadedForSw = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hasReloadedForSw) return;
      hasReloadedForSw = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              newWorker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch(() => {
        // Silenciar si se abre en entorno sin soporte SW
      });
  }

  // ==========================================
  // 11. ARRANQUE CONTROLADO POR SESIÓN FIREBASE
  // ==========================================
  observeAuth((user) => {
    cleanupSubscriptions();

    if (!user) {
      currentUser = null;
      resetLocalState();
      showAuthScreen();
      return;
    }

    if (currentUser?.uid !== user.uid) {
      resetLocalState();
    }

    currentUser = user;
    hideAuthScreen();
    updateAccountUi(user);
    startUserSubscriptions(user.uid);

    if (pendingUrlAction) {
      const { tab, action } = pendingUrlAction;
      pendingUrlAction = null;
      if (tab) switchTab(tab);
      if (action === 'new-order') openCreateOrderModal();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCoteriaApp);
} else {
  initCoteriaApp();
}
