/**
 * main.js — Campus Bite Canteen | Global Frontend Utilities
 * Functions: Auth, Cart, Toast, API Fetch, Price Format, Navbar, Announcement
 */

// ─────────────────────────────────────────────
// AUTH HELPERS
// ─────────────────────────────────────────────

function setAuth(token, user) {
  if (token) localStorage.setItem('canteen_token', token);
  if (user)  localStorage.setItem('canteen_user', JSON.stringify(user));
  renderNavbarAuth();
  updateCartBadge();
}

function getToken() {
  return localStorage.getItem('canteen_token');
}

function getCurrentUser() {
  try {
    const u = localStorage.getItem('canteen_user');
    return u ? JSON.parse(u) : null;
  } catch { return null; }
}

function clearAuth() {
  localStorage.removeItem('canteen_token');
  localStorage.removeItem('canteen_user');
}

function logout() {
  fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  clearAuth();
  clearCart();
  window.location.href = '/login.html';
}

// ─────────────────────────────────────────────
// API FETCH HELPER (attaches JWT token)
// ─────────────────────────────────────────────

async function apiFetch(url, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const res = await fetch(url, { ...options, headers });
    let data = {};
    try { data = await res.json(); } catch {}

    // Handle session expiry
    if (res.status === 401) {
      clearAuth();
      if (!window.location.pathname.includes('/login.html') &&
          !window.location.pathname.includes('/register.html')) {
        window.location.href = '/login.html?session_expired=1';
      }
    }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    console.error('apiFetch error:', err);
    return { ok: false, status: 0, data: { success: false, message: 'Network error' } };
  }
}

// ─────────────────────────────────────────────
// CART HELPERS (localStorage)
// ─────────────────────────────────────────────

function getCart() {
  try {
    return JSON.parse(localStorage.getItem('canteen_cart') || '[]');
  } catch { return []; }
}

function saveCart(cart) {
  localStorage.setItem('canteen_cart', JSON.stringify(cart));
  updateCartBadge();
}

function addToCart(item, qty = 1) {
  const cart = getCart();
  const idx = cart.findIndex(c => c.id === item.id);
  if (idx > -1) {
    cart[idx].quantity += qty;
  } else {
    cart.push({ ...item, quantity: qty });
  }
  saveCart(cart);
  showToast('Added to Tray', `${item.name} added!`, 'success');
}

function removeFromCart(foodId) {
  saveCart(getCart().filter(c => c.id !== foodId));
}

function updateCartItemQty(foodId, delta) {
  const cart = getCart();
  const idx = cart.findIndex(c => c.id === foodId);
  if (idx > -1) {
    cart[idx].quantity += delta;
    if (cart[idx].quantity <= 0) cart.splice(idx, 1);
  }
  saveCart(cart);
}

function clearCart() {
  localStorage.removeItem('canteen_cart');
  updateCartBadge();
}

function updateCartBadge() {
  const cart = getCart();
  const total = cart.reduce((s, i) => s + i.quantity, 0);
  document.querySelectorAll('.cart-badge-count').forEach(el => {
    if (total > 0) {
      el.textContent = total;
      el.style.display = 'inline-flex';
    } else {
      el.style.display = 'none';
    }
  });
}

// ─────────────────────────────────────────────
// PRICE FORMATTER
// ─────────────────────────────────────────────

function formatPrice(amount) {
  return '₹' + parseFloat(amount || 0).toFixed(2);
}

function parseServerDate(dtStr) {
  if (!dtStr) return new Date();
  if (dtStr instanceof Date) return dtStr;
  const s = String(dtStr).trim();
  // MySQL/TiDB connection runs in IST (+05:30); attach explicit offset if none present
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) {
    return new Date(s.replace(' ', 'T') + '+05:30');
  }
  return new Date(s);
}

// ─────────────────────────────────────────────
// TOAST NOTIFICATIONS
// ─────────────────────────────────────────────

function showToast(title, message, type = 'info', persist = false) {
  // Create container if it doesn't exist
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container position-fixed bottom-0 end-0 p-3';
    container.style.zIndex = '9999';
    document.body.appendChild(container);
  }

  const colorMap = {
    success: 'bg-success',
    danger:  'bg-danger',
    warning: 'bg-warning text-dark',
    info:    'bg-info text-dark',
    primary: 'bg-primary'
  };
  const iconMap = {
    success: 'bi-check-circle-fill',
    danger:  'bi-x-circle-fill',
    warning: 'bi-exclamation-triangle-fill',
    info:    'bi-info-circle-fill',
    primary: 'bi-bell-fill'
  };

  const toastId = 'toast-' + Date.now();
  const toastEl = document.createElement('div');
  toastEl.id = toastId;
  toastEl.className = `toast align-items-center text-white border-0 ${colorMap[type] || 'bg-dark'}`;
  toastEl.setAttribute('role', 'alert');
  toastEl.setAttribute('data-bs-autohide', persist ? 'false' : 'true');
  toastEl.setAttribute('data-bs-delay', '3500');
  toastEl.innerHTML = `
    <div class="d-flex">
      <div class="toast-body d-flex align-items-center gap-2">
        <i class="bi ${iconMap[type] || 'bi-bell'} fs-5"></i>
        <div>
          <strong class="d-block">${title}</strong>
          <span style="font-size:0.85rem">${message}</span>
        </div>
      </div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
    </div>`;

  container.appendChild(toastEl);
  const bsToast = new bootstrap.Toast(toastEl);
  bsToast.show();
  toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
}

// ─────────────────────────────────────────────
// SOUND NOTIFICATION
// ─────────────────────────────────────────────

function playNotificationSound(type = 'ready') {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === 'ready') {
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.15);
      osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.3);
    } else {
      osc.frequency.setValueAtTime(660, ctx.currentTime);
    }
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.6);
  } catch {}
}

// ─────────────────────────────────────────────
// NAVBAR AUTH LINKS RENDERER
// ─────────────────────────────────────────────

function renderNavbarAuth() {
  const user = getCurrentUser();
  document.querySelectorAll('#navbar-auth-links').forEach(container => {
    if (user) {
      container.innerHTML = `
        <div class="dropdown">
          <button class="btn btn-light btn-sm d-flex align-items-center gap-2 rounded-pill px-3 py-2 border dropdown-toggle"
                  type="button" data-bs-toggle="dropdown">
            <i class="bi bi-person-circle fs-5 text-primary"></i>
            <span class="fw-semibold text-dark d-none d-md-inline" style="max-width:120px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${user.name}</span>
          </button>
          <ul class="dropdown-menu dropdown-menu-end shadow border-0 rounded-3">
            <li><div class="dropdown-header small text-muted">
              ${user.email}<br>
              <span class="badge bg-primary mt-1">${user.role.toUpperCase()}</span>
            </div></li>
            <li><hr class="dropdown-divider"></li>
            ${user.role === 'admin' ? '<li><a class="dropdown-item" href="/admin/index.html"><i class="bi bi-shield-lock me-2 text-danger"></i>Admin Panel</a></li>' : ''}
            ${user.role === 'staff' ? '<li><a class="dropdown-item" href="/staff/index.html"><i class="bi bi-fire me-2 text-warning"></i>Staff Kitchen</a></li>' : ''}
            <li><a class="dropdown-item" href="/profile.html"><i class="bi bi-person me-2"></i>My Profile</a></li>
            <li><a class="dropdown-item" href="/my-orders.html"><i class="bi bi-clock-history me-2"></i>My Orders</a></li>
            <li><hr class="dropdown-divider"></li>
            <li><button class="dropdown-item text-danger" onclick="logout()"><i class="bi bi-box-arrow-right me-2"></i>Sign Out</button></li>
          </ul>
        </div>`;
    } else {
      container.innerHTML = `
        <div class="d-flex gap-2">
          <a href="/login.html" class="btn btn-outline-primary btn-sm rounded-pill px-3">Sign In</a>
          <a href="/register.html" class="btn btn-primary btn-sm rounded-pill px-3 d-none d-md-inline-block">Sign Up</a>
        </div>`;
    }
  });
}

// ─────────────────────────────────────────────
// ANNOUNCEMENT BANNER
// ─────────────────────────────────────────────

async function loadAnnouncementBanner() {
  try {
    const res = await fetch('/api/food/settings');
    const data = await res.json();
    if (data.success && data.settings) {
      const settings = data.settings;
      window._canteenSettings = settings;
      window.dispatchEvent(new CustomEvent('canteenSettingsLoaded', { detail: settings }));

      const bannerEl = document.getElementById('canteen-announcement-banner');
      if (!bannerEl) return;

      if (settings.isOpen === false) {
        bannerEl.style.background = 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)';
        bannerEl.innerHTML = `<div class="container py-2 small d-flex align-items-center justify-content-between flex-wrap gap-2">
          <span><i class="bi bi-door-closed-fill me-2"></i><strong>Canteen Closed:</strong> ${settings.closedReason || 'Not accepting orders right now.'}</span>
          <span class="opacity-75">Hours: ${settings.openingTime} – ${settings.closingTime}</span>
        </div>`;
        bannerEl.style.display = 'block';
        return;
      }

      const isActive = settings.announcementActive === true || settings.announcement_active === '1';
      const text = settings.announcement || settings.announcement_banner;
      if (isActive && text) {
        bannerEl.style.background = '';
        bannerEl.innerHTML = `<div class="container py-2 small d-flex align-items-center justify-content-between flex-wrap gap-2">
          <span><i class="bi bi-megaphone-fill me-1"></i> ${text}</span>
          <span class="opacity-75"><i class="bi bi-clock me-1"></i>Open: ${settings.openingTime} – ${settings.closingTime}</span>
        </div>`;
        bannerEl.style.display = 'block';
      }
    }
  } catch {}
}

// ─────────────────────────────────────────────
// REDIRECT IF LOGGED IN (for login/register pages)
// ─────────────────────────────────────────────

function redirectIfLoggedIn() {
  const user = getCurrentUser();
  if (user) {
    if (user.role === 'admin') window.location.href = '/admin/index.html';
    else if (user.role === 'staff') window.location.href = '/staff/index.html';
    else window.location.href = '/menu.html';
  }
}

// ─────────────────────────────────────────────
// INIT ON EVERY PAGE LOAD
// ─────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  renderNavbarAuth();
  updateCartBadge();
  loadAnnouncementBanner();
});
