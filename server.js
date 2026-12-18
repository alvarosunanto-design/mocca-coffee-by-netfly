const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { createStorage, getStorageMode } = require('./storage');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const APPS_SCRIPT_PATH = path.join(ROOT_DIR, 'google-apps-script', 'Code.gs');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function createDefaultDb() {
  return {
    settings: {
      storeName: 'Mocca Coffe',
      tagline: 'Artisan Coffee & Craft Services',
      address: 'Jl. Kopi Nusantara No. 24',
      phone: '0812-3456-7890',
      taxEnabled: true,
      taxName: 'PPN',
      taxRate: 10,
      qrisLabel: 'QRIS Mocca Coffe',
      bankInfo: 'BCA 1234567890 a.n. Mocca Coffe',
      googleClientId: '',
      googleSheetWebhookUrl: '',
      ownerGoogleAccount: null
    },
    products: [
      {
        id: 'prod-1',
        name: 'Mocca Signature Latte',
        price: 28000,
        type: 'item',
        category: 'Minuman',
        emoji: '☕',
        description: 'Espresso house blend dengan cokelat mocca premium & susu segar',
        available: true
      },
      {
        id: 'prod-2',
        name: 'Espresso Double Shot',
        price: 18000,
        type: 'item',
        category: 'Minuman',
        emoji: '🥃',
        description: 'Ekstraksi arabika pilihan dengan crema tebal',
        available: true
      },
      {
        id: 'prod-3',
        name: 'Caramel Macchiato',
        price: 30000,
        type: 'item',
        category: 'Minuman',
        emoji: '🧋',
        description: 'Espresso, steamed milk, dan saus karamel buatan sendiri',
        available: true
      },
      {
        id: 'prod-4',
        name: 'Iced Americano',
        price: 22000,
        type: 'item',
        category: 'Minuman',
        emoji: '🧊',
        description: 'Espresso dingin menyegarkan tanpa gula tambahan',
        available: true
      },
      {
        id: 'prod-5',
        name: 'Matcha Oat Latte',
        price: 32000,
        type: 'item',
        category: 'Minuman',
        emoji: '🍵',
        description: 'Matcha ceremonial grade dengan susu oat creamy',
        available: true
      },
      {
        id: 'prod-6',
        name: 'Butter Croissant',
        price: 24000,
        type: 'item',
        category: 'Makanan',
        emoji: '🥐',
        description: 'Pastry renyah berlapis mentega Prancis hangat',
        available: true
      },
      {
        id: 'prod-7',
        name: 'Fudgy Brownies Mocca',
        price: 26000,
        type: 'item',
        category: 'Makanan',
        emoji: '🍫',
        description: 'Brownies cokelat lembut dengan aroma kopi mocca',
        available: true
      },
      {
        id: 'prod-8',
        name: 'Biji Kopi House Blend 250g',
        price: 85000,
        type: 'item',
        category: 'Produk Retail',
        emoji: '🫘',
        description: 'Kemasan biji kopi sangrai medium roast 250 gram',
        available: true
      },
      {
        id: 'srv-1',
        name: 'Jasa Seduh Manual Brew (V60)',
        price: 15000,
        type: 'jasa',
        category: 'Jasa Barista',
        emoji: '🫖',
        description: 'Layanan seduh manual pour-over oleh barista untuk biji pilihan',
        available: true
      },
      {
        id: 'srv-2',
        name: 'Jasa Gift Box & Kartu Ucapan',
        price: 12000,
        type: 'jasa',
        category: 'Jasa Packaging',
        emoji: '🎁',
        description: 'Pengemasan hampers pita eksklusif & kartu ucapan custom',
        available: true
      },
      {
        id: 'srv-3',
        name: 'Jasa Giling Biji Kopi',
        price: 10000,
        type: 'jasa',
        category: 'Jasa Barista',
        emoji: '⚙️',
        description: 'Penggilingan biji kopi sesuai metode seduh (halus/sedang/kasar)',
        available: true
      },
      {
        id: 'srv-4',
        name: 'Jasa Antar Area Sekitar',
        price: 10000,
        type: 'jasa',
        category: 'Jasa Layanan',
        emoji: '🛵',
        description: 'Pengantaran langsung pesanan area radius 3 km dari toko',
        available: true
      }
    ],
    transactions: []
  };
}

const storage = createStorage(createDefaultDb);

function getLocalLanUrls(port) {
  const interfaces = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readRequestBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return Promise.resolve(req.body ? JSON.parse(req.body) : {});
      } catch {
        return Promise.reject(new Error('Format JSON tidak valid'));
      }
    }
    if (Buffer.isBuffer(req.body)) {
      try {
        const text = req.body.toString('utf8');
        return Promise.resolve(text ? JSON.parse(text) : {});
      } catch {
        return Promise.reject(new Error('Format JSON tidak valid'));
      }
    }
    return Promise.resolve(req.body);
  }
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Payload terlalu besar'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('Format JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
}

function localDateString(dateInput = new Date()) {
  // Server cloud berjalan di UTC, jadi tanggal dihitung dalam zona waktu toko (WIB)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.STORE_TIMEZONE || 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(dateInput));
}

function generateReceiptNo(existingTransactions) {
  const now = new Date();
  const ymd = localDateString(now).replace(/-/g, '');
  const todayCount = existingTransactions.filter(
    (t) => localDateString(t.createdAt) === localDateString(now)
  ).length;
  const seq = String(todayCount + 1).padStart(4, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MC-${ymd}-${seq}-${suffix}`;
}

function computeTotals(items, settings) {
  const sanitizedItems = (Array.isArray(items) ? items : [])
    .filter((item) => item && Number(item.qty) > 0 && Number(item.price) >= 0)
    .map((item) => {
      const qty = Math.max(1, Math.round(Number(item.qty)));
      const price = Math.max(0, Math.round(Number(item.price)));
      return {
        productId: String(item.productId || item.id || ''),
        name: String(item.name || 'Item').trim(),
        type: item.type === 'jasa' ? 'jasa' : 'item',
        category: String(item.category || 'Umum'),
        emoji: String(item.emoji || '☕'),
        price,
        qty,
        note: String(item.note || '').trim(),
        lineTotal: price * qty
      };
    });

  const subtotal = sanitizedItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const taxRate = settings.taxEnabled ? Math.max(0, Number(settings.taxRate) || 0) : 0;
  const taxAmount = Math.round((subtotal * taxRate) / 100);
  const total = subtotal + taxAmount;

  return {
    items: sanitizedItems,
    subtotal,
    taxEnabled: Boolean(settings.taxEnabled),
    taxName: settings.taxName || 'PPN',
    taxRate,
    taxAmount,
    total
  };
}

async function syncTransactionToGoogleSheet(tx, webhookUrl) {
  if (!webhookUrl || !webhookUrl.trim()) {
    return { status: 'not_configured', message: 'URL Google Sheet belum diatur' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'record_transaction', transaction: tx }),
      redirect: 'follow',
      signal: controller.signal
    });
    clearTimeout(timer);

    const text = await response.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }

    if (response.ok && (!parsed || parsed.ok !== false)) {
      return {
        status: 'synced',
        syncedAt: new Date().toISOString(),
        message: (parsed && parsed.message) || 'Tersinkron ke Google Sheets'
      };
    }

    return {
      status: 'failed',
      message: (parsed && parsed.error) || `HTTP ${response.status}`
    };
  } catch (err) {
    return {
      status: 'failed',
      message: err.name === 'AbortError' ? 'Timeout saat menghubungi Google Sheets' : err.message
    };
  }
}

function decodeJwtPayload(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Token Google tidak valid');
  }
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

function readAppsScript() {
  const candidates = [
    APPS_SCRIPT_PATH,
    path.join(process.cwd(), 'google-apps-script', 'Code.gs'),
    path.join(process.env.LAMBDA_TASK_ROOT || '', 'google-apps-script', 'Code.gs')
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
    } catch {
      // coba lokasi berikutnya
    }
  }
  return '// Kode Apps Script ada di folder google-apps-script/Code.gs pada repository GitHub Anda.';
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method;

  if (pathname === '/health' && method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      service: 'mocca-coffe-pos',
      storageMode: getStorageMode()
    });
  }

  if (pathname === '/api/bootstrap' && method === 'GET') {
    const [settings, products, transactions] = await Promise.all([
      storage.getSettings(),
      storage.listProducts(),
      storage.listTransactions()
    ]);
    return sendJson(res, 200, {
      settings,
      products,
      transactions,
      storageMode: getStorageMode(),
      networkInfo: {
        port: PORT,
        lanUrls: getLocalLanUrls(PORT)
      }
    });
  }

  if (pathname === '/api/products' && method === 'GET') {
    const products = await storage.listProducts();
    return sendJson(res, 200, { products });
  }

  if (pathname === '/api/products' && method === 'POST') {
    const body = await readRequestBody(req);
    const name = String(body.name || '').trim();
    const price = Math.round(Number(body.price));
    if (!name) return sendJson(res, 400, { error: 'Nama produk/jasa wajib diisi' });
    if (Number.isNaN(price) || price < 0) return sendJson(res, 400, { error: 'Harga harus berupa angka >= 0' });

    const product = {
      id: `p-${crypto.randomUUID().slice(0, 8)}`,
      name,
      price,
      type: body.type === 'jasa' ? 'jasa' : 'item',
      category: String(body.category || (body.type === 'jasa' ? 'Jasa Layanan' : 'Minuman')).trim(),
      emoji: String(body.emoji || (body.type === 'jasa' ? '🛠️' : '☕')).trim(),
      description: String(body.description || '').trim(),
      available: body.available !== false
    };
    const saved = await storage.createProduct(product);
    return sendJson(res, 201, { product: saved });
  }

  if (pathname.startsWith('/api/products/') && method === 'PUT') {
    const id = decodeURIComponent(pathname.replace('/api/products/', ''));
    const body = await readRequestBody(req);

    if (body.name !== undefined && !String(body.name).trim()) {
      return sendJson(res, 400, { error: 'Nama produk/jasa wajib diisi' });
    }
    if (body.price !== undefined && (Number.isNaN(Math.round(Number(body.price))) || Math.round(Number(body.price)) < 0)) {
      return sendJson(res, 400, { error: 'Harga harus valid' });
    }

    const updated = await storage.updateProduct(id, (current) => ({
      ...current,
      name: body.name !== undefined ? String(body.name).trim() : current.name,
      price: body.price !== undefined ? Math.round(Number(body.price)) : current.price,
      type: body.type !== undefined ? (body.type === 'jasa' ? 'jasa' : 'item') : current.type,
      category: body.category !== undefined ? String(body.category).trim() : current.category,
      emoji: body.emoji !== undefined ? String(body.emoji).trim() : current.emoji,
      description: body.description !== undefined ? String(body.description).trim() : current.description,
      available: body.available !== undefined ? Boolean(body.available) : current.available
    }));

    if (!updated) return sendJson(res, 404, { error: 'Produk tidak ditemukan' });
    return sendJson(res, 200, { product: updated });
  }

  if (pathname.startsWith('/api/products/') && method === 'DELETE') {
    const id = decodeURIComponent(pathname.replace('/api/products/', ''));
    const deleted = await storage.deleteProduct(id);
    if (!deleted) return sendJson(res, 404, { error: 'Produk tidak ditemukan' });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/settings' && method === 'GET') {
    const settings = await storage.getSettings();
    return sendJson(res, 200, { settings, storageMode: getStorageMode() });
  }

  if (pathname === '/api/settings' && method === 'PUT') {
    const body = await readRequestBody(req);
    const s = await storage.getSettings();
    const nextSettings = {
      ...s,
      storeName: body.storeName !== undefined ? String(body.storeName).trim() || 'Mocca Coffe' : s.storeName,
      tagline: body.tagline !== undefined ? String(body.tagline).trim() : s.tagline,
      address: body.address !== undefined ? String(body.address).trim() : s.address,
      phone: body.phone !== undefined ? String(body.phone).trim() : s.phone,
      taxEnabled: body.taxEnabled !== undefined ? Boolean(body.taxEnabled) : s.taxEnabled,
      taxName: body.taxName !== undefined ? String(body.taxName).trim() || 'PPN' : s.taxName,
      taxRate: body.taxRate !== undefined ? Math.max(0, Math.min(100, Number(body.taxRate) || 0)) : s.taxRate,
      qrisLabel: body.qrisLabel !== undefined ? String(body.qrisLabel).trim() : s.qrisLabel,
      bankInfo: body.bankInfo !== undefined ? String(body.bankInfo).trim() : s.bankInfo,
      googleClientId: body.googleClientId !== undefined ? String(body.googleClientId).trim() : s.googleClientId,
      googleSheetWebhookUrl:
        body.googleSheetWebhookUrl !== undefined
          ? String(body.googleSheetWebhookUrl).trim()
          : s.googleSheetWebhookUrl,
      ownerGoogleAccount:
        body.ownerGoogleAccount !== undefined ? body.ownerGoogleAccount : s.ownerGoogleAccount
    };

    const saved = await storage.saveSettings(nextSettings);
    return sendJson(res, 200, { settings: saved });
  }

  if (pathname === '/api/transactions' && method === 'GET') {
    const dateFilter = urlObj.searchParams.get('date');
    let list = await storage.listTransactions();
    if (dateFilter) {
      list = list.filter((tx) => localDateString(tx.paidAt || tx.createdAt) === dateFilter);
    }
    return sendJson(res, 200, { transactions: list });
  }

  if (pathname === '/api/transactions' && method === 'POST') {
    const body = await readRequestBody(req);
    const [settings, existingTransactions] = await Promise.all([
      storage.getSettings(),
      storage.listTransactions()
    ]);

    const totals = computeTotals(body.items, settings);
    if (totals.items.length === 0) {
      return sendJson(res, 400, { error: 'Pilih minimal 1 item atau jasa' });
    }

    const isPending = body.status === 'pending';
    const paymentMethod = String(body.paymentMethod || (isPending ? 'Menunggu Pembayaran' : 'Tunai'));
    const cashReceived = isPending
      ? 0
      : Math.max(totals.total, Math.round(Number(body.cashReceived) || totals.total));
    const change = isPending ? 0 : Math.max(0, cashReceived - totals.total);

    const customer =
      body.customer && typeof body.customer === 'object'
        ? {
            name: String(body.customer.name || 'Pelanggan Umum').trim(),
            email: String(body.customer.email || '').trim(),
            picture: String(body.customer.picture || '').trim(),
            googleSub: String(body.customer.googleSub || '').trim()
          }
        : { name: 'Pelanggan Umum', email: '', picture: '', googleSub: '' };

    const nowIso = new Date().toISOString();
    const tx = {
      id: `tx-${crypto.randomUUID().slice(0, 8)}`,
      receiptNo: generateReceiptNo(existingTransactions),
      storeName: settings.storeName || 'Mocca Coffe',
      createdAt: nowIso,
      paidAt: isPending ? null : nowIso,
      status: isPending ? 'pending' : 'paid',
      items: totals.items,
      subtotal: totals.subtotal,
      taxEnabled: totals.taxEnabled,
      taxName: totals.taxName,
      taxRate: totals.taxRate,
      taxAmount: totals.taxAmount,
      total: totals.total,
      paymentMethod,
      cashReceived,
      change,
      cashierName: String(body.cashierName || 'Kasir Mocca Coffe').trim(),
      paidVia: String(body.paidVia || (isPending ? 'Link Berbagi' : 'Kasir Utama')).trim(),
      customer,
      note: String(body.note || '').trim(),
      googleSync: { status: 'not_configured', message: '' }
    };

    if (!isPending && settings.googleSheetWebhookUrl) {
      tx.googleSync = await syncTransactionToGoogleSheet(tx, settings.googleSheetWebhookUrl);
    }

    const savedTx = await storage.createTransaction(tx);
    return sendJson(res, 201, { transaction: savedTx });
  }

  if (pathname.match(/^\/api\/transactions\/[^/]+$/) && method === 'GET') {
    const id = decodeURIComponent(pathname.replace('/api/transactions/', ''));
    const [tx, settings] = await Promise.all([
      storage.getTransaction(id),
      storage.getSettings()
    ]);
    if (!tx) return sendJson(res, 404, { error: 'Transaksi tidak ditemukan' });
    return sendJson(res, 200, { transaction: tx, settings });
  }

  if (pathname.match(/^\/api\/transactions\/[^/]+\/pay$/) && method === 'POST') {
    const id = decodeURIComponent(pathname.replace('/api/transactions/', '').replace('/pay', ''));
    const body = await readRequestBody(req);
    const [tx, settings] = await Promise.all([
      storage.getTransaction(id),
      storage.getSettings()
    ]);
    if (!tx) return sendJson(res, 404, { error: 'Tagihan tidak ditemukan' });

    if (tx.status === 'paid') {
      return sendJson(res, 200, { transaction: tx, alreadyPaid: true });
    }

    const paymentMethod = String(body.paymentMethod || 'QRIS').trim();
    const cashReceived =
      paymentMethod === 'Tunai'
        ? Math.max(tx.total, Math.round(Number(body.cashReceived) || tx.total))
        : tx.total;
    const change = Math.max(0, cashReceived - tx.total);

    const incomingCustomer = body.customer && typeof body.customer === 'object' ? body.customer : {};
    const mergedCustomer = {
      name: String(incomingCustomer.name || tx.customer?.name || 'Pelanggan').trim(),
      email: String(incomingCustomer.email || tx.customer?.email || '').trim(),
      picture: String(incomingCustomer.picture || tx.customer?.picture || '').trim(),
      googleSub: String(incomingCustomer.googleSub || tx.customer?.googleSub || '').trim()
    };

    let googleSync = tx.googleSync || { status: 'not_configured', message: '' };
    const candidateTx = {
      ...tx,
      status: 'paid',
      paidAt: new Date().toISOString(),
      paymentMethod,
      cashReceived,
      change,
      paidVia: String(body.paidVia || 'Perangkat Lain (Link Bayar)').trim(),
      customer: mergedCustomer
    };

    if (settings.googleSheetWebhookUrl) {
      googleSync = await syncTransactionToGoogleSheet(candidateTx, settings.googleSheetWebhookUrl);
    }

    const updatedTx = await storage.updateTransaction(tx.id, () => ({
      ...candidateTx,
      googleSync
    }));
    return sendJson(res, 200, { transaction: updatedTx });
  }

  if (pathname.match(/^\/api\/transactions\/[^/]+\/sync-google$/) && method === 'POST') {
    const id = decodeURIComponent(
      pathname.replace('/api/transactions/', '').replace('/sync-google', '')
    );
    const [tx, settings] = await Promise.all([
      storage.getTransaction(id),
      storage.getSettings()
    ]);
    if (!tx) return sendJson(res, 404, { error: 'Transaksi tidak ditemukan' });
    if (!settings.googleSheetWebhookUrl) {
      return sendJson(res, 400, { error: 'URL Webhook Google Sheets belum diisi di Pengaturan' });
    }

    const syncResult = await syncTransactionToGoogleSheet(tx, settings.googleSheetWebhookUrl);
    const updatedTx = await storage.updateTransaction(tx.id, (curr) => ({
      ...curr,
      googleSync: syncResult
    }));
    return sendJson(res, 200, { transaction: updatedTx, syncResult });
  }

  if (pathname === '/api/google/apps-script' && method === 'GET') {
    return sendJson(res, 200, { script: readAppsScript() });
  }

  if (pathname === '/api/google/test-webhook' && method === 'POST') {
    const body = await readRequestBody(req);
    const settings = await storage.getSettings();
    const webhookUrl = String(body.webhookUrl || settings.googleSheetWebhookUrl || '').trim();
    if (!webhookUrl) {
      return sendJson(res, 400, { error: 'Masukkan URL Web App Google Apps Script terlebih dahulu' });
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test' }),
        redirect: 'follow',
        signal: controller.signal
      });
      clearTimeout(timer);
      const text = await response.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      if (response.ok && parsed && parsed.ok) {
        return sendJson(res, 200, { ok: true, message: parsed.message || 'Berhasil terhubung!' });
      }
      return sendJson(res, 502, {
        ok: false,
        error: (parsed && parsed.error) || `Respon tidak sesuai (HTTP ${response.status})`
      });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/auth/google-verify' && method === 'POST') {
    const body = await readRequestBody(req);
    const credential = String(body.credential || '').trim();
    if (!credential) return sendJson(res, 400, { error: 'Credential Google kosong' });

    try {
      const settings = await storage.getSettings();
      const payload = decodeJwtPayload(credential);
      if (settings.googleClientId && payload.aud !== settings.googleClientId) {
        return sendJson(res, 401, { error: 'Client ID Google tidak cocok' });
      }
      const user = {
        sub: String(payload.sub || ''),
        name: String(payload.name || payload.email || 'Pengguna Google'),
        email: String(payload.email || ''),
        picture: String(payload.picture || '')
      };
      return sendJson(res, 200, { user });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  return sendJson(res, 404, { error: 'Endpoint tidak ditemukan' });
}

function serveStatic(req, res, urlObj) {
  let reqPath = urlObj.pathname;
  if (reqPath === '/') reqPath = '/index.html';
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(__dirname, 'public', safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(__dirname, 'public', 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(filePath);
  res.writeHead(200, { 'Content-Type': contentType });
  res.end(content);
}

async function handleRequest(req, res) {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers?.host || 'localhost'}`);
    if (urlObj.pathname === '/health' || urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
    } else {
      serveStatic(req, res, urlObj);
    }
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Terjadi kesalahan server' });
    }
  }
}

if (require.main === module) {
  const server = http.createServer(handleRequest);
  (async () => {
    try {
      await storage.ensureSeeded();
    } catch (err) {
      console.error('Peringatan inisialisasi storage:', err.message);
    }
    server.listen(PORT, HOST, () => {
      const lanUrls = getLocalLanUrls(PORT);
      console.log(`\n☕ Mocca Coffe POS berjalan di [${getStorageMode()}]:`);
      console.log(`   Lokal : http://localhost:${PORT}`);
      lanUrls.forEach((u) => console.log(`   LAN   : ${u}`));
      console.log('');
    });
  })();
}

handleRequest.handleRequest = handleRequest;
handleRequest.default = handleRequest;
handleRequest.handleApi = handleApi;
handleRequest.storage = storage;
handleRequest.getStorageMode = getStorageMode;

module.exports = handleRequest;
