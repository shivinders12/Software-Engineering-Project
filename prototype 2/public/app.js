/**
 * BATTIFY PROTOTYPE 2 — Application Logic
 * Rewritten for the minimal light design system.
 */

// ─── State ────────────────────────────────────────────────────────────────────
const state = {
  currentUser: JSON.parse(localStorage.getItem('battify_user') || 'null'),
  token: localStorage.getItem('battify_token') || '',
  currentView: 'customer',
  batteries: [],
  orders: [],
  activeCustomerOrder: null,
  wizardData: null,
  selectedBattery: null,
  activeCategory: 'ALL',
  selectedTechOrderId: null,
  lastRenderedTechOrderId: null,
  assignOrderId: null,
  monitorOrderId: null,
  adminOrderFilter: 'ALL',
  adminOrderSearch: '',
  batterySearch: '',
  editingBatteryId: null,
  orderMap: null,
  orderMarker: null,
  selectedCoords: { lat: null, lng: null },
  html5QrScanner: null,
  recommendedInverterAh: 150,
  adminTechnicians: [],
  buybackEstimate: { rebate: 935, weight: 11, condition: 'A' }
};

const STATE_ORDER = ['Placed','Confirmed','Assigned','Dispatched','Delivered','Installed','Completed'];

// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Always require login; redirect to login page if no session
  if (!state.token || !state.currentUser) {
    window.location.replace('/login.html');
    return;
  }

  renderNav();
  initEventListeners();
  loadVehicleWizardData();
  loadData();

  document.getElementById('admin-date').textContent = new Date().toLocaleDateString('en-IN', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });

  // Auto-switch to customer view if user is a customer
  if (state.currentUser?.role === 'customer') switchView('customer');
  else if (state.currentUser?.role === 'technician') switchView('technician');
  else switchView('admin');

  // Pollers
  setInterval(() => {
    if (state.activeCustomerOrder && state.activeCustomerOrder.status !== 'Completed') pollCustomerOrder();
    if (state.currentView === 'admin' || state.currentView === 'technician') silentRefreshOrders();
  }, 5000);
});

// ─── Nav ──────────────────────────────────────────────────────────────────────
function renderNav() {
  const u = state.currentUser;
  if (!u) return;
  const navName = document.getElementById('nav-user-name');
  if (navName) navName.textContent = u.name;
  const initials = u.name.split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
  const techAv = document.getElementById('tech-av');
  const techName = document.getElementById('tech-name-display');
  if (techAv) techAv.textContent = initials;
  if (techName) techName.textContent = u.name;
}

// ─── Event Listeners ──────────────────────────────────────────────────────────
function initEventListeners() {
  // Nav tabs
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.addEventListener('click', e => switchView(e.currentTarget.getAttribute('data-view')));
  });

  // Sign out
  document.getElementById('btn-signout')?.addEventListener('click', () => {
    localStorage.removeItem('battify_token');
    localStorage.removeItem('battify_user');
    window.location.href = '/login.html';
  });

  // Assign & Monitor modals
  document.getElementById('btn-close-assign-modal')?.addEventListener('click', () => {
    document.getElementById('assign-modal').style.display = 'none';
  });
  document.getElementById('assign-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
  });
  document.getElementById('btn-close-monitor-modal')?.addEventListener('click', () => {
    state.monitorOrderId = null;
    document.getElementById('monitor-modal').style.display = 'none';
  });
  document.getElementById('monitor-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) {
      state.monitorOrderId = null;
      e.currentTarget.style.display = 'none';
    }
  });

  // Order modal close
  document.getElementById('btn-close-order-modal').addEventListener('click', () => {
    document.getElementById('order-modal').style.display = 'none';
  });
  document.getElementById('btn-cancel-order').addEventListener('click', () => {
    document.getElementById('order-modal').style.display = 'none';
  });
  document.getElementById('order-modal').addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
  });

  // Trade-in toggle
  document.getElementById('order-tradein').addEventListener('change', e => {
    document.getElementById('tradein-fields').style.display = e.target.checked ? 'flex' : 'none';
    updateOrderModalPrice();
  });
  document.getElementById('tradein-type').addEventListener('change', updateOrderModalPrice);
  document.getElementById('tradein-cond').addEventListener('change', updateOrderModalPrice);

  // Order form submit
  document.getElementById('order-form').addEventListener('submit', submitOrder);

  // Category filters
  document.getElementById('category-filters').addEventListener('click', e => {
    const btn = e.target.closest('.cat-pill');
    if (!btn) return;
    document.querySelectorAll('.cat-pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.activeCategory = btn.getAttribute('data-cat');
    renderBatteries();
  });

  // Tool tabs
  document.querySelectorAll('.tab-btn').forEach(tab => {
    tab.addEventListener('click', e => {
      const tool = e.currentTarget.getAttribute('data-tool');
      document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
      e.currentTarget.classList.add('active');
      document.querySelectorAll('.tool-panel').forEach(p => p.style.display = 'none');
      document.getElementById(`tool-${tool}`).style.display = 'block';
    });
  });

  // Vehicle wizard
  document.getElementById('vf-category').addEventListener('change', populateVfMakes);
  document.getElementById('vf-make').addEventListener('change', populateVfModels);
  document.getElementById('vf-model').addEventListener('change', updateVfSpec);
  document.getElementById('btn-vf-apply').addEventListener('click', applyVehicleFilter);

  // Inverter battery search
  document.getElementById('btn-inverter-search')?.addEventListener('click', applyInverterBatterySearch);

  // Admin create technician modal
  document.getElementById('btn-create-tech')?.addEventListener('click', () => {
    document.getElementById('technician-form')?.reset();
    document.getElementById('tech-create-title').value = 'Field Technician';
    document.getElementById('technician-modal').style.display = 'flex';
  });
  document.getElementById('btn-close-tech-modal')?.addEventListener('click', () => {
    document.getElementById('technician-modal').style.display = 'none';
  });
  document.getElementById('btn-cancel-tech-modal')?.addEventListener('click', () => {
    document.getElementById('technician-modal').style.display = 'none';
  });
  document.getElementById('technician-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
  });
  document.getElementById('technician-form')?.addEventListener('submit', createTechnicianAccount);

  // Scrap calc
  calcScrap();

  // Technician buttons
  document.getElementById('btn-tech-dispatched').addEventListener('click', () => advanceTechOrder('Dispatched'));
  document.getElementById('btn-tech-delivered').addEventListener('click', () => advanceTechOrder('Delivered'));
  document.getElementById('btn-certify-installation').addEventListener('click', certifyInstallation);

  // Order map pin buttons
  document.getElementById('btn-find-pin')?.addEventListener('click', geocodeOrderAddress);
  document.getElementById('btn-use-gps')?.addEventListener('click', useCurrentGps);

  // Technician barcode scanner buttons
  document.getElementById('btn-scan-camera')?.addEventListener('click', startBarcodeCamera);
  document.getElementById('btn-stop-camera')?.addEventListener('click', stopBarcodeCamera);
  document.getElementById('btn-scan-photo')?.addEventListener('click', () => {
    document.getElementById('tech-barcode-file')?.click();
  });
  document.getElementById('tech-barcode-file')?.addEventListener('change', scanBarcodeFromPhoto);

  // Admin order history filters
  document.getElementById('admin-order-filters')?.addEventListener('click', e => {
    const btn = e.target.closest('.cat-pill');
    if (!btn) return;
    document.querySelectorAll('#admin-order-filters .cat-pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.adminOrderFilter = btn.getAttribute('data-filter') || 'ALL';
    renderAdminOrdersTable();
  });

  // Admin add/edit battery modal
  document.getElementById('btn-add-battery')?.addEventListener('click', () => openBatteryModal(null));
  document.getElementById('btn-close-bat-modal')?.addEventListener('click', () => {
    document.getElementById('battery-modal').style.display = 'none';
  });
  document.getElementById('btn-cancel-bat-modal')?.addEventListener('click', () => {
    document.getElementById('battery-modal').style.display = 'none';
  });
  document.getElementById('battery-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
  });
  document.getElementById('battery-form')?.addEventListener('submit', saveBatterySku);

  // Invoice & Warranty Certificate modal
  document.getElementById('btn-close-doc-modal')?.addEventListener('click', () => {
    document.getElementById('doc-modal').style.display = 'none';
  });
  document.getElementById('doc-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
  });
  document.getElementById('btn-print-doc')?.addEventListener('click', () => window.print());
  document.getElementById('btn-track-invoice')?.addEventListener('click', () => {
    if (state.activeCustomerOrder) openDocModal(state.activeCustomerOrder.id, 'invoice');
  });
  document.getElementById('btn-track-cert')?.addEventListener('click', () => {
    if (state.activeCustomerOrder) openDocModal(state.activeCustomerOrder.id, 'certificate');
  });
  document.getElementById('btn-track-cancel')?.addEventListener('click', () => {
    if (state.activeCustomerOrder) cancelOrder(state.activeCustomerOrder.id);
  });

  // Search inputs
  document.getElementById('battery-search')?.addEventListener('input', e => {
    state.batterySearch = e.target.value.trim().toLowerCase();
    renderBatteries();
  });
  document.getElementById('admin-order-search')?.addEventListener('input', e => {
    state.adminOrderSearch = e.target.value.trim().toLowerCase();
    renderAdminOrdersTable();
  });
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function switchView(view) {
  state.currentView = view;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(`view-${view}`)?.classList.add('active');
  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.toggle('active', t.getAttribute('data-view') === view);
  });
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
async function switchPersona(userId) {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ demo_user_id: parseInt(userId) })
    });
    const data = await res.json();
    if (data.success) {
      state.currentUser = data.user;
      state.token = data.token;
      localStorage.setItem('battify_token', data.token);
      localStorage.setItem('battify_user', JSON.stringify(data.user));
      renderNav();
      loadData();
      const role = data.user.role;
      if (role === 'customer') switchView('customer');
      else if (role === 'technician') switchView('technician');
      else switchView('admin');
    }
  } catch (err) { console.error(err); }
}

async function loginUser(email, password) {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (data.success) {
      state.currentUser = data.user;
      state.token = data.token;
      localStorage.setItem('battify_token', data.token);
      localStorage.setItem('battify_user', JSON.stringify(data.user));
      renderNav();
      loadData();
      const role = data.user.role;
      if (role === 'customer') switchView('customer');
      else if (role === 'technician') switchView('technician');
      else switchView('admin');
    } else {
      showToast(data.error || 'Login failed', 'error');
    }
  } catch (err) { showToast('Connection error', 'error'); }
}

function authHeaders() {
  return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.token}` };
}

// ─── Data Loading ─────────────────────────────────────────────────────────────
async function loadData() {
  await Promise.all([loadBatteries(), loadOrders(), loadStats()]);
}

async function loadBatteries() {
  try {
    const res = await fetch('/api/batteries', { headers: authHeaders() });
    const data = await res.json();
    if (data.success) {
      state.batteries = data.data;
      renderBatteries();
      renderAdminInventoryTable();
    }
  } catch (err) { console.error(err); }
}

async function loadOrders() {
  try {
    const res = await fetch('/api/orders', { headers: authHeaders() });
    const data = await res.json();
    if (data.success) {
      state.orders = data.data;
      renderAdminNotification();
      renderAdminOrdersTable();
      renderTechOrdersList();
      if (state.currentUser?.role === 'admin') {
        loadAdminTechnicians();
      }
      const techBadge = document.getElementById('nav-tech-badge');
      if (techBadge) techBadge.textContent = state.orders.filter(o => o.status !== 'Completed').length;

      // Keep customer's latest order & history visible on refresh
      if (state.currentUser?.role === 'customer') {
        renderCustomerOrderHistory();
        if (state.orders.length) {
          const active = state.orders.find(o => o.status !== 'Completed') || state.orders[0];
          state.activeCustomerOrder = active;
          renderCustomerOrderTracker(active);
        }
      }

      // Live-refresh monitor modal if open
      if (state.monitorOrderId) {
        refreshMonitorModal(state.monitorOrderId);
      }
    }
  } catch (err) { console.error(err); }
}

async function silentRefreshOrders() {
  try {
    const res = await fetch('/api/orders', { headers: authHeaders() });
    const data = await res.json();
    if (data.success) {
      state.orders = data.data;
      renderAdminNotification();
      renderAdminOrdersTable();
      renderTechOrdersList();
      if (state.currentUser?.role === 'admin') {
        loadAdminTechnicians();
      }
      if (state.monitorOrderId) {
        refreshMonitorModal(state.monitorOrderId);
      }
    }
  } catch (err) {}
}

async function loadStats() {
  try {
    const res = await fetch('/api/stats', { headers: authHeaders() });
    const data = await res.json();
    if (data.success) {
      const d = data.data;
      document.getElementById('kpi-total').textContent = d.totalOrders;
      document.getElementById('kpi-active').textContent = d.activeOrders;
      document.getElementById('kpi-completed').textContent = d.completedOrders;
      document.getElementById('kpi-revenue').textContent = `₹${d.totalRevenue.toLocaleString('en-IN')}`;
      document.getElementById('kpi-scrap').textContent = `${d.totalScrapKg} kg`;
      document.getElementById('kpi-lowstock').textContent = d.lowStockCount;
    }
  } catch (err) { console.error(err); }
}

// ─── Battery Catalogue ────────────────────────────────────────────────────────
function renderBatteries() {
  const grid = document.getElementById('battery-grid');
  const q = state.batterySearch;
  const filtered = state.batteries.filter(b => {
    const catMatch = state.activeCategory === 'ALL' || b.application_type === state.activeCategory;
    if (!catMatch) return false;
    if (!q) return true;
    const hay = `${b.brand} ${b.model_name} ${b.application_type} ${b.compatible_makes || ''} ${b.compatible_models || ''}`.toLowerCase();
    return hay.includes(q);
  });

  if (!filtered.length) {
    grid.innerHTML = `<div style="grid-column:1/-1; padding:40px; text-align:center; color:#9ca3af; font-size:14px;">
      No batteries found for this category.</div>`;
    return;
  }

  grid.innerHTML = filtered.map(b => {
    const isLow = b.stock_available <= 5;
    const isOut = b.stock_available <= 0;
    return `
    <div class="battery-card${isOut ? ' bc-out-of-stock' : ''}" onclick="openOrderModal(${b.id})">
      <div class="bc-top">
        <span class="bc-brand">${b.brand}</span>
        <span class="bc-cat">${b.application_type}</span>
      </div>
      <div class="bc-name">${b.model_name}</div>
      <div class="bc-specs">
        <span><strong>${b.capacity_ah} Ah</strong> · ${b.voltage}V</span>
        <span><strong>${b.warranty_months}mo</strong> warranty</span>
      </div>
      ${b.compatible_models ? `<div class="bc-compat">Fits: ${b.compatible_models.split(',').slice(0,3).join(', ')}</div>` : ''}
      <div class="bc-footer">
        <div>
          <div class="bc-price">₹${b.price.toLocaleString('en-IN')}</div>
          <div class="bc-warranty">${b.seller_name}</div>
        </div>
        <div style="text-align:right;">
          ${isOut
            ? `<span style="font-size:12px; color:#dc2626; font-weight:600;">Out of stock</span>`
            : `<button class="btn-green-sm" onclick="event.stopPropagation(); openOrderModal(${b.id})">Book →</button>
               <div class="bc-stock-label ${isLow ? 'bc-stock-low' : ''}">${b.stock_available} left</div>`
          }
        </div>
      </div>
    </div>`;
  }).join('');
}

// ─── Order Modal ──────────────────────────────────────────────────────────────
function openOrderModal(batteryId) {
  const battery = state.batteries.find(b => b.id === batteryId);
  if (!battery) return;
  state.selectedBattery = battery;

  document.getElementById('modal-battery-title').textContent = `${battery.brand} ${battery.model_name}`;
  document.getElementById('modal-battery-specs').textContent = `${battery.capacity_ah} Ah · ${battery.voltage}V · ${battery.warranty_months} months warranty`;
  document.getElementById('modal-battery-price').textContent = `₹${battery.price.toLocaleString('en-IN')}`;
  document.getElementById('modal-price-total').textContent = `₹${battery.price.toLocaleString('en-IN')}`;
  document.getElementById('row-discount').style.display = 'none';

  // Pre-fill user info
  if (state.currentUser) {
    document.getElementById('order-name').value = state.currentUser.name || '';
    document.getElementById('order-phone').value = state.currentUser.phone || '';
  }
  document.getElementById('order-tradein').checked = false;
  document.getElementById('tradein-fields').style.display = 'none';

  document.getElementById('order-modal').style.display = 'flex';
  setTimeout(initOrderMap, 50);
}

// ─── Map Pin Picker & Google Maps Integration ────────────────────────────────
function initOrderMap() {
  const mapEl = document.getElementById('order-map');
  if (!mapEl || typeof L === 'undefined') return;

  const defaultLat = state.selectedCoords.lat || 30.3398;
  const defaultLng = state.selectedCoords.lng || 76.3869;

  if (!state.orderMap) {
    state.orderMap = L.map('order-map', { preferCanvas: true }).setView([defaultLat, defaultLng], 13);
    // Fast Google Maps street tiles (no API key required)
    L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 20,
      attribution: '&copy; Google Maps'
    }).addTo(state.orderMap);

    state.orderMarker = L.marker([defaultLat, defaultLng], { draggable: true }).addTo(state.orderMap);
    state.orderMarker.on('dragend', () => {
      const pos = state.orderMarker.getLatLng();
      setOrderPin(pos.lat, pos.lng, true);
    });
    state.orderMap.on('click', e => {
      setOrderPin(e.latlng.lat, e.latlng.lng, true);
    });
  } else {
    state.orderMap.invalidateSize();
  }
}

let reverseGeoController = null;

async function setOrderPin(lat, lng, reverseGeocode = false) {
  state.selectedCoords = { lat, lng };
  if (state.orderMarker && state.orderMap) {
    state.orderMarker.setLatLng([lat, lng]);
    state.orderMap.panTo([lat, lng], { animate: false });
  }
  const gmapLink = document.getElementById('order-gmap-preview');
  if (gmapLink) {
    gmapLink.href = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    gmapLink.style.display = 'inline-flex';
  }
  const statusEl = document.getElementById('order-pin-status');
  if (statusEl) {
    statusEl.textContent = `Pinned: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }

  if (reverseGeocode) {
    // Cancel any in-flight reverse geocode so rapid taps stay instant
    if (reverseGeoController) reverseGeoController.abort();
    reverseGeoController = new AbortController();
    const timer = setTimeout(() => reverseGeoController.abort(), 3000);
    try {
      const res = await fetch(
        `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`,
        { signal: reverseGeoController.signal }
      );
      const data = await res.json();
      const props = data?.features?.[0]?.properties;
      if (props) {
        const parts = [props.name, props.street, props.district || props.suburb, props.city || props.town, props.state]
          .filter(Boolean);
        if (parts.length) document.getElementById('order-address').value = parts.join(', ');
      }
    } catch {} finally {
      clearTimeout(timer);
    }
  }
}

async function geocodeOrderAddress() {
  const addr = document.getElementById('order-address').value.trim();
  const statusEl = document.getElementById('order-pin-status');
  if (!addr) {
    if (statusEl) statusEl.textContent = 'Enter an address first, or tap the map.';
    return;
  }
  if (statusEl) statusEl.textContent = 'Finding pin…';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    // Photon is fast & CDN-cached compared to Nominatim
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(addr)}&limit=1`,
      { signal: controller.signal }
    );
    const data = await res.json();
    const coords = data?.features?.[0]?.geometry?.coordinates;
    if (coords && coords.length >= 2) {
      const lng = parseFloat(coords[0]);
      const lat = parseFloat(coords[1]);
      setOrderPin(lat, lng, false);
      if (state.orderMap) state.orderMap.setView([lat, lng], 15, { animate: false });
    } else if (statusEl) {
      statusEl.textContent = 'Address not found — tap map to drop pin manually.';
    }
  } catch {
    if (statusEl) statusEl.textContent = 'Search timed out — tap map to drop pin manually.';
  } finally {
    clearTimeout(timer);
  }
}

async function useCurrentGps() {
  const statusEl = document.getElementById('order-pin-status');

  // Mobile browsers block navigator.geolocation on non-HTTPS LAN URLs (e.g. http://192.168.x.x)
  const isLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!window.isSecureContext && !isLocalhost) {
    if (statusEl) statusEl.textContent = 'Phone GPS needs HTTPS — locating approximate area…';
    try {
      const res = await fetch('https://ipapi.co/json/');
      const data = await res.json();
      if (data?.latitude && data?.longitude) {
        setOrderPin(data.latitude, data.longitude, true);
        if (state.orderMap) state.orderMap.setView([data.latitude, data.longitude], 14, { animate: false });
        if (statusEl) statusEl.textContent = 'Approximate area pinned (GPS requires HTTPS) — tap map to adjust.';
        return;
      }
    } catch {}
    if (statusEl) statusEl.textContent = 'GPS requires HTTPS on phone — type address & click Find Pin, or tap map.';
    return;
  }

  if (!navigator.geolocation) {
    if (statusEl) statusEl.textContent = 'GPS not supported — tap map or use Find Pin.';
    return;
  }

  if (statusEl) statusEl.textContent = 'Getting location…';
  navigator.geolocation.getCurrentPosition(
    pos => {
      setOrderPin(pos.coords.latitude, pos.coords.longitude, true);
      if (state.orderMap) state.orderMap.setView([pos.coords.latitude, pos.coords.longitude], 16, { animate: false });
    },
    err => {
      if (!statusEl) return;
      if (err.code === 1) {
        statusEl.textContent = 'Location blocked by browser/OS — enable Location or tap map to pin.';
      } else if (err.code === 2) {
        statusEl.textContent = 'Location unavailable on this device — use Find Pin or tap map.';
      } else {
        statusEl.textContent = 'Location timed out — use Find Pin or tap map.';
      }
    },
    { enableHighAccuracy: false, maximumAge: 60000, timeout: 6000 }
  );
}

function buildGoogleMapsDirectionsUrl(order) {
  const dest = (order.delivery_lat != null && order.delivery_lng != null)
    ? `${order.delivery_lat},${order.delivery_lng}`
    : encodeURIComponent(order.delivery_address || '');
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`;
}

async function updateOrderModalPrice() {
  const battery = state.selectedBattery;
  if (!battery) return;
  const tradein = document.getElementById('order-tradein').checked;
  if (!tradein) {
    document.getElementById('row-discount').style.display = 'none';
    document.getElementById('modal-price-total').textContent = `₹${battery.price.toLocaleString('en-IN')}`;
    return;
  }
  const type = document.getElementById('tradein-type').value;
  const cond = document.getElementById('tradein-cond').value;
  try {
    const res = await fetch('/api/buyback/estimate', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ application_type: type, condition: cond })
    });
    const data = await res.json();
    if (data.success) {
      const rebate = data.data.rebate_amount;
      state.buybackEstimate = { rebate, weight: data.data.weight_kg, condition: cond };
      document.getElementById('modal-rebate-amount').textContent = `– ₹${rebate.toLocaleString('en-IN')}`;
      document.getElementById('row-discount').style.display = 'flex';
      const total = Math.max(0, battery.price - rebate);
      document.getElementById('modal-price-total').textContent = `₹${total.toLocaleString('en-IN')}`;
    }
  } catch (err) {}
}

async function submitOrder(e) {
  e.preventDefault();
  const battery = state.selectedBattery;
  if (!battery) return;
  const tradein = document.getElementById('order-tradein').checked;
  const payload = {
    customer_name: document.getElementById('order-name').value,
    customer_phone: document.getElementById('order-phone').value,
    delivery_address: document.getElementById('order-address').value,
    delivery_slot: document.getElementById('order-slot').value,
    battery_id: battery.id,
    buyback_opted: tradein,
    old_battery_type: tradein ? document.getElementById('tradein-type').value : null,
    old_battery_condition: tradein ? document.getElementById('tradein-cond').value : null,
    old_battery_weight: tradein ? state.buybackEstimate.weight : 0,
    buyback_rebate: tradein ? state.buybackEstimate.rebate : 0,
    delivery_lat: state.selectedCoords.lat,
    delivery_lng: state.selectedCoords.lng
  };
  try {
    const res = await fetch('/api/orders', {
      method: 'POST', headers: authHeaders(), body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      document.getElementById('order-modal').style.display = 'none';
      state.activeCustomerOrder = data.order;
      renderCustomerOrderTracker(data.order);
      document.getElementById('customer-tracker-section').style.display = 'block';
      loadData();
      switchView('customer');
    } else {
      showToast(data.error || 'Failed to place order', 'error');
    }
  } catch (err) { showToast('Connection error', 'error'); }
}

// ─── Customer Order Tracker ───────────────────────────────────────────────────
async function pollCustomerOrder() {
  if (!state.activeCustomerOrder) return;
  try {
    const res = await fetch(`/api/orders/${state.activeCustomerOrder.id}`, { headers: authHeaders() });
    const data = await res.json();
    if (data.success) {
      state.activeCustomerOrder = data.data;
      renderCustomerOrderTracker(data.data);
    }
  } catch (err) {}
}

function renderCustomerOrderTracker(order) {
  if (!order) { document.getElementById('customer-tracker-section').style.display = 'none'; return; }
  document.getElementById('customer-tracker-section').style.display = 'block';

  document.getElementById('track-order-num').textContent = order.order_number;
  document.getElementById('track-battery-info').textContent = `${order.battery_name} · ${order.delivery_slot}`;
  const badge = document.getElementById('track-status-badge');
  badge.textContent = order.status;
  badge.className = `status-badge ${order.status.toLowerCase()}`;

  document.getElementById('track-tech-name').textContent = order.assigned_technician_name || 'Dispatching…';
  document.getElementById('track-net-amount').textContent = `₹${order.final_amount.toLocaleString('en-IN')}`;
  document.getElementById('track-voltage-reading').textContent = order.voltage_reading
    ? `${order.voltage_reading}V (${order.voltage_status})` : 'Pending';
  document.getElementById('track-serial-num').textContent = order.new_serial_number || 'Awaiting scan';

  const currentIdx = STATE_ORDER.indexOf(order.status);
  const nodes = document.querySelectorAll('.step-node');
  const lines = document.querySelectorAll('.step-line');

  nodes.forEach((node, i) => {
    node.classList.remove('completed', 'current');
    if (i < currentIdx) node.classList.add('completed');
    else if (i === currentIdx) node.classList.add('current');
  });
  lines.forEach((line, i) => {
    line.classList.toggle('active', i < currentIdx);
  });

  const certBtn = document.getElementById('btn-track-cert');
  if (certBtn) certBtn.style.display = order.status === 'Completed' ? 'inline-flex' : 'none';
  const cancelBtn = document.getElementById('btn-track-cancel');
  if (cancelBtn) cancelBtn.style.display = ['Placed', 'Confirmed', 'Assigned'].includes(order.status) ? 'inline-flex' : 'none';
}

function renderCustomerOrderHistory() {
  const list = document.getElementById('customer-history-list');
  if (!list) return;
  if (!state.orders.length) {
    list.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:13px;">No orders placed yet.</div>`;
    return;
  }
  list.innerHTML = state.orders.map(o => {
    const dateStr = o.created_at ? new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return `
      <div class="cust-history-item">
        <div class="chi-main">
          <div class="chi-title">
            <span class="mono-text">${o.order_number}</span> · ${o.battery_name}
          </div>
          <div class="chi-sub">
            ${dateStr} · ₹${o.final_amount.toLocaleString('en-IN')} ·
            <span class="status-badge ${o.status.toLowerCase()}" style="padding:1px 8px;font-size:10px;">${o.status}</span>
          </div>
        </div>
        <div class="chi-actions">
          <button class="btn-outline-sm" type="button" onclick="openDocModal(${o.id}, 'invoice')">Invoice</button>
          ${o.status === 'Completed'
            ? `<button class="btn-green-sm" type="button" onclick="openDocModal(${o.id}, 'certificate')">Warranty</button>`
            : ''}
        </div>
      </div>
    `;
  }).join('');
}

function openDocModal(orderId, type = 'invoice') {
  const order = state.orders.find(o => o.id === orderId) || (state.activeCustomerOrder?.id === orderId ? state.activeCustomerOrder : null);
  if (!order) return;

  const battery = state.batteries.find(b => b.id === order.battery_id);
  const warrantyMonths = battery ? battery.warranty_months : 36;
  const issueDate = new Date(order.updated_at || order.created_at || Date.now());
  const expiryDate = new Date(issueDate);
  expiryDate.setMonth(expiryDate.getMonth() + warrantyMonths);
  const fmtDate = d => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

  const isCert = type === 'certificate';
  document.getElementById('doc-modal-title').textContent = isCert ? 'Digital Warranty Certificate' : 'Tax Invoice';
  document.getElementById('doc-modal-sub').textContent = `${order.order_number} · ${order.customer_name}`;

  const body = document.getElementById('doc-body');
  if (isCert) {
    body.innerHTML = `
      <div class="doc-top">
        <div>
          <div class="doc-brand">Battify</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">Patiala Regional Hub · Certified Installation</div>
        </div>
        <span class="doc-type">Warranty Certificate</span>
      </div>
      <div class="doc-grid">
        <div><div class="doc-field-label">Customer</div><div class="doc-field-val">${order.customer_name}</div></div>
        <div><div class="doc-field-label">Order Number</div><div class="doc-field-val mono-text">${order.order_number}</div></div>
        <div><div class="doc-field-label">Battery Model</div><div class="doc-field-val">${order.battery_name}</div></div>
        <div><div class="doc-field-label">Serial Number</div><div class="doc-field-val mono-text">${order.new_serial_number || 'N/A'}</div></div>
        <div><div class="doc-field-label">Verified Resting Voltage</div><div class="doc-field-val">${order.voltage_reading ? `${order.voltage_reading}V DC` : 'Verified'}</div></div>
        <div><div class="doc-field-label">Installed &amp; Certified By</div><div class="doc-field-val">${order.assigned_technician_name || 'Battify Technician'}</div></div>
        <div><div class="doc-field-label">Installation Date</div><div class="doc-field-val">${fmtDate(issueDate)}</div></div>
        <div><div class="doc-field-label">Warranty Valid Until</div><div class="doc-field-val text-green">${fmtDate(expiryDate)} (${warrantyMonths} months)</div></div>
      </div>
      <div class="doc-cert-seal">
        <strong>Warranty Active:</strong> ${order.voltage_status || 'Multimeter health check passed at installation.'} Keep this certificate and serial number <span class="mono-text"><strong>${order.new_serial_number || ''}</strong></span> for warranty claims.
      </div>
    `;
  } else {
    const rebate = order.verified_rebate ?? order.buyback_rebate ?? 0;
    body.innerHTML = `
      <div class="doc-top">
        <div>
          <div class="doc-brand">Battify</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">Patiala Regional Hub · On-Demand Battery Services</div>
        </div>
        <span class="doc-type">Invoice</span>
      </div>
      <div class="doc-grid">
        <div><div class="doc-field-label">Billed To</div><div class="doc-field-val">${order.customer_name} (${order.customer_phone})</div></div>
        <div><div class="doc-field-label">Invoice / Order #</div><div class="doc-field-val mono-text">${order.order_number}</div></div>
        <div><div class="doc-field-label">Delivery Location</div><div class="doc-field-val">${order.delivery_address}</div></div>
        <div><div class="doc-field-label">Order Date &amp; Status</div><div class="doc-field-val">${fmtDate(issueDate)} · ${order.status}</div></div>
      </div>
      <table class="doc-table">
        <thead>
          <tr><th>Description</th><th style="text-align:right;">Amount</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>${order.battery_name} <span style="color:var(--text-muted);font-size:12px;">(${warrantyMonths} mo warranty)</span></td>
            <td style="text-align:right;">₹${order.base_price.toLocaleString('en-IN')}</td>
          </tr>
          ${order.buyback_opted ? `
          <tr>
            <td>Old Battery Scrap Buyback (${order.old_battery_type || 'Lead-Acid'}, Grade ${order.old_battery_condition || 'A'})</td>
            <td style="text-align:right;color:var(--green);">– ₹${rebate.toLocaleString('en-IN')}</td>
          </tr>` : ''}
          <tr>
            <td>On-Site Delivery &amp; Multimeter Installation</td>
            <td style="text-align:right;color:var(--green);">Free</td>
          </tr>
          <tr class="doc-total-row">
            <td>Total Payable</td>
            <td style="text-align:right;">₹${order.final_amount.toLocaleString('en-IN')}</td>
          </tr>
        </tbody>
      </table>
    `;
  }
  document.getElementById('doc-modal').style.display = 'flex';
}

// ─── Admin Notification, Orders Table, Assign & Monitor ──────────────────────
function renderAdminNotification() {
  const banner = document.getElementById('admin-new-order-banner');
  if (!banner) return;
  const pending = state.orders.filter(o => !o.assigned_technician_id && o.status !== 'Completed' && o.status !== 'Cancelled');
  if (!pending.length) {
    banner.style.display = 'none';
    return;
  }
  const latest = pending[0];
  document.getElementById('aab-title').textContent =
    pending.length === 1
      ? `New order received: ${latest.order_number}`
      : `${pending.length} new orders awaiting technician assignment`;
  document.getElementById('aab-desc').textContent =
    `${latest.customer_name} · ${latest.battery_name} · ${latest.delivery_address}`;
  document.getElementById('btn-aab-assign').onclick = () => openAssignModal(latest.id);
  banner.style.display = 'flex';
}

function renderAdminOrdersTable() {
  const tbody = document.getElementById('admin-orders-tbody');
  if (!tbody) return;
  const q = state.adminOrderSearch;
  const filtered = state.orders.filter(o => {
    const statusMatch =
      state.adminOrderFilter === 'ACTIVE' ? (o.status !== 'Completed' && o.status !== 'Cancelled') :
      state.adminOrderFilter === 'COMPLETED' ? (o.status === 'Completed' || o.status === 'Cancelled') : true;
    if (!statusMatch) return false;
    if (!q) return true;
    const hay = `${o.order_number} ${o.customer_name} ${o.customer_phone} ${o.battery_name}`.toLowerCase();
    return hay.includes(q);
  });
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#9ca3af;padding:24px;">No orders in this view.</td></tr>`;
    return;
  }
  tbody.innerHTML = filtered.map(o => {
    let actionHtml = '';
    if (o.status === 'Cancelled') {
      actionHtml = `<button class="btn-outline-sm" onclick="openMonitorModal(${o.id})">Details</button>`;
    } else if (!o.assigned_technician_id && o.status !== 'Completed') {
      actionHtml = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn-green-sm" onclick="openAssignModal(${o.id})">Assign Tech</button>
          <button class="btn-outline-sm" style="color:var(--danger);border-color:#fecaca;" onclick="cancelOrder(${o.id})">Cancel</button>
        </div>`;
    } else if (o.status !== 'Completed') {
      const canCancel = ['Placed', 'Confirmed', 'Assigned'].includes(o.status);
      actionHtml = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn-outline-sm" onclick="openMonitorModal(${o.id})">Monitor</button>
          ${canCancel ? `<button class="btn-outline-sm" style="color:var(--danger);border-color:#fecaca;" onclick="cancelOrder(${o.id})">Cancel</button>` : ''}
        </div>`;
    } else {
      actionHtml = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn-outline-sm" onclick="openDocModal(${o.id}, 'invoice')">Invoice</button>
          <button class="btn-green-sm" onclick="openDocModal(${o.id}, 'certificate')">Cert</button>
        </div>`;
    }
    return `
    <tr>
      <td><span style="font-family:monospace;font-size:12px;font-weight:700;">${o.order_number}</span></td>
      <td>
        <div style="font-weight:600;">${o.customer_name}</div>
        <div style="font-size:12px;color:#9ca3af;">${o.customer_phone}</div>
      </td>
      <td style="max-width:160px;">
        <div style="font-weight:500;">${o.battery_name}</div>
      </td>
      <td style="font-size:12px;color:#6b7280;">${o.delivery_slot}</td>
      <td style="font-size:12px;">
        ${o.assigned_technician_name
          ? `<strong>${o.assigned_technician_name}</strong>`
          : '<span style="color:#d97706;font-weight:500;">Unassigned</span>'}
      </td>
      <td><span class="status-badge ${o.status.toLowerCase()}">${o.status}</span></td>
      <td><strong>₹${o.final_amount.toLocaleString('en-IN')}</strong></td>
      <td>${actionHtml}</td>
    </tr>`;
  }).join('');
}

async function openAssignModal(orderId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order) return;
  state.assignOrderId = orderId;

  document.getElementById('assign-order-summary').textContent =
    `${order.order_number} · ${order.customer_name} · ${order.delivery_address}`;
  const errEl = document.getElementById('assign-error');
  errEl.style.display = 'none';
  errEl.textContent = '';

  const listEl = document.getElementById('assign-tech-list');
  listEl.innerHTML = `<div style="padding:16px;text-align:center;color:#9ca3af;font-size:13px;">Loading technicians…</div>`;
  document.getElementById('assign-modal').style.display = 'flex';

  try {
    const res = await fetch('/api/technicians', { headers: authHeaders() });
    const data = await res.json();
    if (!data.success) return;

    listEl.innerHTML = data.data.map(t => `
      <div class="assign-tech-row${t.is_busy ? ' busy' : ''}">
        <div>
          <div class="atr-name">${t.name}</div>
          <div class="atr-meta">${t.phone || ''} · ${t.role_title}</div>
          ${t.is_busy ? `<div class="atr-meta" style="color:#d97706;">Active on ${t.active_order_number} (${t.active_order_status})</div>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="atr-badge${t.is_busy ? ' busy' : ''}">${t.is_busy ? 'Busy' : 'Available'}</span>
          <button class="btn-green-sm" ${t.is_busy ? 'disabled' : ''} onclick="assignTechnician(${t.id})">Assign</button>
        </div>
      </div>
    `).join('');
  } catch {
    listEl.innerHTML = `<div class="inline-alert">Failed to load technicians.</div>`;
  }
}

async function assignTechnician(techId) {
  if (!state.assignOrderId) return;
  const errEl = document.getElementById('assign-error');
  errEl.style.display = 'none';
  try {
    const res = await fetch(`/api/orders/${state.assignOrderId}/assign`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ technician_id: techId })
    });
    const data = await res.json();
    if (data.success) {
      document.getElementById('assign-modal').style.display = 'none';
      state.assignOrderId = null;
      await loadData();
    } else {
      errEl.textContent = data.error || 'Could not assign technician.';
      errEl.style.display = 'block';
    }
  } catch {
    errEl.textContent = 'Connection error.';
    errEl.style.display = 'block';
  }
}

async function openMonitorModal(orderId) {
  state.monitorOrderId = orderId;
  document.getElementById('monitor-modal').style.display = 'flex';
  await refreshMonitorModal(orderId);
}

async function refreshMonitorModal(orderId) {
  try {
    const res = await fetch(`/api/orders/${orderId}`, { headers: authHeaders() });
    const data = await res.json();
    if (!data.success) return;
    const o = data.data;
    const history = data.history || [];

    document.getElementById('monitor-order-title').textContent = `Order ${o.order_number}`;
    document.getElementById('monitor-order-sub').textContent = `${o.battery_name} · ${o.delivery_slot} · ₹${o.final_amount.toLocaleString('en-IN')}`;

    document.getElementById('monitor-tech-name').textContent = o.assigned_technician_name || 'Unassigned';
    document.getElementById('monitor-tech-phone').textContent = o.assigned_technician_phone || 'No phone available';
    const callBtn = document.getElementById('monitor-call-btn');
    if (o.assigned_technician_phone) {
      callBtn.href = `tel:${o.assigned_technician_phone.replace(/\s+/g, '')}`;
      callBtn.style.display = 'inline-flex';
    } else {
      callBtn.style.display = 'none';
    }

    const steps = ['Placed', 'Assigned', 'Dispatched', 'Delivered', 'Completed'];
    const curIdx = steps.indexOf(o.status === 'Confirmed' ? 'Placed' : o.status === 'Installed' ? 'Delivered' : o.status);
    document.getElementById('monitor-stepper').innerHTML = steps.map((s, i) => {
      const cls = i < curIdx ? 'done' : i === curIdx ? 'current' : '';
      return `<span class="mp-step ${cls}">${s}</span>`;
    }).join('');

    document.getElementById('monitor-address').textContent = o.delivery_address;
    document.getElementById('monitor-customer').textContent = `${o.customer_name} (${o.customer_phone})`;
    document.getElementById('monitor-voltage').textContent = o.voltage_reading ? `${o.voltage_reading}V (${o.voltage_status})` : 'Pending';
    document.getElementById('monitor-serial').textContent = o.new_serial_number || 'Awaiting scan';

    document.getElementById('monitor-history').innerHTML = history.length
      ? history.slice().reverse().map(h => `
          <div class="mh-item">
            <div class="mh-status">${h.to_status} · <span style="font-weight:400;color:#6b7280;">${h.changed_by || ''}</span></div>
            <div class="mh-notes">${h.notes || ''}</div>
          </div>
        `).join('')
      : '<div style="font-size:12px;color:#9ca3af;">No activity recorded yet.</div>';
  } catch {}
}

// ─── Admin Inventory Table ────────────────────────────────────────────────────
function renderAdminInventoryTable() {
  const tbody = document.getElementById('admin-inventory-tbody');
  if (!tbody) return;
  tbody.innerHTML = state.batteries.map(b => {
    const isLow = b.stock_available <= 5;
    return `
    <tr>
      <td><strong>${b.brand}</strong> ${b.model_name}</td>
      <td><span style="font-size:11px;font-weight:600;text-transform:uppercase;color:#6b7280;">${b.application_type}</span></td>
      <td style="font-family:monospace;">${b.capacity_ah} Ah / ${b.voltage}V</td>
      <td style="font-family:monospace;font-size:12px;">${b.casing_code}</td>
      <td style="font-weight:700;">₹${b.price.toLocaleString('en-IN')}</td>
      <td>
        <span class="${isLow ? 'stock-low' : 'stock-ok'}">${b.stock_available} units</span>
      </td>
      <td>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn-green-sm" onclick="adminRestock(${b.id})">+5</button>
          <button class="btn-outline-sm" onclick="openBatteryModal(${b.id})">Edit</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

function openBatteryModal(batteryId = null) {
  state.editingBatteryId = batteryId;
  const isEdit = batteryId !== null;
  document.getElementById('bat-modal-title').textContent = isEdit ? 'Edit Battery SKU' : 'Add Battery SKU';

  if (isEdit) {
    const b = state.batteries.find(item => item.id === batteryId);
    if (!b) return;
    document.getElementById('bat-brand').value = b.brand;
    document.getElementById('bat-model').value = b.model_name;
    document.getElementById('bat-cat').value = b.application_type;
    document.getElementById('bat-casing').value = b.casing_code;
    document.getElementById('bat-ah').value = b.capacity_ah;
    document.getElementById('bat-warranty').value = b.warranty_months;
    document.getElementById('bat-price').value = b.price;
    document.getElementById('bat-stock').value = b.stock_available;
    document.getElementById('bat-compat').value = b.compatible_models || '';
  } else {
    document.getElementById('battery-form').reset();
    document.getElementById('bat-warranty').value = 48;
    document.getElementById('bat-stock').value = 10;
  }

  ['bat-brand', 'bat-model', 'bat-cat', 'bat-casing', 'bat-ah', 'bat-compat'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = isEdit;
  });

  document.getElementById('battery-modal').style.display = 'flex';
}

async function saveBatterySku(e) {
  e.preventDefault();
  const isEdit = state.editingBatteryId !== null;
  try {
    const url = isEdit ? `/api/batteries/${state.editingBatteryId}` : '/api/batteries';
    const method = isEdit ? 'PATCH' : 'POST';
    const payload = isEdit
      ? {
          price: Number(document.getElementById('bat-price').value),
          stock_available: Number(document.getElementById('bat-stock').value),
          warranty_months: Number(document.getElementById('bat-warranty').value)
        }
      : {
          brand: document.getElementById('bat-brand').value,
          model_name: document.getElementById('bat-model').value,
          application_type: document.getElementById('bat-cat').value,
          casing_code: document.getElementById('bat-casing').value,
          capacity_ah: Number(document.getElementById('bat-ah').value),
          warranty_months: Number(document.getElementById('bat-warranty').value),
          price: Number(document.getElementById('bat-price').value),
          stock_available: Number(document.getElementById('bat-stock').value),
          compatible_models: document.getElementById('bat-compat').value
        };

    const res = await fetch(url, { method, headers: authHeaders(), body: JSON.stringify(payload) });
    const data = await res.json();
    if (data.success) {
      document.getElementById('battery-modal').style.display = 'none';
      state.editingBatteryId = null;
      showToast('Battery inventory updated.', 'success');
      await loadData();
    } else {
      showToast(data.error || 'Failed to save battery', 'error');
    }
  } catch {
    showToast('Connection error', 'error');
  }
}

async function adminRestock(batteryId) {
  try {
    const res = await fetch('/api/inventory/adjust', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ battery_id: batteryId, delta: 5 })
    });
    const data = await res.json();
    if (data.success) { showToast('Restocked +5 units.', 'success'); loadData(); }
    else showToast(data.error, 'error');
  } catch (err) { showToast('Connection error', 'error'); }
}

async function cancelOrder(orderId) {
  try {
    const res = await fetch(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: authHeaders()
    });
    const data = await res.json();
    if (data.success) {
      showToast('Order cancelled and stock restored.', 'success');
      await loadData();
    } else {
      showToast(data.error || 'Could not cancel order.', 'error');
    }
  } catch {
    showToast('Connection error.', 'error');
  }
}
function renderTechOrdersList() {
  const container = document.getElementById('tech-order-list');
  const count = document.getElementById('tech-queue-count');
  const activeOrders = state.orders.filter(o => o.status !== 'Completed' && o.status !== 'Cancelled');
  count.textContent = `${activeOrders.length} job${activeOrders.length !== 1 ? 's' : ''}`;

  if (!activeOrders.length) {
    container.innerHTML = `<div style="text-align:center;color:#9ca3af;padding:24px;font-size:13px;">No active jobs</div>`;
    return;
  }

  if (!state.selectedTechOrderId && activeOrders.length) {
    state.selectedTechOrderId = activeOrders[0].id;
  }

  container.innerHTML = activeOrders.map(o => `
    <div class="job-card${o.id === state.selectedTechOrderId ? ' active' : ''}" onclick="selectTechOrder(${o.id})">
      <div class="job-card-top">
        <span class="job-num">${o.order_number}</span>
        <span class="status-badge ${o.status.toLowerCase()}" style="font-size:10px;">${o.status}</span>
      </div>
      <div class="job-cname">${o.customer_name}</div>
      <div class="job-addr">${o.delivery_address}</div>
      <div class="job-battery">${o.battery_name} · ₹${o.final_amount.toLocaleString('en-IN')}</div>
    </div>
  `).join('');

  const active = activeOrders.find(o => o.id === state.selectedTechOrderId) || activeOrders[0];
  if (active) renderSelectedTechJob(active);
}

function selectTechOrder(orderId) {
  stopBarcodeCamera();
  state.selectedTechOrderId = orderId;
  renderTechOrdersList();
}

function renderSelectedTechJob(order) {
  document.getElementById('tech-empty-state').style.display = 'none';
  document.getElementById('tech-active-job-details').style.display = 'block';

  document.getElementById('tech-job-ordernum').textContent = order.order_number;
  document.getElementById('tech-job-customer').textContent = `${order.customer_name} · ${order.customer_phone}`;
  document.getElementById('tech-job-address').textContent = `${order.delivery_address} · ${order.delivery_slot}`;
  const gmapNav = document.getElementById('btn-tech-gmap-nav');
  if (gmapNav) gmapNav.href = buildGoogleMapsDirectionsUrl(order);
  const pill = document.getElementById('tech-job-status-pill');
  pill.textContent = order.status;
  pill.className = `status-badge ${order.status.toLowerCase()}`;

  // Step-by-step journey gating
  const btnDispatch = document.getElementById('btn-tech-dispatched');
  const btnArrived  = document.getElementById('btn-tech-delivered');
  const btnCertify  = document.getElementById('btn-certify-installation');
  const hint        = document.getElementById('tech-journey-hint');

  btnDispatch.disabled = order.status !== 'Assigned';
  btnArrived.disabled  = order.status !== 'Dispatched';
  btnCertify.disabled  = order.status !== 'Delivered';

  if (order.status === 'Assigned') {
    hint.textContent = 'Step 1: Click "Start Journey" when you leave for the customer location.';
  } else if (order.status === 'Dispatched') {
    hint.textContent = 'Step 2: On the way — click "Mark Arrived" once you reach the location.';
  } else if (order.status === 'Delivered') {
    hint.textContent = 'Step 3: Perform multimeter check, scan serial number, and certify installation.';
  } else {
    hint.textContent = `Current status: ${order.status}`;
  }

  // Only populate input fields when switching to a different order so polling never wipes user input
  if (state.lastRenderedTechOrderId !== order.id) {
    state.lastRenderedTechOrderId = order.id;
    document.getElementById('tech-voltage-input').value = order.voltage_reading || '';
    document.getElementById('tech-serial-input').value = order.new_serial_number || '';
    if (order.old_battery_weight) document.getElementById('tech-scrap-weight').value = order.old_battery_weight;
    if (order.old_battery_condition) document.getElementById('tech-scrap-condition').value = order.old_battery_condition;
    updateTechDial();
    updateTechScrapRebate();
  }
}

function updateTechDial() {
  const val = parseFloat(document.getElementById('tech-voltage-input').value);
  const readingEl = document.getElementById('tech-dial-reading');
  const statusEl = document.getElementById('tech-dial-status');

  if (isNaN(val)) {
    readingEl.textContent = '—';
    readingEl.style.color = '#9ca3af';
    statusEl.textContent = 'Enter reading below';
    statusEl.style.color = '#9ca3af';
    return;
  }

  readingEl.textContent = val.toFixed(2);
  if (val >= 12.55 && val <= 12.85) {
    readingEl.style.color = '#16a34a';
    statusEl.textContent = '100% Optimal Charge';
    statusEl.style.color = '#16a34a';
  } else if (val >= 12.20 && val < 12.55) {
    readingEl.style.color = '#d97706';
    statusEl.textContent = 'Low Charge Warning';
    statusEl.style.color = '#d97706';
  } else if (val > 12.85) {
    readingEl.style.color = '#dc2626';
    statusEl.textContent = 'Overcharge Alert';
    statusEl.style.color = '#dc2626';
  } else {
    readingEl.style.color = '#dc2626';
    statusEl.textContent = 'Defective Cell Detected';
    statusEl.style.color = '#dc2626';
  }
}

function updateTechScrapRebate() {
  const weight = parseFloat(document.getElementById('tech-scrap-weight').value) || 0;
  const cond = document.getElementById('tech-scrap-condition').value;
  const mult = cond === 'A' ? 1.0 : cond === 'B' ? 0.85 : 0.65;
  const rebate = Math.round(weight * 85 * mult);
  document.getElementById('tech-confirmed-rebate').textContent = `₹${rebate.toLocaleString('en-IN')}`;
}

async function advanceTechOrder(newStatus) {
  if (!state.selectedTechOrderId) return;
  const order = state.orders.find(o => o.id === state.selectedTechOrderId);
  const mapsUrl = (newStatus === 'Dispatched' && order) ? buildGoogleMapsDirectionsUrl(order) : null;

  // Open Google Maps immediately on user gesture so mobile/desktop browsers don't block the popup
  if (mapsUrl) {
    window.open(mapsUrl, '_blank', 'noopener');
  }

  try {
    const res = await fetch(`/api/orders/${state.selectedTechOrderId}/status`, {
      method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (data.success) loadOrders();
    else showToast(data.error, 'error');
  } catch (err) { showToast('Connection error', 'error'); }
}

async function certifyInstallation() {
  if (!state.selectedTechOrderId) return;
  const voltage = document.getElementById('tech-voltage-input').value;
  const serial = document.getElementById('tech-serial-input').value;
  const weight = document.getElementById('tech-scrap-weight').value;
  const condition = document.getElementById('tech-scrap-condition').value;

  if (!voltage || isNaN(parseFloat(voltage))) { showToast('Please enter a valid voltage reading.', 'error'); return; }
  if (!serial || serial.trim().length < 5) { showToast('Please enter the battery serial number (min 5 characters).', 'error'); return; }

  try {
    const res = await fetch(`/api/orders/${state.selectedTechOrderId}/verify-installation`, {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({
        voltage_reading: parseFloat(voltage),
        serial_number: serial.trim(),
        verified_weight: parseFloat(weight) || null,
        verified_condition: condition,
        technician_notes: 'On-site verification completed.'
      })
    });
    const data = await res.json();
    if (data.success) {
      stopBarcodeCamera();
      showToast('Installation certified! You are now available for the next order.', 'success');
      state.selectedTechOrderId = null;
      state.lastRenderedTechOrderId = null;
      document.getElementById('tech-active-job-details').style.display = 'none';
      document.getElementById('tech-empty-state').style.display = 'flex';
      loadData();
    } else {
      showToast(data.error || 'Certification failed', 'error');
    }
  } catch (err) { showToast('Connection error', 'error'); }
}

// ─── Barcode / QR Scanner (Camera + Photo Fallback) ───────────────────────────
function applyScannedSerial(decodedText) {
  const clean = (decodedText || '').trim().toUpperCase();
  if (!clean) return;
  document.getElementById('tech-serial-input').value = clean;
  const statusEl = document.getElementById('tech-scan-status');
  if (statusEl) {
    statusEl.textContent = `Scanned serial: ${clean}`;
    statusEl.style.color = 'var(--green)';
  }
}

async function startBarcodeCamera() {
  const statusEl = document.getElementById('tech-scan-status');
  if (typeof Html5Qrcode === 'undefined') {
    if (statusEl) statusEl.textContent = 'Scanner library still loading — please type serial manually or retry.';
    return;
  }

  const isLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!window.isSecureContext && !isLocalhost) {
    if (statusEl) {
      statusEl.textContent = 'Live camera requires HTTPS on phone — use "Scan from Photo" or type serial manually.';
      statusEl.style.color = 'var(--orange)';
    }
    return;
  }

  const wrap = document.getElementById('tech-scanner-wrap');
  const stopBtn = document.getElementById('btn-stop-camera');
  wrap.style.display = 'block';
  stopBtn.style.display = 'inline-flex';
  if (statusEl) {
    statusEl.textContent = 'Point camera at battery barcode or QR code…';
    statusEl.style.color = 'var(--text-muted)';
  }

  try {
    if (!state.html5QrScanner) {
      state.html5QrScanner = new Html5Qrcode('tech-scanner-reader');
    }
    await state.html5QrScanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 120 } },
      decodedText => {
        applyScannedSerial(decodedText);
        stopBarcodeCamera();
      },
      () => {}
    );
  } catch (err) {
    stopBarcodeCamera();
    if (statusEl) {
      statusEl.textContent = 'Camera unavailable or permission denied — use "Scan from Photo" or type manually.';
      statusEl.style.color = 'var(--orange)';
    }
  }
}

async function stopBarcodeCamera() {
  const wrap = document.getElementById('tech-scanner-wrap');
  const stopBtn = document.getElementById('btn-stop-camera');
  if (wrap) wrap.style.display = 'none';
  if (stopBtn) stopBtn.style.display = 'none';
  if (state.html5QrScanner) {
    try {
      if (state.html5QrScanner.isScanning) {
        await state.html5QrScanner.stop();
      }
    } catch {}
  }
}

async function scanBarcodeFromPhoto(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;

  const statusEl = document.getElementById('tech-scan-status');
  if (typeof Html5Qrcode === 'undefined') {
    if (statusEl) statusEl.textContent = 'Scanner unavailable — please type serial manually.';
    return;
  }

  if (statusEl) {
    statusEl.textContent = 'Reading barcode from photo…';
    statusEl.style.color = 'var(--text-muted)';
  }

  try {
    await stopBarcodeCamera();
    const scanner = state.html5QrScanner || new Html5Qrcode('tech-scanner-reader');
    state.html5QrScanner = scanner;
    const decodedText = await scanner.scanFile(file, false);
    applyScannedSerial(decodedText);
  } catch {
    if (statusEl) {
      statusEl.textContent = 'Could not read barcode from photo — please type the serial number manually above.';
      statusEl.style.color = 'var(--orange)';
    }
  }
}

// ─── Vehicle Wizard ───────────────────────────────────────────────────────────
async function loadVehicleWizardData() {
  try {
    const res = await fetch('/api/batteries/vehicle-wizard-options', { headers: authHeaders() });
    const data = await res.json();
    if (data.success) {
      state.wizardData = data.data;
      populateVfMakes();
    }
  } catch (err) { console.error(err); }
}

function populateVfMakes() {
  const cat = document.getElementById('vf-category').value;
  const data = state.wizardData?.[cat] || [];
  const sel = document.getElementById('vf-make');
  sel.innerHTML = data.map(d => `<option value="${d.make}">${d.make}</option>`).join('');
  populateVfModels();
}

function populateVfModels() {
  const cat = document.getElementById('vf-category').value;
  const make = document.getElementById('vf-make').value;
  const data = state.wizardData?.[cat] || [];
  const entry = data.find(d => d.make === make);
  const sel = document.getElementById('vf-model');
  sel.innerHTML = entry ? entry.models.map(m => `<option>${m}</option>`).join('') : '';
  updateVfSpec();
}

function updateVfSpec() {
  const cat = document.getElementById('vf-category').value;
  const make = document.getElementById('vf-make').value;
  const model = document.getElementById('vf-model').value;
  const data = state.wizardData?.[cat] || [];
  const entry = data.find(d => d.make === make);
  if (entry) {
    document.getElementById('vf-spec-title').textContent = `${make} ${model}`;
    document.getElementById('vf-spec-casing').textContent = entry.recommended_casing;
    document.getElementById('vf-spec-ah').textContent = `${entry.typical_ah} Ah`;
  }
}

function applyVehicleFilter() {
  const make = document.getElementById('vf-make').value;
  const model = document.getElementById('vf-model').value;
  document.querySelectorAll('.cat-pill').forEach(p => p.classList.remove('active'));
  document.querySelector('.cat-pill[data-cat="ALL"]').classList.add('active');
  state.activeCategory = 'ALL';

  const grid = document.getElementById('battery-grid');
  const filtered = state.batteries.filter(b =>
    b.compatible_makes?.toLowerCase().includes(make.toLowerCase()) ||
    b.compatible_models?.toLowerCase().includes(model.toLowerCase())
  );

  if (!filtered.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;padding:40px;text-align:center;color:#9ca3af;">
      No exact match. Showing all batteries.</div>`;
    renderBatteries(); return;
  }

  grid.innerHTML = filtered.map(b => {
    const isLow = b.stock_available <= 5;
    const isOut = b.stock_available <= 0;
    return `
    <div class="battery-card${isOut ? ' bc-out-of-stock' : ''}" onclick="openOrderModal(${b.id})">
      <div class="bc-top"><span class="bc-brand">${b.brand}</span><span class="bc-cat">${b.application_type}</span></div>
      <div class="bc-name">${b.model_name}</div>
      <div class="bc-specs"><span><strong>${b.capacity_ah} Ah</strong> · ${b.voltage}V</span></div>
      <div class="bc-footer">
        <div>
          <div class="bc-price">₹${b.price.toLocaleString('en-IN')}</div>
        </div>
        <button class="btn-green-sm" onclick="event.stopPropagation(); openOrderModal(${b.id})">Book →</button>
      </div>
    </div>`;
  }).join('');
}

// ─── Inverter Calculator ──────────────────────────────────────────────────────
async function calcInverter() {
  const fans = parseInt(document.getElementById('input-fans').value) || 0;
  const leds = parseInt(document.getElementById('input-leds').value) || 0;
  const tvs = parseInt(document.getElementById('input-tvs').value) || 0;
  const fridges = parseInt(document.getElementById('input-fridges').value) || 0;
  const hours = parseInt(document.getElementById('input-hours').value) || 4;

  try {
    const res = await fetch('/api/inverter-calculator', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ fans, leds, tvs, fridges, desired_hours: hours })
    });
    const data = await res.json();
    if (data.success) {
      const d = data.data;
      state.recommendedInverterAh = d.recommendedAh || 150;
      document.getElementById('calc-total-watts').textContent = `${d.totalWatts} W`;
      document.getElementById('calc-va').textContent = `${d.recommendedVA} VA`;
      document.getElementById('calc-ah').textContent = `${d.recommendedAh} Ah`;
      document.getElementById('calc-backup').textContent = `${d.actualBackupHours} hrs`;
      document.getElementById('calc-recommendation').textContent = `Recommended: ${d.recommendedBattery}`;
    }
  } catch (err) {}
}

function applyInverterBatterySearch() {
  const targetAh = state.recommendedInverterAh || 150;
  document.querySelectorAll('.cat-pill').forEach(p => p.classList.remove('active'));
  const invPill = document.querySelector('.cat-pill[data-cat="INVERTER"]');
  if (invPill) invPill.classList.add('active');
  state.activeCategory = 'INVERTER';
  state.batterySearch = '';
  const searchInput = document.getElementById('battery-search');
  if (searchInput) searchInput.value = '';

  const grid = document.getElementById('battery-grid');
  let filtered = state.batteries.filter(
    b => b.application_type === 'INVERTER' && Number(b.capacity_ah) >= Number(targetAh)
  );
  if (!filtered.length) {
    filtered = state.batteries.filter(b => b.application_type === 'INVERTER');
  }

  if (!filtered.length) {
    renderBatteries();
  } else {
    grid.innerHTML = filtered.map(b => {
      const isOut = b.stock_available <= 0;
      const isLow = b.stock_available <= 5;
      return `
      <div class="battery-card${isOut ? ' bc-out-of-stock' : ''}" onclick="openOrderModal(${b.id})">
        <div class="bc-top">
          <span class="bc-brand">${b.brand}</span>
          <span class="bc-cat">${b.application_type}</span>
        </div>
        <div class="bc-name">${b.model_name}</div>
        <div class="bc-specs">
          <span><strong>${b.capacity_ah} Ah</strong> · ${b.voltage}V</span>
          <span><strong>${b.warranty_months}mo</strong> warranty</span>
        </div>
        <div class="bc-footer">
          <div>
            <div class="bc-price">₹${b.price.toLocaleString('en-IN')}</div>
            <div class="bc-warranty">${b.seller_name}</div>
          </div>
          <div style="text-align:right;">
            ${isOut
              ? `<span style="font-size:12px; color:#dc2626; font-weight:600;">Out of stock</span>`
              : `<span class="bc-stock ${isLow ? 'stock-low' : ''}">${b.stock_available} in stock</span><br>
                 <button class="btn-order-sm" type="button">Order</button>`}
          </div>
        </div>
      </div>`;
    }).join('');
  }

  showToast(`Showing inverter batteries (≥ ${targetAh} Ah) for your calculated load`);
  grid?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ─── Admin Technician Management ──────────────────────────────────────────────
async function loadAdminTechnicians() {
  try {
    const res = await fetch('/api/technicians', { headers: authHeaders() });
    const data = await res.json();
    if (data.success) {
      state.adminTechnicians = data.data || [];
      renderAdminTechniciansTable();
    }
  } catch (err) {}
}

function renderAdminTechniciansTable() {
  const tbody = document.getElementById('admin-technicians-tbody');
  if (!tbody) return;
  if (!state.adminTechnicians.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#9ca3af;padding:18px;">No technicians registered yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = state.adminTechnicians.map(t => {
    const techCode = `TECH-${String(t.id).padStart(3, '0')}`;
    const statusHtml = t.is_busy
      ? `<span class="status-pill status-Dispatched">Busy (${t.active_order_number})</span>`
      : `<span class="status-pill status-Completed">Available</span>`;
    return `
      <tr>
        <td><strong>${techCode}</strong></td>
        <td>${t.name}</td>
        <td>${t.email}</td>
        <td>${t.phone || '—'}</td>
        <td>${t.role_title || 'Field Technician'}</td>
        <td>${statusHtml}</td>
      </tr>
    `;
  }).join('');
}

async function createTechnicianAccount(e) {
  e.preventDefault();
  const payload = {
    name: document.getElementById('tech-create-name').value.trim(),
    email: document.getElementById('tech-create-email').value.trim(),
    phone: document.getElementById('tech-create-phone').value.trim(),
    role_title: document.getElementById('tech-create-title').value.trim() || 'Field Technician',
    password: document.getElementById('tech-create-password').value
  };

  try {
    const res = await fetch('/api/technicians', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      document.getElementById('technician-modal').style.display = 'none';
      showToast(data.message || 'Technician ID created successfully');
      loadAdminTechnicians();
    } else {
      showToast(data.error || 'Failed to create technician', 'error');
    }
  } catch (err) {
    showToast('Network error creating technician', 'error');
  }
}

// ─── Scrap Calculator ─────────────────────────────────────────────────────────
async function calcScrap() {
  const type = document.getElementById('scrap-type')?.value || 'CAR';
  const cond = document.getElementById('scrap-cond')?.value || 'A';
  const customWeight = document.getElementById('scrap-custom-weight')?.value;

  try {
    const res = await fetch('/api/buyback/estimate', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ application_type: type, condition: cond, custom_weight: customWeight || null })
    });
    const data = await res.json();
    if (data.success) {
      const el = document.getElementById('scrap-rebate-display');
      if (el) el.textContent = `₹${data.data.rebate_amount.toLocaleString('en-IN')}`;
    }
  } catch (err) {}
}
