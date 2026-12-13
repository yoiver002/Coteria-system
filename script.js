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
        swatches: ['#F5F4EE', '#FFFFFF', '#171715', '#1D4A37', '#D1982D', '#B54326'],
        themeColor: '#F5F4EE'
      },
      {
        id: 'fintech',
        name: 'Fintech Azul Cobalto & Pizarra',
        desc: 'Pizarra #F1F5F9 · Marino · Cobalto · Verde Azulado · Ámbar',
        swatches: ['#F1F5F9', '#FFFFFF', '#0F172A', '#2563EB', '#0D9488', '#F59E0B'],
        themeColor: '#F1F5F9'
      },
      {
        id: 'obsidian',
        name: 'Modo Oscuro Obsidiana & Menta',
        desc: 'Obsidiana #0B0F17 · Tarjetas #141B29 · Menta · Cian · Coral',
        swatches: ['#0B0F17', '#141B29', '#10B981', '#06B6D4', '#F43F5E'],
        themeColor: '#0B0F17'
      },
      {
        id: 'lavender',
        name: 'Lavanda Suave & Ciruela Editorial',
        desc: 'Lavanda #F6F4FA · Ciruela · Violeta · Salvia · Coral',
        swatches: ['#F6F4FA', '#FFFFFF', '#1E192B', '#6D28D9', '#15803D', '#EA580C'],
        themeColor: '#F6F4FA'
      },
      {
        id: 'espresso',
        name: 'Arena & Espresso Minimalista',
        desc: 'Arena #EFECE6 · Marfil · Espresso · Bronce · Oliva',
        swatches: ['#EFECE6', '#FAF9F6', '#231F1D', '#B45309', '#4D7C0F'],
        themeColor: '#EFECE6'
      }
    ];

    const CURRENCIES = ['USD', 'BS', 'COP'];
    const STAGES = ['cotizando', 'apartado', 'entregar'];
    const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
    const MOBILE_QUERY = window.matchMedia('(max-width: 920px)');

    function safeNum(val, fallback = 0) {
      const n = Number(val);
      return Number.isFinite(n) ? n : fallback;
    }

    function loadArray(key) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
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

    let orders = loadArray(STORAGE_KEYS.orders);
    let products = loadArray(STORAGE_KEYS.products);
    const savedSettings = loadObject(STORAGE_KEYS.settings);

    let settings = {
      exchangeRate: safeNum(savedSettings.exchangeRate),
      copRate: safeNum(savedSettings.copRate),
      monthlyGoal: safeNum(savedSettings.monthlyGoal),
      activeCurrency: CURRENCIES.includes(savedSettings.activeCurrency) ? savedSettings.activeCurrency : 'USD'
    };

    let currentTheme = 'warm-tech';
    try {
      currentTheme = localStorage.getItem(STORAGE_KEYS.theme) || 'warm-tech';
    } catch {
      currentTheme = 'warm-tech';
    }

    let activeTab = 'overview';
    let activeMobileStage = 'cotizando';
    let selectedCustomerName = orders[0]?.customer || '';
    let customerSegmentFilter = 'all';
    let draggedOrderId = null;

    function applyTheme(themeId) {
      const themeObj = THEMES.find((t) => t.id === themeId) || THEMES[0];
      currentTheme = themeObj.id;
      if (themeObj.id === 'warm-tech') {
        document.documentElement.removeAttribute('data-theme');
      } else {
        document.documentElement.setAttribute('data-theme', themeObj.id);
      }
      const metaTheme = document.getElementById('metaThemeColor');
      if (metaTheme) metaTheme.setAttribute('content', themeObj.themeColor);
      try {
        localStorage.setItem(STORAGE_KEYS.theme, themeObj.id);
      } catch {
        // Ignorar si storage está bloqueado
      }
    }

    applyTheme(currentTheme);

    function saveState() {
      try {
        localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
        localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
        localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
      } catch {
        // Ignorar errores de cuota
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
      if (!btn) return;
      const labels = {
        USD: 'Moneda: $',
        BS: 'Moneda: Bs',
        COP: 'Moneda: COP'
      };
      btn.textContent = labels[settings.activeCurrency] || 'Moneda: $';
    }

    function animateNumbers(rootEl) {
      if (!rootEl || REDUCED_MOTION.matches) return;
      rootEl.querySelectorAll('[data-usd]').forEach((el) => {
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
        const duration = 260;
        const tick = (now) => {
          const progress = Math.min((now - startTime) / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          el.textContent = formatMoney(usd * eased);
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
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
    function renderOverview() {
      const validOrders = orders.filter((o) => o && o.stage !== 'cancelado');
      const totalSales = validOrders.reduce((acc, o) => acc + safeNum(o.total), 0);
      const totalCost = validOrders.reduce((acc, o) => acc + safeNum(o.costTotal), 0);
      const netProfit = totalSales - totalCost;
      const totalCollected = validOrders.reduce((acc, o) => acc + safeNum(o.paid), 0);
      const totalPending = Math.max(totalSales - totalCollected, 0);

      const goal = safeNum(settings.monthlyGoal);
      const pctGoal = goal > 0 ? Math.min(Math.round((totalSales / goal) * 100), 100) : 0;

      const kpiContainer = document.getElementById('overviewKpis');
      if (kpiContainer) {
        if (MOBILE_QUERY.matches) {
          kpiContainer.className = 'mobile-overview-summary';
          kpiContainer.innerHTML = `
            <div class="mobile-hero-card">
              <div class="mobile-hero-label">Ventas Totales Activas</div>
              <div class="mobile-hero-amount" data-usd="${totalSales}">${formatMoney(totalSales)}</div>
              <div class="mobile-goal-meta">
                <span>${goal > 0 ? `Meta mensual: ${pctGoal}% completado` : `${validOrders.length} pedidos activos`}</span>
                <span>${goal > 0 ? formatMoney(goal) : ''}</span>
              </div>
              <div class="mobile-goal-track">
                <div class="mobile-goal-fill" style="width:${goal > 0 ? pctGoal : validOrders.length > 0 ? 100 : 0}%"></div>
              </div>
            </div>

            <div class="mobile-two-boxes">
              <div class="mobile-stat-box">
                <div class="mobile-stat-head">
                  <span>Cobrado en caja</span>
                  <span class="status-dot green"></span>
                </div>
                <div class="mobile-stat-val" data-usd="${totalCollected}">${formatMoney(totalCollected)}</div>
              </div>
              <div class="mobile-stat-box">
                <div class="mobile-stat-head">
                  <span>Por cobrar</span>
                  <span class="status-dot amber"></span>
                </div>
                <div class="mobile-stat-val" data-usd="${totalPending}">${formatMoney(totalPending)}</div>
              </div>
            </div>
          `;
        } else {
          kpiContainer.className = 'kpi-grid';
          kpiContainer.innerHTML = `
            <div class="kpi-card">
              <div class="kpi-label">Ventas Totales Activas</div>
              <div class="kpi-val" data-usd="${totalSales}">${formatMoney(totalSales)}</div>
              <span class="badge badge-forest">${validOrders.length} pedidos válidos</span>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Ganancia Neta Real</div>
              <div class="kpi-val" data-usd="${netProfit}">${formatMoney(netProfit)}</div>
              <span class="badge badge-forest">Descontando costos de mercancía</span>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Cobrado en Caja</div>
              <div class="kpi-val" data-usd="${totalCollected}">${formatMoney(totalCollected)}</div>
              <span class="badge badge-dark">Dinero ya recibido</span>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Por Cobrar (Abonos)</div>
              <div class="kpi-val" data-usd="${totalPending}">${formatMoney(totalPending)}</div>
              <span class="badge badge-terracotta">Saldos pendientes</span>
            </div>
          `;
        }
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
        if (!urgent.length) {
          hotDealsEl.innerHTML = `
            <div class="empty-box">
              Aún no tienes pedidos en curso en Coteria. Usa <strong>+ Producto</strong> para cargar tu catálogo y <strong>+</strong> para registrar tu primera venta.
            </div>
          `;
        } else if (MOBILE_QUERY.matches) {
          hotDealsEl.innerHTML = urgent
            .map((o) => {
              const pending = Math.max(safeNum(o.total) - safeNum(o.paid), 0);
              const isClosed = o.stage === 'entregado';
              const waText = encodeURIComponent(`Hola ${o.customer}, te escribo de Coteria respecto a tu pedido: ${o.product}.`);
              return `
                <div class="mobile-order-card ${isClosed ? 'is-closed' : pending > 0 ? 'has-debt' : ''}" data-action="detail-order" data-id="${escapeHtml(o.id)}">
                  <div>
                    <div class="m-order-customer">${escapeHtml(o.customer)}</div>
                    <div class="m-order-desc">${escapeHtml(o.product)} · ${escapeHtml(o.delivery)}</div>
                  </div>
                  <div class="m-order-right">
                    <div class="m-order-total">${formatMoney(o.total)}</div>
                    <div class="m-order-status ${isClosed ? 'done' : pending > 0 ? 'debt' : 'done'}">
                      ${isClosed ? 'Entregado ✓' : pending > 0 ? `Falta ${formatMoney(pending)}` : 'Pagado ✓'}
                    </div>
                    <div class="m-order-quick-actions">
                      ${o.phone ? `<a href="https://wa.me/${encodeURIComponent(o.phone)}?text=${waText}" target="_blank" rel="noopener noreferrer" class="m-mini-icon" title="WhatsApp" onclick="event.stopPropagation()">💬</a>` : ''}
                      <button type="button" class="m-mini-icon" data-action="edit-order" data-id="${escapeHtml(o.id)}" title="Editar">✎</button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');
        } else {
          hotDealsEl.innerHTML = urgent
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
            .join('');
        }
      }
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
        const mCountEl = document.getElementById(`m-count-${stage}`);
        const colEl = document.getElementById(`col-${stage}`);
        if (countEl) countEl.textContent = list.length;
        if (mCountEl) mCountEl.textContent = list.length;
        if (colEl) {
          colEl.innerHTML =
            list
              .map((o) => {
                const pending = Math.max(safeNum(o.total) - safeNum(o.paid), 0);
                return `
                  <div class="k-card" draggable="true" data-drag-id="${escapeHtml(o.id)}" data-action="detail-order" data-id="${escapeHtml(o.id)}">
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

      document.querySelectorAll('.kanban-col').forEach((col) => {
        col.classList.toggle('active-mobile-col', col.dataset.stage === activeMobileStage);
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
          <div class="kpi-card">
            <div class="kpi-label">Unidades en Stock</div>
            <div class="kpi-val">${totalUnits} unds</div>
            <span class="badge badge-dark">${products.length} referencias</span>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Capital Invertido en Stock</div>
            <div class="kpi-val" data-usd="${capitalCost}">${formatMoney(capitalCost)}</div>
            <span class="badge badge-ochre">Costo de mercancía</span>
          </div>
          <div class="kpi-card">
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
                    <td data-label="Producto"><strong>${escapeHtml(p.name)}</strong></td>
                    <td data-label="Categoría"><span class="badge badge-dark">${escapeHtml(p.category || 'General')}</span></td>
                    <td data-label="Costo">${formatMoney(p.cost)}</td>
                    <td data-label="Precio Venta"><strong>${formatMoney(p.price)}</strong></td>
                    <td data-label="Ganancia"><span class="badge badge-forest">+${formatMoney(margin)}</span></td>
                    <td data-label="Stock">
                      <span class="badge ${safeNum(p.stock) <= 3 ? 'badge-terracotta' : 'badge-forest'}">
                        ${safeNum(p.stock)} disp.
                      </span>
                    </td>
                    <td>
                      <button type="button" class="mini-move-btn" data-action="stock-delta" data-delta="1" data-id="${escapeHtml(p.id)}">+1</button>
                      <button type="button" class="mini-move-btn" data-action="stock-delta" data-delta="-1" data-id="${escapeHtml(p.id)}">-1</button>
                      <button type="button" class="mini-move-btn" data-action="edit-product" data-id="${escapeHtml(p.id)}">Editar</button>
                      <button type="button" class="mini-move-btn danger" data-action="delete-product" data-id="${escapeHtml(p.id)}">✕</button>
                    </td>
                  </tr>
                `;
              })
              .join('')
          : `
            <tr>
              <td colspan="7" style="text-align:center; padding:24px; color:var(--text-secondary);">
                Tu inventario en Coteria está vacío. Pulsa <strong>+ Agregar Producto</strong> para cargar tu mercancía.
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
          <div class="kpi-card">
            <div class="kpi-label">Recaudado Total</div>
            <div class="kpi-val" data-usd="${totalPaid}">${formatMoney(totalPaid)}</div>
            <span class="badge badge-forest">Confirmado en caja</span>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Cuentas por Cobrar</div>
            <div class="kpi-val" data-usd="${totalDue}">${formatMoney(totalDue)}</div>
            <span class="badge badge-terracotta">Saldos pendientes</span>
          </div>
          <div class="kpi-card">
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
                    <td data-label="Nota"><strong>${escapeHtml(o.id)}</strong></td>
                    <td data-label="Cliente">${escapeHtml(o.customer)}</td>
                    <td data-label="Producto">${escapeHtml(o.product)}</td>
                    <td data-label="Método">${escapeHtml(o.method)}</td>
                    <td data-label="Total">${formatMoney(o.total)}</td>
                    <td data-label="Abonado">${formatMoney(o.paid)}</td>
                    <td data-label="Restante"><strong>${formatMoney(rest)}</strong></td>
                    <td data-label="Estado">
                      <span class="badge ${isCanceled ? 'badge-terracotta' : rest <= 0 ? 'badge-forest' : 'badge-ochre'}">
                        ${isCanceled ? 'Cancelado' : rest <= 0 ? 'Pagado' : 'Abonado'}
                      </span>
                    </td>
                    <td>
                      <button type="button" class="mini-move-btn" data-action="detail-order" data-id="${escapeHtml(o.id)}">Abonar</button>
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
          <div class="kpi-card">
            <div class="kpi-label">Ticket Promedio</div>
            <div class="kpi-val" data-usd="${avgTicket}">${formatMoney(avgTicket)}</div>
            <span class="badge badge-forest">Promedio por venta</span>
          </div>
          <div class="kpi-card">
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
      const fn = VIEW_RENDERERS[activeTab];
      if (fn) fn();
      syncProductSelectOptions();
    }

    MOBILE_QUERY.addEventListener('change', renderActiveView);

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
      const delay = REDUCED_MOTION.matches ? 0 : 220;
      setTimeout(() => {
        if (!el.classList.contains('visible')) el.classList.remove('open');
      }, delay);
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
            <strong>$${paid.toFixed(2)}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; gap:8px; padding-top:8px; border-top:1px solid rgba(255,255,255,0.15);">
            <span>Saldo por cobrar:</span>
            <strong style="color:#F3C66F;">$${rest.toFixed(2)}${extraRestTag}</strong>
          </div>
        </div>

        ${
          rest > 0
            ? `
              <div style="margin-bottom:14px;">
                <strong style="font-size:12px;">Registrar Nuevo Abono ($):</strong>
                <form class="abono-form" id="partialPaymentForm" data-id="${escapeHtml(o.id)}">
                  <input type="number" step="0.01" min="0.01" max="${rest.toFixed(2)}" name="amount" placeholder="Monto $" required style="width:110px;" inputmode="decimal" />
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
              Editar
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
      if (!order) return;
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
      document.querySelectorAll('.nav-pill, .rail-btn, .m-nav-item').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === tabId);
      });
      document.getElementById(`view-${tabId}`)?.classList.add('active');
      renderActiveView();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => closeModal(m.id));
      }
    });

    document.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-tab]');
      if (tabBtn) {
        switchTab(tabBtn.dataset.tab);
        return;
      }

      const mStageBtn = e.target.closest('[data-mobile-stage]');
      if (mStageBtn) {
        activeMobileStage = mStageBtn.dataset.mobileStage;
        document.querySelectorAll('.m-stage-tab').forEach((b) => b.classList.remove('active'));
        mStageBtn.classList.add('active');
        renderPipeline();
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
          applyTheme(themeId);
          openThemePickerModal();
          break;
        case 'open-mobile-tools': {
          const mGoal = document.getElementById('mobileGoalInput');
          if (mGoal) mGoal.value = settings.monthlyGoal || '';
          openModal('mobileToolsModal');
          break;
        }
        case 'go-growth-mobile':
          closeModal('mobileToolsModal');
          switchTab('growth');
          break;
        case 'trigger-backup':
          closeModal('mobileToolsModal');
          document.getElementById('btnExportBackup')?.click();
          break;
        case 'trigger-restore':
          closeModal('mobileToolsModal');
          document.getElementById('btnImportBackup')?.click();
          break;
        case 'trigger-reset':
          closeModal('mobileToolsModal');
          document.getElementById('btnResetSystem')?.click();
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

    // Drag & Drop Kanban (Escritorio)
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

    // Controles superiores y filtros
    const rateInput = document.getElementById('rateInput');
    const copRateInput = document.getElementById('copRateInput');
    const toggleCurrencyBtn = document.getElementById('toggleCurrencyBtn');
    const monthlyGoalInput = document.getElementById('monthlyGoalInput');
    const mobileGoalInput = document.getElementById('mobileGoalInput');

    if (rateInput) {
      rateInput.value = settings.exchangeRate || '';
      rateInput.addEventListener('input', (e) => {
        settings.exchangeRate = Math.max(parseFloat(e.target.value) || 0, 0);
        saveState();
        renderActiveView();
      });
    }

    if (copRateInput) {
      copRateInput.value = settings.copRate || '';
      copRateInput.addEventListener('input', (e) => {
        settings.copRate = Math.max(parseFloat(e.target.value) || 0, 0);
        saveState();
        renderActiveView();
      });
    }

    function handleGoalChange(val) {
      settings.monthlyGoal = Math.max(parseFloat(val) || 0, 0);
      if (monthlyGoalInput) monthlyGoalInput.value = settings.monthlyGoal || '';
      if (mobileGoalInput) mobileGoalInput.value = settings.monthlyGoal || '';
      saveState();
      renderOverview();
    }

    if (monthlyGoalInput) {
      monthlyGoalInput.value = settings.monthlyGoal || '';
      monthlyGoalInput.addEventListener('input', (e) => handleGoalChange(e.target.value));
    }

    if (mobileGoalInput) {
      mobileGoalInput.value = settings.monthlyGoal || '';
      mobileGoalInput.addEventListener('input', (e) => handleGoalChange(e.target.value));
    }

    updateCurrencyButtonLabel();

    toggleCurrencyBtn?.addEventListener('click', () => {
      const nextIdx = (CURRENCIES.indexOf(settings.activeCurrency) + 1) % CURRENCIES.length;
      settings.activeCurrency = CURRENCIES[nextIdx];
      saveState();
      updateCurrencyButtonLabel();
      renderActiveView();
    });

    document.getElementById('searchOrdersInput')?.addEventListener('input', renderPipeline);
    document.getElementById('financeStatusFilter')?.addEventListener('change', renderFinance);

    // Autocompletar producto del catálogo en formulario de pedido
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

    // Envío de formularios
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
              updatedPayments.push({ amount: diff, method: fd.get('method'), date: `${today} (ajuste)` });
            } else {
              updatedPayments = paid > 0 ? [{ amount: paid, method: fd.get('method'), date: `${today} (editado)` }] : [];
            }
          }

          orders[idx] = {
            ...prev,
            customer: String(fd.get('customer') || '').trim(),
            phone: String(fd.get('phone') || '').replace(/\D/g, ''),
            segment: fd.get('segment'),
            product: String(fd.get('product') || '').trim(),
            qty,
            costTotal,
            total,
            paid,
            stage: finalStage,
            method: fd.get('method'),
            channel: fd.get('channel'),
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
          segment: fd.get('segment'),
          product: String(fd.get('product') || '').trim(),
          qty,
          costTotal,
          total,
          paid,
          stage: finalStage,
          method: fd.get('method'),
          channel: fd.get('channel'),
          delivery: String(fd.get('delivery') || '').trim() || 'Acordar entrega',
          payments: paid > 0 ? [{ amount: paid, method: fd.get('method'), date: today }] : []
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
      if (!o) return;

      const fd = new FormData(e.target);
      const amount = parseFloat(fd.get('amount')) || 0;
      const method = fd.get('method');
      if (amount <= 0) return;

      o.paid = Math.min(safeNum(o.total), safeNum(o.paid) + amount);
      o.method = method;
      if (!Array.isArray(o.payments)) o.payments = [];
      o.payments.push({ amount, method, date: new Date().toLocaleDateString('es-VE') });

      if (o.stage === 'cotizando') o.stage = 'apartado';
      if (o.paid >= safeNum(o.total)) o.stage = 'entregar';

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
          if (!confirm(`Se cargarán ${data.orders.length} pedidos y ${data.products.length} productos, reemplazando los actuales. ¿Continuar?`)) {
            return;
          }
          orders = data.orders;
          products = data.products;
          if (data.settings) {
            settings = {
              exchangeRate: safeNum(data.settings.exchangeRate),
              copRate: safeNum(data.settings.copRate),
              monthlyGoal: safeNum(data.settings.monthlyGoal),
              activeCurrency: CURRENCIES.includes(data.settings.activeCurrency) ? data.settings.activeCurrency : 'USD'
            };
            if (rateInput) rateInput.value = settings.exchangeRate || '';
            if (copRateInput) copRateInput.value = settings.copRate || '';
            if (monthlyGoalInput) monthlyGoalInput.value = settings.monthlyGoal || '';
            if (mobileGoalInput) mobileGoalInput.value = settings.monthlyGoal || '';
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
      if (mobileGoalInput) mobileGoalInput.value = '';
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

    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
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
