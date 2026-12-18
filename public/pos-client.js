(() => {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const state = {
    settings: {},
    products: [],
    transactions: [],
    networkInfo: { port: 3000, lanUrls: [] },
    storageMode: 'local',
    cart: [],
    posFilter: { search: '', type: 'all', category: 'all' },
    manageFilter: { search: '', type: 'all' },
    txFilter: { date: todayLocal(), status: 'all', search: '' },
    checkoutMethod: 'Tunai',
    activeReceiptTx: null,
    signedInCustomer: null,
    ownerGoogleAccount: null,
    gsiInitializedClientId: ''
  };

  function todayLocal() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatRp(amount) {
    const num = Math.round(Number(amount) || 0);
    return 'Rp ' + num.toLocaleString('id-ID');
  }

  function formatDateTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request gagal (${res.status})`);
    }
    return data;
  }

  function computeCartTotals() {
    const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const taxEnabled = Boolean(state.settings.taxEnabled);
    const taxRate = taxEnabled ? Number(state.settings.taxRate) || 0 : 0;
    const taxAmount = Math.round((subtotal * taxRate) / 100);
    const total = subtotal + taxAmount;
    return {
      subtotal,
      taxEnabled,
      taxName: state.settings.taxName || 'PPN',
      taxRate,
      taxAmount,
      total
    };
  }

  function getPreferredBaseUrl() {
    const { hostname, origin } = window.location;
    const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
    if (isLocalHost && state.networkInfo?.lanUrls?.length > 0) {
      return state.networkInfo.lanUrls[0];
    }
    return origin;
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  // ==================== GOOGLE IDENTITY (SIGN-IN) ====================
  function initGoogleIdentityIfConfigured() {
    const clientId = (state.settings.googleClientId || '').trim();
    const isPayPage = Boolean(getPayOrderIdFromUrl());
    const cartWrap = document.getElementById('cart-google-signin-wrap');
    const settingsWrap = document.getElementById('settings-google-btn-wrap');

    if (!clientId) {
      if (cartWrap) cartWrap.classList.add('hidden');
      if (settingsWrap) {
        settingsWrap.innerHTML =
          '<span class="muted small">Isi Google OAuth Client ID di atas lalu simpan untuk mengaktifkan tombol "Masuk dengan Google".</span>';
      }
      return;
    }

    if (!window.google || !window.google.accounts || !window.google.accounts.id) {
      return;
    }

    if (state.gsiInitializedClientId !== clientId) {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredentialResponse
      });
      state.gsiInitializedClientId = clientId;
    }

    if (isPayPage) {
      const payGoogleWrap = document.getElementById('pay-google-btn-wrap');
      if (payGoogleWrap) {
        payGoogleWrap.innerHTML = '';
        window.google.accounts.id.renderButton(payGoogleWrap, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          width: 280
        });
      }
    } else {
      if (cartWrap) {
        cartWrap.classList.remove('hidden');
        cartWrap.innerHTML = '';
        window.google.accounts.id.renderButton(cartWrap, {
          theme: 'outline',
          size: 'medium',
          text: 'signin_with'
        });
      }
      if (settingsWrap) {
        settingsWrap.innerHTML = '';
        window.google.accounts.id.renderButton(settingsWrap, {
          theme: 'filled_blue',
          size: 'medium',
          text: 'signin_with'
        });
      }
    }
  }

  async function handleGoogleCredentialResponse(response) {
    try {
      const { user } = await api('/api/auth/google-verify', {
        method: 'POST',
        body: JSON.stringify({ credential: response.credential })
      });
      const isPayPage = Boolean(getPayOrderIdFromUrl());

      if (isPayPage) {
        state.signedInCustomer = user;
        const nameEl = document.getElementById('pay-cust-name');
        const emailEl = document.getElementById('pay-cust-email');
        if (nameEl) nameEl.value = user.name;
        if (emailEl) emailEl.value = user.email;
        const statusEl = document.getElementById('pay-google-status');
        if (statusEl) {
          statusEl.innerHTML = `<span class="badge badge-paid">Terhubung: ${escapeHtml(user.name)} (${escapeHtml(user.email)})</span>`;
        }
        toast(`Masuk sebagai ${user.email}`, 'success');
      } else {
        // Fill customer inputs if on POS tab, and also link owner account if on settings tab
        const activeTab = document.querySelector('.nav-tab.active')?.dataset.tab;
        if (activeTab === 'settings') {
          state.ownerGoogleAccount = user;
          await api('/api/settings', {
            method: 'PUT',
            body: JSON.stringify({ ownerGoogleAccount: user })
          });
          state.settings.ownerGoogleAccount = user;
          renderHeaderAndSettings();
          toast(`Akun Google toko ditautkan: ${user.email}`, 'success');
        } else {
          state.signedInCustomer = user;
          document.getElementById('cart-customer-name').value = user.name;
          document.getElementById('cart-customer-email').value = user.email;
          toast(`Pelanggan Google: ${user.email}`, 'success');
        }
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ==================== HEADER & SETTINGS ====================
  function renderHeaderAndSettings() {
    const s = state.settings;
    document.getElementById('header-store-name').textContent = s.storeName || 'Mocca Coffe';
    document.getElementById('header-store-sub').textContent = s.tagline || 'Sistem Kasir Pintar';
    document.title = `${s.storeName || 'Mocca Coffe'} — Sistem Kasir`;

    const pill = document.getElementById('google-owner-pill');
    const pillText = document.getElementById('google-pill-text');
    const hasSheet = Boolean((s.googleSheetWebhookUrl || '').trim());
    const ownerAcc = s.ownerGoogleAccount;

    if (ownerAcc && ownerAcc.email) {
      pill.classList.add('connected');
      pillText.textContent = ownerAcc.email;
    } else if (hasSheet) {
      pill.classList.add('connected');
      pillText.textContent = 'Google Sheet Aktif';
    } else {
      pill.classList.remove('connected');
      pillText.textContent = 'Tautkan Google';
    }

    // Fill settings form
    document.getElementById('set-store-name').value = s.storeName || 'Mocca Coffe';
    document.getElementById('set-tagline').value = s.tagline || '';
    document.getElementById('set-address').value = s.address || '';
    document.getElementById('set-phone').value = s.phone || '';
    document.getElementById('set-tax-enabled').checked = Boolean(s.taxEnabled);
    document.getElementById('set-tax-name').value = s.taxName || 'PPN';
    document.getElementById('set-tax-rate').value = s.taxRate ?? 10;
    document.getElementById('set-qris-label').value = s.qrisLabel || '';
    document.getElementById('set-bank-info').value = s.bankInfo || '';
    document.getElementById('set-google-client-id').value = s.googleClientId || '';
    document.getElementById('set-google-webhook').value = s.googleSheetWebhookUrl || '';

    const ownerStatus = document.getElementById('owner-google-status');
    if (ownerAcc && ownerAcc.email) {
      ownerStatus.innerHTML = `Akun Google terhubung: <strong>${escapeHtml(ownerAcc.name)}</strong> (${escapeHtml(ownerAcc.email)})`;
    } else {
      ownerStatus.textContent = 'Belum ada akun Google admin ditautkan.';
    }

    // Storage mode badge
    const storageEl = document.getElementById('storage-mode-badge');
    if (storageEl) {
      if (state.storageMode === 'supabase') {
        storageEl.innerHTML =
          '<span class="badge badge-paid">Database: Supabase Cloud ✓ (Siap Online 24 Jam)</span>';
      } else {
        storageEl.innerHTML =
          '<span class="badge badge-pending">Database: Lokal (data/db.json) — Set SUPABASE_URL untuk Cloud</span>';
      }
    }

    // LAN URLs
    const lanList = document.getElementById('lan-urls-list');
    const urls = [...(state.networkInfo.lanUrls || []), window.location.origin];
    const uniqueUrls = [...new Set(urls)];
    lanList.innerHTML = uniqueUrls
      .map(
        (u) => `
      <div class="lan-item">
        <span>${escapeHtml(u)}</span>
        <button type="button" class="btn btn-outline btn-sm" data-copy-url="${escapeHtml(u)}">Salin</button>
      </div>
    `
      )
      .join('');

    lanList.querySelectorAll('[data-copy-url]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.dataset.copyUrl, 'URL disalin!'));
    });

    initGoogleIdentityIfConfigured();
  }

  // ==================== POS CATALOG & CART ====================
  function renderPosCategories() {
    const categories = ['all', ...new Set(state.products.map((p) => p.category).filter(Boolean))];
    const container = document.getElementById('category-tabs');
    container.innerHTML = categories
      .map((cat) => {
        const label = cat === 'all' ? 'Semua Kategori' : cat;
        const active = state.posFilter.category === cat ? 'active' : '';
        return `<button class="cat-chip ${active}" data-cat="${escapeHtml(cat)}">${escapeHtml(label)}</button>`;
      })
      .join('');

    container.querySelectorAll('.cat-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.posFilter.category = btn.dataset.cat;
        renderPosCategories();
        renderPosProducts();
      });
    });
  }

  function renderPosProducts() {
    const { search, type, category } = state.posFilter;
    const q = search.trim().toLowerCase();

    const filtered = state.products.filter((p) => {
      if (!p.available) return false;
      if (type !== 'all' && p.type !== type) return false;
      if (category !== 'all' && p.category !== category) return false;
      if (q && !`${p.name} ${p.category} ${p.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const grid = document.getElementById('pos-product-grid');
    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="card" style="grid-column: 1/-1; padding: 28px; text-align: center;">
          <p class="muted">Tidak ada item atau jasa yang cocok dengan filter.</p>
        </div>`;
      return;
    }

    grid.innerHTML = filtered
      .map(
        (p) => `
      <button type="button" class="product-card" data-add-id="${escapeHtml(p.id)}">
        <div class="product-card-top">
          <div class="product-emoji">${escapeHtml(p.emoji || '☕')}</div>
          <span class="badge ${p.type === 'jasa' ? 'badge-jasa' : 'badge-item'}">
            ${p.type === 'jasa' ? 'Jasa' : 'Item'}
          </span>
        </div>
        <div>
          <div class="product-name">${escapeHtml(p.name)}</div>
          <div class="product-cat">${escapeHtml(p.category)}</div>
        </div>
        <div class="product-price-row">
          <span class="product-price">${formatRp(p.price)}</span>
          <span class="add-dot">+</span>
        </div>
      </button>
    `
      )
      .join('');

    grid.querySelectorAll('[data-add-id]').forEach((card) => {
      card.addEventListener('click', () => addToCart(card.dataset.addId));
    });
  }

  function addToCart(productId) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    const existing = state.cart.find((c) => c.productId === productId);
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        productId: prod.id,
        name: prod.name,
        type: prod.type,
        category: prod.category,
        emoji: prod.emoji,
        price: prod.price,
        qty: 1,
        note: ''
      });
    }
    renderCart();
  }

  function renderCart() {
    const listEl = document.getElementById('cart-items-list');
    const totalQty = state.cart.reduce((sum, i) => sum + i.qty, 0);
    document.getElementById('cart-item-count').textContent = `${totalQty} item dipilih`;

    if (state.cart.length === 0) {
      listEl.innerHTML = `
        <div class="empty-cart">
          <div class="empty-emoji">☕</div>
          <p>Belum ada item atau jasa dipilih.</p>
          <small>Klik menu di sebelah kiri untuk menambahkan ke transaksi.</small>
        </div>`;
    } else {
      listEl.innerHTML = state.cart
        .map(
          (item, idx) => `
        <div class="cart-item">
          <div class="cart-item-top">
            <div>
              <div class="cart-item-title">${escapeHtml(item.emoji)} ${escapeHtml(item.name)}</div>
              <span class="muted small">${formatRp(item.price)} &bull; ${item.type === 'jasa' ? 'Jasa' : 'Item'}</span>
            </div>
            <strong>${formatRp(item.price * item.qty)}</strong>
          </div>
          <div class="cart-item-controls">
            <div class="qty-stepper">
              <button type="button" data-qty-delta="-1" data-idx="${idx}">-</button>
              <span>${item.qty}</span>
              <button type="button" data-qty-delta="1" data-idx="${idx}">+</button>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-remove-idx="${idx}">Hapus</button>
          </div>
          <input
            type="text"
            class="cart-note-input"
            data-note-idx="${idx}"
            value="${escapeHtml(item.note)}"
            placeholder="Catatan (mis. Less ice / detail jasa)..."
          />
        </div>
      `
        )
        .join('');

      listEl.querySelectorAll('[data-qty-delta]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.idx);
          const delta = Number(btn.dataset.qtyDelta);
          state.cart[idx].qty += delta;
          if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
          renderCart();
        });
      });

      listEl.querySelectorAll('[data-remove-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.cart.splice(Number(btn.dataset.removeIdx), 1);
          renderCart();
        });
      });

      listEl.querySelectorAll('[data-note-idx]').forEach((input) => {
        input.addEventListener('input', () => {
          state.cart[Number(input.dataset.noteIdx)].note = input.value;
        });
      });
    }

    const totals = computeCartTotals();
    document.getElementById('summary-subtotal').textContent = formatRp(totals.subtotal);
    document.getElementById('summary-tax-label').textContent = totals.taxEnabled
      ? `Pajak Otomatis (${totals.taxName} ${totals.taxRate}%)`
      : 'Pajak Otomatis (Nonaktif)';
    document.getElementById('summary-tax').textContent = formatRp(totals.taxAmount);
    document.getElementById('summary-total').textContent = formatRp(totals.total);

    const hasItems = state.cart.length > 0;
    document.getElementById('btn-open-checkout').disabled = !hasItems;
    document.getElementById('btn-share-pay-link').disabled = !hasItems;
  }

  // ==================== CHECKOUT & SHARE PAY LINK ====================
  function openCheckoutModal() {
    const totals = computeCartTotals();
    document.getElementById('checkout-total-display').textContent = formatRp(totals.total);
    document.getElementById('checkout-cash').value = totals.total;
    document.getElementById('checkout-note').value = '';
    setCheckoutMethod('Tunai');
    renderQuickCashButtons(totals.total);
    updateCashChangeDisplay();
    openModal('modal-checkout');
  }

  function setCheckoutMethod(method) {
    state.checkoutMethod = method;
    document.querySelectorAll('#checkout-methods .method-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.method === method);
    });
    document.getElementById('cash-input-section').classList.toggle('hidden', method !== 'Tunai');
  }

  function renderQuickCashButtons(total) {
    const suggestions = [...new Set([total, Math.ceil(total / 10000) * 10000, 50000, 100000])]
      .filter((v) => v >= total)
      .sort((a, b) => a - b)
      .slice(0, 4);

    const wrap = document.getElementById('quick-cash-btns');
    wrap.innerHTML = suggestions
      .map(
        (amt) =>
          `<button type="button" class="btn btn-outline btn-sm" data-cash="${amt}">${formatRp(amt)}</button>`
      )
      .join('');
    wrap.querySelectorAll('[data-cash]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('checkout-cash').value = btn.dataset.cash;
        updateCashChangeDisplay();
      });
    });
  }

  function updateCashChangeDisplay() {
    const totals = computeCartTotals();
    const cash = Number(document.getElementById('checkout-cash').value) || 0;
    const change = cash - totals.total;
    const el = document.getElementById('checkout-change-display');
    el.textContent = change >= 0 ? formatRp(change) : `Kurang ${formatRp(Math.abs(change))}`;
  }

  function buildCustomerPayload() {
    const name = document.getElementById('cart-customer-name').value.trim();
    const email = document.getElementById('cart-customer-email').value.trim();
    return {
      name: name || (state.signedInCustomer?.name || 'Pelanggan Umum'),
      email: email || (state.signedInCustomer?.email || ''),
      picture: state.signedInCustomer?.picture || '',
      googleSub: state.signedInCustomer?.sub || ''
    };
  }

  async function confirmCheckout() {
    const totals = computeCartTotals();
    const cash = Number(document.getElementById('checkout-cash').value) || 0;
    if (state.checkoutMethod === 'Tunai' && cash < totals.total) {
      toast('Uang tunai yang diterima kurang dari total tagihan', 'error');
      return;
    }

    const btn = document.getElementById('btn-confirm-checkout');
    btn.disabled = true;
    try {
      const { transaction } = await api('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          status: 'paid',
          items: state.cart,
          paymentMethod: state.checkoutMethod,
          cashReceived: state.checkoutMethod === 'Tunai' ? cash : totals.total,
          customer: buildCustomerPayload(),
          note: document.getElementById('checkout-note').value.trim(),
          paidVia: 'Kasir Utama'
        })
      });

      state.transactions.unshift(transaction);
      state.cart = [];
      state.signedInCustomer = null;
      document.getElementById('cart-customer-name').value = '';
      document.getElementById('cart-customer-email').value = '';
      renderCart();
      renderTransactions();
      closeModal('modal-checkout');
      openReceiptModal(transaction);

      if (transaction.googleSync?.status === 'synced') {
        toast('Pembayaran lunas & tersimpan ke Google Sheets!', 'success');
      } else {
        toast('Pembayaran berhasil dicatat!', 'success');
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function createShareablePayOrder() {
    const btn = document.getElementById('btn-share-pay-link');
    btn.disabled = true;
    try {
      const { transaction } = await api('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          status: 'pending',
          items: state.cart,
          customer: buildCustomerPayload(),
          paidVia: 'Link Berbagi'
        })
      });

      state.transactions.unshift(transaction);
      state.cart = [];
      renderCart();
      renderTransactions();
      showShareModalForUrl(
        `${getPreferredBaseUrl()}/?pay=${encodeURIComponent(transaction.id)}`,
        `Tagihan ${transaction.receiptNo} (${formatRp(transaction.total)})`,
        'Scan QR atau kirim link ini ke perangkat lain. Pembeli tinggal pilih metode bayar dan klik Bayar Sekarang!'
      );
      toast(`Tagihan ${transaction.receiptNo} siap dibayar di perangkat lain`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      btn.disabled = state.cart.length === 0;
    }
  }

  function showShareModalForUrl(url, title, desc) {
    document.getElementById('modal-share-title').textContent = title;
    document.getElementById('modal-share-desc').textContent = desc;
    document.getElementById('share-url-input').value = url;

    const qrBox = document.getElementById('share-qr-box');
    try {
      qrBox.innerHTML = window.MoccaQR.renderSvg(url, 210);
    } catch (err) {
      qrBox.innerHTML = `<p class="muted small">QR gagal dibuat: ${escapeHtml(err.message)}</p>`;
    }

    const altWrap = document.getElementById('share-url-alt');
    const altUrls = [...new Set([window.location.origin, ...(state.networkInfo.lanUrls || [])])];
    const urlObj = new URL(url);
    altWrap.innerHTML = altUrls
      .map((base) => {
        const full = `${base}${urlObj.pathname}${urlObj.search}`;
        return `<div class="muted">Alternatif: <a href="${escapeHtml(full)}" target="_blank">${escapeHtml(full)}</a></div>`;
      })
      .join('');

    document.getElementById('btn-open-share-preview').onclick = () => {
      window.open(url, '_blank');
    };

    openModal('modal-share');
  }

  // ==================== MANAGE PRODUCTS & SERVICES ====================
  function renderManageProducts() {
    const { search, type } = state.manageFilter;
    const q = search.trim().toLowerCase();

    const filtered = state.products.filter((p) => {
      if (type !== 'all' && p.type !== type) return false;
      if (q && !`${p.name} ${p.category} ${p.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const tbody = document.getElementById('manage-products-tbody');
    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center muted">Belum ada produk/jasa ditemukan.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map(
        (p) => `
      <tr>
        <td>
          <strong>${escapeHtml(p.emoji)} ${escapeHtml(p.name)}</strong>
          <div class="muted small">${escapeHtml(p.description || '-')}</div>
        </td>
        <td>
          <span class="badge ${p.type === 'jasa' ? 'badge-jasa' : 'badge-item'}">
            ${p.type === 'jasa' ? 'Jasa' : 'Item'}
          </span>
        </td>
        <td>${escapeHtml(p.category)}</td>
        <td><strong>${formatRp(p.price)}</strong></td>
        <td>
          <button type="button" class="badge ${p.available ? 'badge-paid' : 'badge-off'}" style="border:0;cursor:pointer;" data-toggle-avail="${escapeHtml(p.id)}">
            ${p.available ? 'Tersedia' : 'Nonaktif'}
          </button>
        </td>
        <td class="text-right">
          <button type="button" class="btn btn-outline btn-sm" data-edit-prod="${escapeHtml(p.id)}">✏️ Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-prod="${escapeHtml(p.id)}">🗑️</button>
        </td>
      </tr>
    `
      )
      .join('');

    tbody.querySelectorAll('[data-edit-prod]').forEach((btn) => {
      btn.addEventListener('click', () => openProductModal(btn.dataset.editProd));
    });
    tbody.querySelectorAll('[data-del-prod]').forEach((btn) => {
      btn.addEventListener('click', () => deleteProduct(btn.dataset.delProd));
    });
    tbody.querySelectorAll('[data-toggle-avail]').forEach((btn) => {
      btn.addEventListener('click', () => toggleProductAvailability(btn.dataset.toggleAvail));
    });
  }

  function openProductModal(productId = null) {
    const prod = productId ? state.products.find((p) => p.id === productId) : null;
    document.getElementById('modal-product-title').textContent = prod
      ? 'Edit / Ganti Produk atau Jasa'
      : 'Tambah Produk / Jasa Baru';
    document.getElementById('prod-id').value = prod ? prod.id : '';
    document.getElementById('prod-type').value = prod ? prod.type : 'item';
    document.getElementById('prod-emoji').value = prod ? prod.emoji : '☕';
    document.getElementById('prod-name').value = prod ? prod.name : '';
    document.getElementById('prod-category').value = prod ? prod.category : 'Minuman';
    document.getElementById('prod-price').value = prod ? prod.price : '';
    document.getElementById('prod-desc').value = prod ? prod.description || '' : '';
    document.getElementById('prod-available').checked = prod ? Boolean(prod.available) : true;
    openModal('modal-product');
  }

  async function saveProductForm(e) {
    e.preventDefault();
    const id = document.getElementById('prod-id').value.trim();
    const payload = {
      type: document.getElementById('prod-type').value,
      emoji: document.getElementById('prod-emoji').value.trim() || '☕',
      name: document.getElementById('prod-name').value.trim(),
      category: document.getElementById('prod-category').value.trim(),
      price: Number(document.getElementById('prod-price').value),
      description: document.getElementById('prod-desc').value.trim(),
      available: document.getElementById('prod-available').checked
    };

    try {
      if (id) {
        const { product } = await api(`/api/products/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        const idx = state.products.findIndex((p) => p.id === id);
        if (idx !== -1) state.products[idx] = product;
        toast('Produk/jasa berhasil diperbarui', 'success');
      } else {
        const { product } = await api('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        state.products.unshift(product);
        toast('Produk/jasa baru ditambahkan', 'success');
      }
      closeModal('modal-product');
      renderPosCategories();
      renderPosProducts();
      renderManageProducts();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function toggleProductAvailability(id) {
    const prod = state.products.find((p) => p.id === id);
    if (!prod) return;
    try {
      const { product } = await api(`/api/products/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ available: !prod.available })
      });
      const idx = state.products.findIndex((p) => p.id === id);
      if (idx !== -1) state.products[idx] = product;
      renderPosProducts();
      renderManageProducts();
      toast(`${product.name}: ${product.available ? 'Tersedia' : 'Nonaktif'}`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function deleteProduct(id) {
    const prod = state.products.find((p) => p.id === id);
    if (!prod || !confirm(`Hapus "${prod.name}" dari daftar menu?`)) return;
    try {
      await api(`/api/products/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.products = state.products.filter((p) => p.id !== id);
      renderPosCategories();
      renderPosProducts();
      renderManageProducts();
      toast('Produk dihapus', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ==================== DAILY TRANSACTIONS & KPI ====================
  function txLocalDate(tx) {
    const d = new Date(tx.paidAt || tx.createdAt);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getFilteredTransactions() {
    const { date, status, search } = state.txFilter;
    const q = search.trim().toLowerCase();
    return state.transactions.filter((tx) => {
      if (date && txLocalDate(tx) !== date) return false;
      if (status !== 'all' && tx.status !== status) return false;
      if (q) {
        const hay = `${tx.receiptNo} ${tx.customer?.name || ''} ${tx.customer?.email || ''} ${tx.paymentMethod}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderTransactions() {
    const dateFiltered = state.transactions.filter(
      (tx) => !state.txFilter.date || txLocalDate(tx) === state.txFilter.date
    );
    const paidTxs = dateFiltered.filter((tx) => tx.status === 'paid');
    const pendingTxs = dateFiltered.filter((tx) => tx.status === 'pending');

    const totalRevenue = paidTxs.reduce((s, t) => s + (t.total || 0), 0);
    const totalTax = paidTxs.reduce((s, t) => s + (t.taxAmount || 0), 0);
    const avg = paidTxs.length ? Math.round(totalRevenue / paidTxs.length) : 0;

    document.getElementById('kpi-revenue').textContent = formatRp(totalRevenue);
    document.getElementById('kpi-period-label').textContent = state.txFilter.date
      ? `Tanggal ${state.txFilter.date}`
      : 'Semua tanggal';
    document.getElementById('kpi-count').textContent = String(paidTxs.length);
    document.getElementById('kpi-pending-count').textContent = `${pendingTxs.length} menunggu bayar`;
    document.getElementById('kpi-tax').textContent = formatRp(totalTax);
    document.getElementById('kpi-avg').textContent = formatRp(avg);

    const list = getFilteredTransactions();
    const tbody = document.getElementById('tx-tbody');

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center muted">Belum ada transaksi untuk filter ini.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map((tx) => {
        const itemsText = (tx.items || []).map((i) => `${i.qty}x ${i.name}`).join(', ');
        const syncBadge =
          tx.googleSync?.status === 'synced'
            ? '<span class="badge badge-paid">Google Sheet ✓</span>'
            : tx.googleSync?.status === 'failed'
            ? `<button type="button" class="badge badge-off" style="border:0;cursor:pointer;" data-sync-tx="${escapeHtml(tx.id)}">Sync Gagal ↻</button>`
            : '<span class="muted small">Lokal</span>';

        const buyerEmail = tx.customer?.email
          ? `<div class="muted small">${escapeHtml(tx.customer.email)}</div>`
          : '<div class="muted small">-</div>';

        return `
        <tr>
          <td>
            <strong>${escapeHtml(tx.receiptNo)}</strong>
            <div class="muted small">${formatDateTime(tx.paidAt || tx.createdAt)}</div>
          </td>
          <td>
            <strong>${escapeHtml(tx.customer?.name || 'Pelanggan Umum')}</strong>
            ${buyerEmail}
          </td>
          <td>
            <div>${escapeHtml(itemsText)}</div>
            <div class="muted small">${escapeHtml(tx.paymentMethod)} &bull; ${escapeHtml(tx.paidVia || '')}</div>
          </td>
          <td>${formatRp(tx.taxAmount)}</td>
          <td><strong>${formatRp(tx.total)}</strong></td>
          <td>
            <div>
              <span class="badge ${tx.status === 'paid' ? 'badge-paid' : 'badge-pending'}">
                ${tx.status === 'paid' ? 'Lunas' : 'Menunggu Bayar'}
              </span>
            </div>
            <div style="margin-top:4px;">${syncBadge}</div>
          </td>
          <td class="text-right">
            ${
              tx.status === 'pending'
                ? `<button type="button" class="btn btn-primary btn-sm" data-share-tx="${escapeHtml(tx.id)}">📲 Link Bayar</button>`
                : ''
            }
            <button type="button" class="btn btn-outline btn-sm" data-receipt-tx="${escapeHtml(tx.id)}">🧾 Struk</button>
          </td>
        </tr>
      `;
      })
      .join('');

    tbody.querySelectorAll('[data-receipt-tx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tx = state.transactions.find((t) => t.id === btn.dataset.receiptTx);
        if (tx) openReceiptModal(tx);
      });
    });

    tbody.querySelectorAll('[data-share-tx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tx = state.transactions.find((t) => t.id === btn.dataset.shareTx);
        if (tx) {
          showShareModalForUrl(
            `${getPreferredBaseUrl()}/?pay=${encodeURIComponent(tx.id)}`,
            `Tagihan ${tx.receiptNo} (${formatRp(tx.total)})`,
            'Bagikan QR atau link ini ke perangkat pembeli agar tinggal bayar.'
          );
        }
      });
    });

    tbody.querySelectorAll('[data-sync-tx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const { transaction } = await api(
            `/api/transactions/${encodeURIComponent(btn.dataset.syncTx)}/sync-google`,
            { method: 'POST' }
          );
          const idx = state.transactions.findIndex((t) => t.id === transaction.id);
          if (idx !== -1) state.transactions[idx] = transaction;
          renderTransactions();
          toast('Sinkronisasi Google Sheets diperbarui', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function exportDailyCsv() {
    const list = getFilteredTransactions();
    if (list.length === 0) {
      toast('Tidak ada transaksi untuk diekspor', 'error');
      return;
    }
    const headers = [
      'No Struk',
      'Waktu',
      'Status',
      'Nama Pembeli',
      'Email Google',
      'Item dan Jasa',
      'Subtotal',
      'Pajak',
      'Total',
      'Metode Bayar',
      'Perangkat'
    ];
    const rows = list.map((tx) => [
      tx.receiptNo,
      tx.paidAt || tx.createdAt,
      tx.status === 'paid' ? 'Lunas' : 'Menunggu Bayar',
      tx.customer?.name || 'Pelanggan Umum',
      tx.customer?.email || '',
      (tx.items || []).map((i) => `${i.qty}x ${i.name}`).join('; '),
      tx.subtotal,
      tx.taxAmount,
      tx.total,
      tx.paymentMethod,
      tx.paidVia || ''
    ]);
    const csv =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mocca-coffe-transaksi-${state.txFilter.date || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ==================== RECEIPT (STRUK PEMBELIAN) ====================
  function buildReceiptHtml(tx, settings) {
    const storeName = settings.storeName || tx.storeName || 'Mocca Coffe';
    const itemsHtml = (tx.items || [])
      .map(
        (item) => `
      <div>
        <div class="receipt-row">
          <span>${escapeHtml(item.name)} (${item.type === 'jasa' ? 'Jasa' : 'Item'})</span>
          <span>${formatRp(item.lineTotal)}</span>
        </div>
        <div class="receipt-item-note">${item.qty} x ${formatRp(item.price)}${
          item.note ? ` &bull; ${escapeHtml(item.note)}` : ''
        }</div>
      </div>`
      )
      .join('');

    return `
      <div class="receipt-center">
        <p class="receipt-title">${escapeHtml(storeName)}</p>
        <div>${escapeHtml(settings.tagline || '')}</div>
        <div>${escapeHtml(settings.address || '')}</div>
        <div>Telp: ${escapeHtml(settings.phone || '')}</div>
      </div>
      <div class="receipt-dash"></div>
      <div class="receipt-row"><span>No. Struk</span><span>${escapeHtml(tx.receiptNo)}</span></div>
      <div class="receipt-row"><span>Tanggal</span><span>${formatDateTime(tx.paidAt || tx.createdAt)}</span></div>
      <div class="receipt-row"><span>Pembeli</span><span>${escapeHtml(tx.customer?.name || 'Umum')}</span></div>
      ${
        tx.customer?.email
          ? `<div class="receipt-row"><span>Google</span><span>${escapeHtml(tx.customer.email)}</span></div>`
          : ''
      }
      <div class="receipt-row"><span>Status</span><span><strong>${
        tx.status === 'paid' ? 'LUNAS' : 'BELUM BAYAR'
      }</strong></span></div>
      <div class="receipt-dash"></div>
      ${itemsHtml}
      <div class="receipt-dash"></div>
      <div class="receipt-row"><span>Subtotal</span><span>${formatRp(tx.subtotal)}</span></div>
      <div class="receipt-row"><span>${escapeHtml(tx.taxName || 'Pajak')} (${tx.taxRate || 0}%)</span><span>${formatRp(
      tx.taxAmount
    )}</span></div>
      <div class="receipt-row" style="font-size:14px;font-weight:700;"><span>TOTAL</span><span>${formatRp(
        tx.total
      )}</span></div>
      <div class="receipt-dash"></div>
      <div class="receipt-row"><span>Metode</span><span>${escapeHtml(tx.paymentMethod)}</span></div>
      ${
        tx.status === 'paid'
          ? `
        <div class="receipt-row"><span>Dibayar</span><span>${formatRp(tx.cashReceived)}</span></div>
        <div class="receipt-row"><span>Kembali</span><span>${formatRp(tx.change)}</span></div>
      `
          : ''
      }
      ${tx.note ? `<div class="receipt-dash"></div><div>Catatan: ${escapeHtml(tx.note)}</div>` : ''}
      <div class="receipt-dash"></div>
      <div class="receipt-center">
        <div>Terima kasih telah berbelanja di</div>
        <strong>${escapeHtml(storeName)}</strong>
      </div>
    `;
  }

  function buildReceiptPlainText(tx, settings) {
    const lines = [
      `*${settings.storeName || 'Mocca Coffe'}*`,
      settings.address || '',
      `Struk: ${tx.receiptNo}`,
      `Waktu: ${formatDateTime(tx.paidAt || tx.createdAt)}`,
      `Pembeli: ${tx.customer?.name || 'Pelanggan Umum'}${tx.customer?.email ? ` (${tx.customer.email})` : ''}`,
      '------------------------'
    ];
    for (const item of tx.items || []) {
      lines.push(`${item.qty}x ${item.name} = ${formatRp(item.lineTotal)}`);
    }
    lines.push('------------------------');
    lines.push(`Subtotal: ${formatRp(tx.subtotal)}`);
    lines.push(`${tx.taxName || 'Pajak'} (${tx.taxRate || 0}%): ${formatRp(tx.taxAmount)}`);
    lines.push(`*TOTAL: ${formatRp(tx.total)}*`);
    lines.push(`Metode: ${tx.paymentMethod} (${tx.status === 'paid' ? 'LUNAS' : 'MENUNGGU BAYAR'})`);
    lines.push('Terima kasih!');
    return lines.filter(Boolean).join('\n');
  }

  function openReceiptModal(tx) {
    state.activeReceiptTx = tx;
    document.getElementById('receipt-printable').innerHTML = buildReceiptHtml(tx, state.settings);
    openModal('modal-receipt');
  }

  // ==================== SHARED CUSTOMER PAYMENT VIEW (?pay=...) ====================
  function getPayOrderIdFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return params.get('pay');
  }

  async function renderCustomerPayPage(orderId) {
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('pay-view').classList.remove('hidden');

    const content = document.getElementById('pay-content');
    try {
      const { transaction: tx, settings } = await api(`/api/transactions/${encodeURIComponent(orderId)}`);
      state.settings = settings;
      document.getElementById('pay-store-name').textContent = settings.storeName || 'Mocca Coffe';
      document.getElementById('pay-store-tagline').textContent =
        settings.tagline || 'Pembayaran Pesanan';

      if (tx.status === 'paid') {
        content.innerHTML = `
          <div class="pay-status-banner paid">
            <span>✅ Pembayaran Lunas</span>
            <span>${escapeHtml(tx.receiptNo)}</span>
          </div>
          <div id="receipt-printable" class="receipt-paper">
            ${buildReceiptHtml(tx, settings)}
          </div>
          <div style="display:flex;gap:8px;margin-top:14px;">
            <button type="button" id="pay-btn-print" class="btn btn-primary" style="flex:1;">🖨️ Cetak / Simpan PDF</button>
            <button type="button" id="pay-btn-copy" class="btn btn-secondary" style="flex:1;">📋 Salin Struk</button>
          </div>
        `;
        document.getElementById('pay-btn-print').onclick = () => window.print();
        document.getElementById('pay-btn-copy').onclick = () =>
          copyText(buildReceiptPlainText(tx, settings), 'Teks struk disalin!');
        return;
      }

      const itemsHtml = (tx.items || [])
        .map(
          (i) => `
        <div class="summary-row">
          <span>${i.qty}x ${escapeHtml(i.emoji)} ${escapeHtml(i.name)} <small class="muted">(${i.type === 'jasa' ? 'Jasa' : 'Item'})</small></span>
          <strong>${formatRp(i.lineTotal)}</strong>
        </div>`
        )
        .join('');

      content.innerHTML = `
        <div class="pay-status-banner pending">
          <span>⏳ Menunggu Pembayaran</span>
          <span>${escapeHtml(tx.receiptNo)}</span>
        </div>

        <div class="pay-items-box">
          ${itemsHtml}
          <hr class="divider" />
          <div class="summary-row">
            <span>Subtotal</span>
            <span>${formatRp(tx.subtotal)}</span>
          </div>
          <div class="summary-row">
            <span>${escapeHtml(tx.taxName || 'Pajak Otomatis')} (${tx.taxRate || 0}%)</span>
            <span>${formatRp(tx.taxAmount)}</span>
          </div>
          <div class="summary-row total-row">
            <span>Total Yang Harus Dibayar</span>
            <strong>${formatRp(tx.total)}</strong>
          </div>
        </div>

        <div class="google-feature-box" style="margin-bottom:14px;">
          <h4>👤 Identitas Pembeli / Akun Google</h4>
          <p class="muted small">Tautkan akun Google atau isi email Anda agar toko tahu siapa yang membayar.</p>
          <div id="pay-google-btn-wrap" style="margin:8px 0;"></div>
          <div id="pay-google-status" style="margin-bottom:8px;"></div>
          <div class="form-group">
            <label for="pay-cust-name">Nama Pembeli</label>
            <input type="text" id="pay-cust-name" value="${escapeHtml(
              tx.customer?.name && tx.customer.name !== 'Pelanggan Umum' ? tx.customer.name : ''
            )}" placeholder="Nama Anda" required />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label for="pay-cust-email">Email Akun Google (Opsional)</label>
            <input type="email" id="pay-cust-email" value="${escapeHtml(
              tx.customer?.email || ''
            )}" placeholder="nama@gmail.com" />
          </div>
        </div>

        <div class="form-group">
          <label>Pilih Metode Pembayaran</label>
          <div class="payment-method-grid" id="pay-page-methods">
            <button type="button" class="method-btn active" data-method="QRIS">📱 QRIS</button>
            <button type="button" class="method-btn" data-method="Transfer Bank">🏦 Transfer</button>
            <button type="button" class="method-btn" data-method="Tunai">💵 Tunai</button>
          </div>
        </div>

        <div id="pay-method-info" class="card" style="padding:12px;margin-bottom:14px;background:#fcf9f5;">
          <strong>${escapeHtml(settings.qrisLabel || 'QRIS Mocca Coffe')}</strong>
          <div class="muted small">Nominal pas: ${formatRp(tx.total)}</div>
        </div>

        <button type="button" id="btn-pay-now" class="btn btn-primary btn-lg" style="width:100%;">
          ✅ Bayar Sekarang (${formatRp(tx.total)})
        </button>
      `;

      let selectedMethod = 'QRIS';
      const infoBox = document.getElementById('pay-method-info');
      document.querySelectorAll('#pay-page-methods .method-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedMethod = btn.dataset.method;
          document.querySelectorAll('#pay-page-methods .method-btn').forEach((b) =>
            b.classList.toggle('active', b === btn)
          );
          if (selectedMethod === 'QRIS') {
            infoBox.innerHTML = `<strong>${escapeHtml(settings.qrisLabel || 'QRIS Mocca Coffe')}</strong><div class="muted small">Nominal: ${formatRp(tx.total)}</div>`;
          } else if (selectedMethod === 'Transfer Bank') {
            infoBox.innerHTML = `<strong>Transfer Bank</strong><div class="muted small">${escapeHtml(settings.bankInfo || 'Hubungi kasir untuk nomor rekening')}</div>`;
          } else {
            infoBox.innerHTML = `<strong>Bayar Tunai di Kasir</strong><div class="muted small">Tunjukkan struk ini kepada kasir Mocca Coffe.</div>`;
          }
        });
      });

      initGoogleIdentityIfConfigured();

      document.getElementById('btn-pay-now').addEventListener('click', async () => {
        const custName = document.getElementById('pay-cust-name').value.trim();
        const custEmail = document.getElementById('pay-cust-email').value.trim();
        if (!custName) {
          toast('Silakan masukkan nama Anda terlebih dahulu', 'error');
          return;
        }
        const payBtn = document.getElementById('btn-pay-now');
        payBtn.disabled = true;
        payBtn.textContent = 'Memproses pembayaran...';
        try {
          await api(`/api/transactions/${encodeURIComponent(tx.id)}/pay`, {
            method: 'POST',
            body: JSON.stringify({
              paymentMethod: selectedMethod,
              paidVia: 'Perangkat Pembeli (Link Bayar)',
              customer: {
                name: custName,
                email: custEmail,
                picture: state.signedInCustomer?.picture || '',
                googleSub: state.signedInCustomer?.sub || ''
              }
            })
          });
          toast('Pembayaran berhasil! Menampilkan struk...', 'success');
          await renderCustomerPayPage(tx.id);
        } catch (err) {
          toast(err.message, 'error');
          payBtn.disabled = false;
          payBtn.textContent = `✅ Bayar Sekarang (${formatRp(tx.total)})`;
        }
      });
    } catch (err) {
      content.innerHTML = `<div class="text-center"><p class="muted">${escapeHtml(err.message)}</p></div>`;
    }
  }

  // ==================== UTILITIES & EVENT BINDING ====================
  async function copyText(text, successMsg = 'Disalin!') {
    try {
      await navigator.clipboard.writeText(text);
      toast(successMsg, 'success');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast(successMsg, 'success');
    }
  }

  function switchTab(tabName) {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
    if (tabName === 'transactions') {
      refreshTransactionsFromServer();
    }
  }

  async function refreshTransactionsFromServer() {
    try {
      const { transactions } = await api('/api/transactions');
      state.transactions = transactions;
      renderTransactions();
    } catch {
      // silent background refresh
    }
  }

  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('google-owner-pill').addEventListener('click', () => switchTab('settings'));

    document.getElementById('btn-share-device').addEventListener('click', () => {
      const url = getPreferredBaseUrl();
      showShareModalForUrl(
        url,
        'Buka Kasir di Perangkat Lain',
        'Scan QR code ini dengan HP atau tablet yang terhubung ke Wi-Fi yang sama.'
      );
    });

    // Modal close buttons
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // POS filters
    document.getElementById('pos-search').addEventListener('input', (e) => {
      state.posFilter.search = e.target.value;
      renderPosProducts();
    });
    document.querySelectorAll('#tab-pos .type-pills .pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.posFilter.type = btn.dataset.type;
        document.querySelectorAll('#tab-pos .type-pills .pill').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderPosProducts();
      });
    });

    document.getElementById('btn-clear-cart').addEventListener('click', () => {
      state.cart = [];
      renderCart();
    });

    document.getElementById('btn-open-checkout').addEventListener('click', openCheckoutModal);
    document.getElementById('btn-share-pay-link').addEventListener('click', createShareablePayOrder);

    document.querySelectorAll('#checkout-methods .method-btn').forEach((btn) => {
      btn.addEventListener('click', () => setCheckoutMethod(btn.dataset.method));
    });
    document.getElementById('checkout-cash').addEventListener('input', updateCashChangeDisplay);
    document.getElementById('btn-confirm-checkout').addEventListener('click', confirmCheckout);

    // Share modal copy
    document.getElementById('btn-copy-share-url').addEventListener('click', () => {
      copyText(document.getElementById('share-url-input').value, 'Link pembayaran disalin!');
    });

    // Receipt actions
    document.getElementById('btn-print-receipt').addEventListener('click', () => window.print());
    document.getElementById('btn-copy-wa-receipt').addEventListener('click', () => {
      if (state.activeReceiptTx) {
        copyText(buildReceiptPlainText(state.activeReceiptTx, state.settings), 'Teks struk disalin!');
      }
    });

    // Manage Products
    document.getElementById('btn-add-product').addEventListener('click', () => openProductModal(null));
    document.getElementById('product-form').addEventListener('submit', saveProductForm);
    document.getElementById('manage-search').addEventListener('input', (e) => {
      state.manageFilter.search = e.target.value;
      renderManageProducts();
    });
    document.getElementById('manage-type-filter').addEventListener('change', (e) => {
      state.manageFilter.type = e.target.value;
      renderManageProducts();
    });

    // Transactions Filters
    const dateInput = document.getElementById('tx-date-filter');
    dateInput.value = state.txFilter.date;
    dateInput.addEventListener('change', () => {
      state.txFilter.date = dateInput.value;
      renderTransactions();
    });
    document.getElementById('btn-tx-show-all').addEventListener('click', () => {
      state.txFilter.date = '';
      dateInput.value = '';
      renderTransactions();
    });
    document.querySelectorAll('#tx-status-pills .pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.txFilter.status = btn.dataset.status;
        document.querySelectorAll('#tx-status-pills .pill').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderTransactions();
      });
    });
    document.getElementById('tx-search').addEventListener('input', (e) => {
      state.txFilter.search = e.target.value;
      renderTransactions();
    });
    document.getElementById('btn-export-csv').addEventListener('click', exportDailyCsv);

    // Settings Form
    document.getElementById('settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const { settings } = await api('/api/settings', {
          method: 'PUT',
          body: JSON.stringify({
            storeName: document.getElementById('set-store-name').value,
            tagline: document.getElementById('set-tagline').value,
            address: document.getElementById('set-address').value,
            phone: document.getElementById('set-phone').value,
            taxEnabled: document.getElementById('set-tax-enabled').checked,
            taxName: document.getElementById('set-tax-name').value,
            taxRate: Number(document.getElementById('set-tax-rate').value),
            qrisLabel: document.getElementById('set-qris-label').value,
            bankInfo: document.getElementById('set-bank-info').value
          })
        });
        state.settings = settings;
        renderHeaderAndSettings();
        renderCart();
        toast('Pengaturan toko & pajak otomatis disimpan!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Save Google Config
    document.getElementById('btn-save-google').addEventListener('click', async () => {
      try {
        const { settings } = await api('/api/settings', {
          method: 'PUT',
          body: JSON.stringify({
            googleClientId: document.getElementById('set-google-client-id').value.trim(),
            googleSheetWebhookUrl: document.getElementById('set-google-webhook').value.trim()
          })
        });
        state.settings = settings;
        renderHeaderAndSettings();
        toast('Konfigurasi Akun Google disimpan!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('btn-test-webhook').addEventListener('click', async () => {
      const webhookUrl = document.getElementById('set-google-webhook').value.trim();
      try {
        const res = await api('/api/google/test-webhook', {
          method: 'POST',
          body: JSON.stringify({ webhookUrl })
        });
        toast(res.message || 'Berhasil terhubung ke Google Sheets!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('btn-view-apps-script').addEventListener('click', async () => {
      try {
        const { script } = await api('/api/google/apps-script');
        document.getElementById('apps-script-code').value = script;
        openModal('modal-apps-script');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('btn-copy-apps-script').addEventListener('click', () => {
      copyText(document.getElementById('apps-script-code').value, 'Kode Google Apps Script disalin!');
    });

    // Periodically sync transactions when viewing Daily Transactions tab
    setInterval(() => {
      if (document.getElementById('tab-transactions').classList.contains('active')) {
        refreshTransactionsFromServer();
      }
    }, 8000);

    // Re-init Google button once GSI script loads
    window.addEventListener('load', () => {
      setTimeout(initGoogleIdentityIfConfigured, 400);
    });
  }

  // ==================== BOOTSTRAP ====================
  async function init() {
    const payOrderId = getPayOrderIdFromUrl();
    if (payOrderId) {
      await renderCustomerPayPage(payOrderId);
      return;
    }

    bindEvents();
    try {
      const data = await api('/api/bootstrap');
      state.settings = data.settings;
      state.products = data.products;
      state.transactions = data.transactions;
      state.networkInfo = data.networkInfo || { port: 3000, lanUrls: [] };
      state.storageMode = data.storageMode || 'local';

      renderHeaderAndSettings();
      renderPosCategories();
      renderPosProducts();
      renderCart();
      renderManageProducts();
      renderTransactions();
    } catch (err) {
      toast(`Gagal memuat aplikasi: ${err.message}`, 'error');
    }
  }

  init();
})();
