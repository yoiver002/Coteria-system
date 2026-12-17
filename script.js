(() => {
  'use strict';

  function initCoteriaApp() {
    // ==========================================
    // 1. ESTADO Y PERSISTENCIA (COTERIA)
    // ==========================================
    const STORAGE_KEYS = {
      orders: 'coteria_ve_orders_v1',
      products: 'coteria_ve_products_v1',
      settings: 'coteria_ve_settings_v1',
      theme: 'coteria_ve_theme_v1'
    };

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

    function safeNum(val, fallback = 0) {
      const n = Number(val);
      return Number.isFinite(n) ? n : fallback;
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

      return {
        id: String(raw.id || `CT-${101 + index}`),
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
        payments
      };
    }

    function normalizeProduct(raw, index = 0) {
      if (!raw || typeof raw !== 'object') return null;
      return {
        id: String(raw.id || `PR-${1000 + index}`),
        name: String(raw.name || 'Producto').trim() || 'Producto',
        category: String(raw.category || 'General').trim() || 'General',
        stock: Math.max(parseInt(raw.stock, 10) || 0, 0),
        cost: Math.max(safeNum(raw.cost), 0),
        price: Math.max(safeNum(raw.price), 0)
      };
    }

    function loadArray(key, normalizer) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.map((item, idx) => normalizer(item, idx)).filter(Boolean);
      } catch {
        return [];
      }
    }

    function loadObject(key) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch {
        return {};
      }
    }

    let orders = loadArray(STORAGE_KEYS.orders, normalizeOrder);
    let products = loadArray(STORAGE_KEYS.products, normalizeProduct);
    const savedSettings = loadObject(STORAGE_KEYS.settings);

    let settings = {
      exchangeRate: Math.max(safeNum(savedSettings.exchangeRate), 0),
      copRate: Math.max(safeNum(savedSettings.copRate), 0),
      monthlyGoal: Math.max(safeNum(savedSettings.monthlyGoal), 0),
      activeCurrency: CURRENCIES.includes(savedSettings.activeCurrency) ? savedSettings.activeCurrency : 'USD'
    };

    let currentTheme = 'warm-tech';
    try {
      currentTheme = localStorage.getItem(STORAGE_KEYS.theme) || 'warm-tech';
    } catch {
      currentTheme = 'warm-tech';
    }

    let activeTab = 'overview';
    let selectedCustomerName = orders[0]?.customer || '';
    let customerSegmentFilter = 'all';
    let draggedOrderId = null;

    function applyTheme(themeId) {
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
        localStorage.setItem(STORAGE_KEYS.theme, found.id);
      } catch {
        // Ignorar
      }
    }

    applyTheme(currentTheme);

    function saveState() {
      try {
        localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
        localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
        localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
      } catch {
        // Ignorar
      }
    }

    // ==========================================
    // 2. UTILIDADES DE SEGURIDAD, FORMATO Y ANIMACIÓN
    // ==========================================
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
    // 3. RENDERIZADORES POR VISTA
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
        chip.textContent = settings.activeCurrency === 'BS' ? 'Bs.' : settings.activeCurrency === 'COP' ? 'COP' : '$ USD';
      }

      const salesEl = document.getElementById('mobileHeroSales');
      const goalTextEl = document.getElementById('mobileHeroGoalText');
      const goalFillEl = document.getElementById('mobileHeroGoalFill');
      const colEl = document.getElementById('mobileKpiCollected');
      const penEl = document.getElementById('mobileKpiPending');

      if (salesEl) salesEl.textContent = formatMoney(totalSales);
      if (goalTextEl) goalTextEl.textContent = `Meta mensual: ${pctGoal}% completado (${formatMoney(goal)})`;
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
              const waMsg = encodeURIComponent(`Hola ${o.customer}, te escribo de Coteria sobre tu pedido: ${o.product}.`);
              return `
                <div class="mobile-order-card ${isPending ? 'is-pending' : ''}" data-action="detail-order" data-id="${escapeHtml(o.id)}">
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
                    <button type="button" class="moc-icon-btn" data-action="edit-order" data-id="${escapeHtml(o.id)}" aria-label="Editar">✎</button>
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
                  <div class="deal-highlight ${isClosed ? 'is-closed' : ''}" data-action="detail-order" data-id="${escapeHtml(o.id)}">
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
                  <div class="k-card ${stageClass}" draggable="true" data-drag-id="${escapeHtml(o.id)}" data-action="detail-order" data-id="${escapeHtml(o.id)}">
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
                        <button type="button" class="mini-move-btn" title="Editar pedido" data-action="edit-order" data-id="${escapeHtml(o.id)}">✎</button>
                        ${stage !== 'cotizando' ? `<button type="button" class="mini-move-btn" data-action="move-order" data-dir="-1" data-id="${escapeHtml(o.id)}">←</button>` : ''}
                        ${stage !== 'entregar' ? `<button type="button" class="mini-move-btn" data-action="move-order" data-dir="1" data-id="${escapeHtml(o.id)}">Avanzar →</button>` : ''}
                        ${stage === 'entregar' ? `<button type="button" class="mini-move-btn" data-action="stage-order" data-stage="entregado" data-id="${escapeHtml(o.id)}">✓ Cerrar</button>` : ''}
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
          const waText = encodeURIComponent(`Hola ${activeCust.name}, te escribo de Coteria respecto a tu pedido.`);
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
                      <button type="button" class="mini-move-btn" data-action="detail-order" data-id="${escapeHtml(o.id)}">Abonar / Nota</button>
                      <button type="button" class="mini-move-btn" data-action="edit-order" data-id="${escapeHtml(o.id)}">Editar</button>
                      <button type="button" class="mini-move-btn danger" data-action="delete-order" data-id="${escapeHtml(o.id)}">✕</button>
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
    // 4. MODALES CON TRANSICIÓN FLUIDA Y DETALLE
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

    function openEditOrder(id) {
      const o = orders.find((item) => item.id === id);
      if (!o) return;
      closeModal('detailModal');
      syncProductSelectOptions();

      const form = document.getElementById('orderForm');
      if (!form) return;
      form.reset();
      document.getElementById('orderIdField').value = o.id;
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

    function openOrderDetail(id, justPaid = false) {
      const o = orders.find((item) => item.id === id);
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
                <form class="abono-form" id="partialPaymentForm" data-id="${escapeHtml(o.id)}">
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
            <button type="button" class="btn-secondary" style="background:rgba(255,255,255,0.16); color:#fff; border:none;" data-action="edit-order" data-id="${escapeHtml(o.id)}">
              Editar Pedido
            </button>
            <button type="button" class="btn-secondary" style="background:rgba(181,67,38,0.45); color:#fff; border:none;" data-action="delete-order" data-id="${escapeHtml(o.id)}">
              Eliminar
            </button>
          </div>
        </div>
      `;

      openModal('detailModal');
    }

    // ==========================================
    // 5. ACCIONES DE NEGOCIO Y EVENTOS
    // ==========================================
    function setOrderStage(id, newStage) {
      const order = orders.find((o) => o.id === id);
      if (!order || !ALL_STAGES.includes(newStage)) return;
      order.stage = newStage;
      saveState();
      renderActiveView();
    }

    function moveOrder(id, dir) {
      const order = orders.find((o) => o.id === id);
      if (!order) return;
      const next = STAGES[STAGES.indexOf(order.stage) + dir];
      if (next) setOrderStage(id, next);
    }

    function deleteOrder(id) {
      if (!confirm('¿Seguro que deseas eliminar este pedido de Coteria?')) return;
      orders = orders.filter((o) => o.id !== id);
      saveState();
      closeModal('detailModal');
      renderActiveView();
    }

    function adjustStock(id, delta) {
      const prod = products.find((p) => p.id === id);
      if (!prod) return;
      prod.stock = Math.max(0, safeNum(prod.stock) + delta);
      saveState();
      renderActiveView();
    }

    function deleteProduct(id) {
      if (!confirm('¿Eliminar este producto del inventario?')) return;
      products = products.filter((p) => p.id !== id);
      saveState();
      renderActiveView();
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
        case 'open-mobile-settings':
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
        case 'select-theme':
          applyTheme(themeId);
          openThemePickerModal();
          break;
        case 'open-new-order':
          openCreateOrderModal();
          break;
        case 'open-new-product':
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
    const rateInput = document.getElementById('rateInput');
    const copRateInput = document.getElementById('copRateInput');
    const toggleCurrencyBtn = document.getElementById('toggleCurrencyBtn');
    const monthlyGoalInput = document.getElementById('monthlyGoalInput');

    const debouncedRenderActive = debounce(renderActiveView, 140);
    const debouncedRenderOverview = debounce(renderOverview, 140);
    const debouncedRenderPipeline = debounce(renderPipeline, 120);

    if (rateInput) {
      rateInput.value = settings.exchangeRate || '';
      rateInput.addEventListener('input', (e) => {
        settings.exchangeRate = Math.max(parseFloat(e.target.value) || 0, 0);
        saveState();
        debouncedRenderActive();
      });
    }

    if (copRateInput) {
      copRateInput.value = settings.copRate || '';
      copRateInput.addEventListener('input', (e) => {
        settings.copRate = Math.max(parseFloat(e.target.value) || 0, 0);
        saveState();
        debouncedRenderActive();
      });
    }

    if (monthlyGoalInput) {
      monthlyGoalInput.value = settings.monthlyGoal || '';
      monthlyGoalInput.addEventListener('input', (e) => {
        settings.monthlyGoal = Math.max(parseFloat(e.target.value) || 0, 0);
        saveState();
        debouncedRenderOverview();
      });
    }

    updateCurrencyButtonLabel();

    function cycleCurrency() {
      const nextIdx = (CURRENCIES.indexOf(settings.activeCurrency) + 1) % CURRENCIES.length;
      settings.activeCurrency = CURRENCIES[nextIdx];
      saveState();
      updateCurrencyButtonLabel();
      renderActiveView();
    }

    toggleCurrencyBtn?.addEventListener('click', cycleCurrency);
    document.getElementById('mobileCurrencyChip')?.addEventListener('click', cycleCurrency);

    document.getElementById('mobileSettingsForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      settings.exchangeRate = Math.max(parseFloat(fd.get('exchangeRate')) || 0, 0);
      settings.copRate = Math.max(parseFloat(fd.get('copRate')) || 0, 0);
      settings.monthlyGoal = Math.max(parseFloat(fd.get('monthlyGoal')) || 0, 0);
      if (rateInput) rateInput.value = settings.exchangeRate || '';
      if (copRateInput) copRateInput.value = settings.copRate || '';
      if (monthlyGoalInput) monthlyGoalInput.value = settings.monthlyGoal || '';
      saveState();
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
      const fd = new FormData(e.target);
      const editId = fd.get('productId');
      const payload = {
        name: String(fd.get('name') || '').trim(),
        category: String(fd.get('category') || '').trim(),
        stock: Math.max(parseInt(fd.get('stock'), 10) || 0, 0),
        cost: Math.max(parseFloat(fd.get('cost')) || 0, 0),
        price: Math.max(parseFloat(fd.get('price')) || 0, 0)
      };

      if (editId) {
        const idx = products.findIndex((p) => p.id === editId);
        if (idx !== -1) products[idx] = { ...products[idx], ...payload };
      } else {
        products.unshift({ id: `PR-${Date.now().toString().slice(-5)}`, ...payload });
      }

      saveState();
      e.target.reset();
      closeModal('productFormModal');
      renderActiveView();
    });

    document.getElementById('orderForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const editId = fd.get('orderId');
      const total = Math.max(parseFloat(fd.get('total')) || 0, 0);
      const paid = Math.min(Math.max(parseFloat(fd.get('paid')) || 0, 0), total);
      const costTotal = Math.max(parseFloat(fd.get('unitCost')) || 0, 0);
      const qty = Math.max(parseInt(fd.get('qty'), 10) || 1, 1);
      const selectedStage = fd.get('stage');
      const autoStage = paid >= total && total > 0 ? 'entregar' : paid > 0 ? 'apartado' : 'cotizando';
      const finalStage = selectedStage === 'auto' ? autoStage : selectedStage;
      const today = new Date().toLocaleDateString('es-VE');

      if (editId) {
        const idx = orders.findIndex((o) => o.id === editId);
        if (idx !== -1) {
          const prev = orders[idx];
          let updatedPayments = [...(Array.isArray(prev.payments) ? prev.payments : [])];
          if (paid !== safeNum(prev.paid)) {
            const diff = paid - safeNum(prev.paid);
            if (diff > 0) {
              updatedPayments.push({ amount: diff, method: String(fd.get('method') || 'Pago Móvil'), date: `${today} (ajuste)` });
            } else {
              updatedPayments = paid > 0 ? [{ amount: paid, method: String(fd.get('method') || 'Pago Móvil'), date: `${today} (editado)` }] : [];
            }
          }

          orders[idx] = {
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
        }
      } else {
        const prodId = fd.get('productId');
        if (prodId) {
          const prod = products.find((p) => p.id === prodId);
          if (prod) prod.stock = Math.max(0, safeNum(prod.stock) - qty);
        }

        const nextNum =
          orders.reduce((max, o) => {
            const n = parseInt(String(o.id).replace(/\D/g, ''), 10) || 100;
            return Math.max(max, n);
          }, 100) + 1;

        orders.unshift({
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
          payments: paid > 0 ? [{ amount: paid, method: String(fd.get('method') || 'Pago Móvil'), date: today }] : []
        });
      }

      saveState();
      e.target.reset();
      closeModal('orderFormModal');
      renderActiveView();
    });

    // Registro de abono parcial dentro del modal detalle
    document.addEventListener('submit', (e) => {
      if (e.target.id !== 'partialPaymentForm') return;
      e.preventDefault();
      const id = e.target.dataset.id;
      const o = orders.find((item) => item.id === id);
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

      saveState();
      renderActiveView();
      openOrderDetail(id, true);
    });

    // ==========================================
    // 6. EXPORTACIÓN, RESPALDO Y REINICIO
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
      const backup = JSON.stringify({ app: 'Coteria', orders, products, settings, exportedAt: new Date().toISOString() }, null, 2);
      downloadFile(backup, 'application/json', `respaldo_coteria_${new Date().toISOString().slice(0, 10)}.json`);
    });

    const importFileInput = document.getElementById('importFileInput');
    document.getElementById('btnImportBackup')?.addEventListener('click', () => importFileInput?.click());

    importFileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = JSON.parse(ev.target.result);
          if (!Array.isArray(data.orders) || !Array.isArray(data.products)) {
            alert('El archivo JSON no tiene un formato válido de respaldo de Coteria.');
            return;
          }
          const cleanOrders = data.orders.map((o, i) => normalizeOrder(o, i)).filter(Boolean);
          const cleanProducts = data.products.map((p, i) => normalizeProduct(p, i)).filter(Boolean);
          if (!confirm(`Se cargarán ${cleanOrders.length} pedidos y ${cleanProducts.length} productos, reemplazando los actuales. ¿Continuar?`)) {
            return;
          }
          orders = cleanOrders;
          products = cleanProducts;
          if (data.settings && typeof data.settings === 'object') {
            settings = {
              exchangeRate: Math.max(safeNum(data.settings.exchangeRate), 0),
              copRate: Math.max(safeNum(data.settings.copRate), 0),
              monthlyGoal: Math.max(safeNum(data.settings.monthlyGoal), 0),
              activeCurrency: CURRENCIES.includes(data.settings.activeCurrency) ? data.settings.activeCurrency : 'USD'
            };
            if (rateInput) rateInput.value = settings.exchangeRate || '';
            if (copRateInput) copRateInput.value = settings.copRate || '';
            if (monthlyGoalInput) monthlyGoalInput.value = settings.monthlyGoal || '';
            updateCurrencyButtonLabel();
          }
          selectedCustomerName = orders[0]?.customer || '';
          saveState();
          renderActiveView();
          alert('Respaldo de Coteria restaurado correctamente.');
        } catch {
          alert('No se pudo leer el archivo JSON. Verifica que no esté dañado.');
        } finally {
          importFileInput.value = '';
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('btnResetSystem')?.addEventListener('click', () => {
      if (!confirm('¿Deseas borrar TODOS los pedidos, productos, tasas y meta de Coteria para empezar desde cero?')) return;
      if (!confirm('Esta acción no se puede deshacer si no has descargado un respaldo. ¿Confirmar reinicio total?')) return;

      orders = [];
      products = [];
      settings = { exchangeRate: 0, copRate: 0, monthlyGoal: 0, activeCurrency: 'USD' };
      selectedCustomerName = '';
      if (rateInput) rateInput.value = '';
      if (copRateInput) copRateInput.value = '';
      if (monthlyGoalInput) monthlyGoalInput.value = '';
      updateCurrencyButtonLabel();
      try {
        localStorage.removeItem(STORAGE_KEYS.orders);
        localStorage.removeItem(STORAGE_KEYS.products);
        localStorage.removeItem(STORAGE_KEYS.settings);
      } catch {
        // Ignorar
      }
      renderActiveView();
    });

    // ==========================================
    // 7. MODO PWA (SERVICE WORKER, OFFLINE E INSTALACIÓN)
    // ==========================================
    const offlineBadge = document.getElementById('offlineBadge');
    const updateNetworkStatus = () => {
      if (offlineBadge) offlineBadge.hidden = navigator.onLine;
    };
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    updateNetworkStatus();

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

    const params = new URLSearchParams(window.location.search);
    if (params.get('tab')) switchTab(params.get('tab'));
    if (params.get('action') === 'new-order') openCreateOrderModal();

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

    renderActiveView();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCoteriaApp);
  } else {
    initCoteriaApp();
  }
})();
