const fs = require('fs');
const path = require('path');

const IS_CLOUD = Boolean(
  process.env.NETLIFY ||
    process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT
);
const DATA_DIR = IS_CLOUD
  ? path.join('/tmp', 'mocca-coffe-data')
  : path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    ''
  ).trim();
  if (!url || !key) return null;
  return { url, key };
}

function getStorageMode() {
  return getSupabaseConfig() ? 'supabase' : 'local';
}

function ensureLocalDb(defaultFactory) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    writeLocalDb(defaultFactory());
  }
}

function readLocalDb(defaultFactory) {
  ensureLocalDb(defaultFactory);
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeLocalDb(db) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

async function sbFetch(restPath, options = {}) {
  const cfg = getSupabaseConfig();
  if (!cfg) throw new Error('Supabase belum dikonfigurasi');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  const authHeaders = {
    apikey: cfg.key,
    'Content-Type': 'application/json'
  };
  // Key baru sb_secret_... bukan JWT, jadi hanya dikirim lewat header apikey (tanpa Bearer)
  if (!cfg.key.startsWith('sb_secret_') && !cfg.key.startsWith('sb_publishable_')) {
    authHeaders.Authorization = `Bearer ${cfg.key}`;
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/${restPath}`, {
      ...options,
      headers: {
        ...authHeaders,
        ...(options.headers || {})
      },
      signal: controller.signal
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const msg =
        (data && (data.message || data.error || data.hint)) ||
        `Supabase HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function toDbTx(tx) {
  return {
    id: tx.id,
    receipt_no: tx.receiptNo,
    store_name: tx.storeName || 'Mocca Coffe',
    created_at: tx.createdAt,
    paid_at: tx.paidAt || null,
    status: tx.status,
    items: tx.items || [],
    subtotal: tx.subtotal || 0,
    tax_enabled: Boolean(tx.taxEnabled),
    tax_name: tx.taxName || 'PPN',
    tax_rate: Number(tx.taxRate) || 0,
    tax_amount: tx.taxAmount || 0,
    total: tx.total || 0,
    payment_method: tx.paymentMethod || 'Tunai',
    cash_received: tx.cashReceived || 0,
    change: tx.change || 0,
    cashier_name: tx.cashierName || 'Kasir Mocca Coffe',
    paid_via: tx.paidVia || 'Kasir Utama',
    customer: tx.customer || {},
    note: tx.note || '',
    google_sync: tx.googleSync || { status: 'not_configured', message: '' }
  };
}

function fromDbTx(row) {
  return {
    id: row.id,
    receiptNo: row.receipt_no,
    storeName: row.store_name,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    status: row.status,
    items: row.items || [],
    subtotal: Number(row.subtotal) || 0,
    taxEnabled: Boolean(row.tax_enabled),
    taxName: row.tax_name || 'PPN',
    taxRate: Number(row.tax_rate) || 0,
    taxAmount: Number(row.tax_amount) || 0,
    total: Number(row.total) || 0,
    paymentMethod: row.payment_method || 'Tunai',
    cashReceived: Number(row.cash_received) || 0,
    change: Number(row.change) || 0,
    cashierName: row.cashier_name || 'Kasir Mocca Coffe',
    paidVia: row.paid_via || 'Kasir Utama',
    customer: row.customer || { name: 'Pelanggan Umum', email: '' },
    note: row.note || '',
    googleSync: row.google_sync || { status: 'not_configured', message: '' }
  };
}

function createStorage(defaultFactory) {
  let seededSupabase = false;

  async function ensureSeeded() {
    if (getStorageMode() === 'local') {
      if (IS_CLOUD) {
        throw new Error(
          'Supabase belum dikonfigurasi. Isi SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Environment Variables Netlify, lalu deploy ulang.'
        );
      }
      ensureLocalDb(defaultFactory);
      return;
    }
    if (seededSupabase) return;

    const defaults = defaultFactory();
    const existingSettings = await sbFetch('mocca_settings?id=eq.default&select=id,data');
    if (!existingSettings || existingSettings.length === 0) {
      await sbFetch('mocca_settings', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          id: 'default',
          data: defaults.settings,
          updated_at: new Date().toISOString()
        })
      });
    }

    const existingProducts = await sbFetch('mocca_products?select=id&limit=1');
    if (!existingProducts || existingProducts.length === 0) {
      await sbFetch('mocca_products', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(
          defaults.products.map((p) => ({
            id: p.id,
            name: p.name,
            price: p.price,
            type: p.type,
            category: p.category,
            emoji: p.emoji,
            description: p.description || '',
            available: Boolean(p.available)
          }))
        )
      });
    }
    seededSupabase = true;
  }

  async function getSettings() {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      return readLocalDb(defaultFactory).settings;
    }
    const rows = await sbFetch('mocca_settings?id=eq.default&select=data');
    return (rows && rows[0] && rows[0].data) || defaultFactory().settings;
  }

  async function saveSettings(nextSettings) {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      const db = readLocalDb(defaultFactory);
      db.settings = nextSettings;
      writeLocalDb(db);
      return db.settings;
    }
    const rows = await sbFetch('mocca_settings?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        id: 'default',
        data: nextSettings,
        updated_at: new Date().toISOString()
      })
    });
    return (rows && rows[0] && rows[0].data) || nextSettings;
  }

  async function listProducts() {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      return readLocalDb(defaultFactory).products;
    }
    return await sbFetch('mocca_products?select=id,name,price,type,category,emoji,description,available&order=created_at.desc');
  }

  async function createProduct(product) {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      const db = readLocalDb(defaultFactory);
      db.products.unshift(product);
      writeLocalDb(db);
      return product;
    }
    const rows = await sbFetch('mocca_products', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(product)
    });
    return (rows && rows[0]) || product;
  }

  async function updateProduct(id, updater) {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      const db = readLocalDb(defaultFactory);
      const idx = db.products.findIndex((p) => p.id === id);
      if (idx === -1) return null;
      db.products[idx] = updater(db.products[idx]);
      writeLocalDb(db);
      return db.products[idx];
    }
    const existingRows = await sbFetch(
      `mocca_products?id=eq.${encodeURIComponent(id)}&select=id,name,price,type,category,emoji,description,available`
    );
    if (!existingRows || existingRows.length === 0) return null;
    const updated = updater(existingRows[0]);
    const rows = await sbFetch(`mocca_products?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        name: updated.name,
        price: updated.price,
        type: updated.type,
        category: updated.category,
        emoji: updated.emoji,
        description: updated.description,
        available: updated.available
      })
    });
    return (rows && rows[0]) || updated;
  }

  async function deleteProduct(id) {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      const db = readLocalDb(defaultFactory);
      const before = db.products.length;
      db.products = db.products.filter((p) => p.id !== id);
      if (db.products.length === before) return false;
      writeLocalDb(db);
      return true;
    }
    const rows = await sbFetch(`mocca_products?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=representation' }
    });
    return Array.isArray(rows) && rows.length > 0;
  }

  async function listTransactions() {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      return readLocalDb(defaultFactory).transactions;
    }
    const rows = await sbFetch('mocca_transactions?select=*&order=created_at.desc&limit=500');
    return (rows || []).map(fromDbTx);
  }

  async function getTransaction(idOrReceipt) {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      const db = readLocalDb(defaultFactory);
      return db.transactions.find((t) => t.id === idOrReceipt || t.receiptNo === idOrReceipt) || null;
    }
    const encoded = encodeURIComponent(idOrReceipt);
    const rows = await sbFetch(
      `mocca_transactions?or=(id.eq.${encoded},receipt_no.eq.${encoded})&limit=1`
    );
    return rows && rows[0] ? fromDbTx(rows[0]) : null;
  }

  async function createTransaction(tx) {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      const db = readLocalDb(defaultFactory);
      db.transactions.unshift(tx);
      writeLocalDb(db);
      return tx;
    }
    const rows = await sbFetch('mocca_transactions', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(toDbTx(tx))
    });
    return rows && rows[0] ? fromDbTx(rows[0]) : tx;
  }

  async function updateTransaction(id, updater) {
    await ensureSeeded();
    if (getStorageMode() === 'local') {
      const db = readLocalDb(defaultFactory);
      const idx = db.transactions.findIndex((t) => t.id === id || t.receiptNo === id);
      if (idx === -1) return null;
      db.transactions[idx] = updater(db.transactions[idx]);
      writeLocalDb(db);
      return db.transactions[idx];
    }
    const current = await getTransaction(id);
    if (!current) return null;
    const updated = updater(current);
    const rows = await sbFetch(`mocca_transactions?id=eq.${encodeURIComponent(current.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(toDbTx(updated))
    });
    return rows && rows[0] ? fromDbTx(rows[0]) : updated;
  }

  return {
    getStorageMode,
    ensureSeeded,
    getSettings,
    saveSettings,
    listProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    listTransactions,
    getTransaction,
    createTransaction,
    updateTransaction
  };
}

module.exports = { createStorage, getStorageMode };
