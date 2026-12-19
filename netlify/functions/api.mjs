// Jembatan antara Netlify Functions dan server.js (gaya Node http).
// Semua alamat /api/* dan /health diarahkan ke sini lewat `config.path`,
// jadi alamat asli permintaan tetap utuh.

let handler = null;
let loadError = null;

const WANTED = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_KEY'];

function netlifyEnvObject() {
  try {
    const n = globalThis.Netlify;
    if (n && n.env && typeof n.env.toObject === 'function') return n.env.toObject();
  } catch {
    // abaikan
  }
  return {};
}

// Pastikan variabel dari dashboard Netlify tersedia di process.env
function syncEnv() {
  const fromNetlify = netlifyEnvObject();
  for (const [name, value] of Object.entries(fromNetlify)) {
    const clean = typeof value === 'string' ? value.trim() : value;
    if (WANTED.includes(name.trim()) && clean && !process.env[name.trim()]) {
      process.env[name.trim()] = clean;
    }
  }
}

function envReport() {
  const names = new Set([...Object.keys(process.env), ...Object.keys(netlifyEnvObject())]);
  const similar = [...names].filter((n) => /supa/i.test(n));
  return {
    SUPABASE_URL_terbaca: Boolean((process.env.SUPABASE_URL || '').trim()),
    SUPABASE_SERVICE_ROLE_KEY_terbaca: Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()),
    nama_variabel_mirip_supabase: similar.map((n) => JSON.stringify(n)),
    panjang_URL: (process.env.SUPABASE_URL || '').length,
    URL_diawali_https: /^https:\/\//.test((process.env.SUPABASE_URL || '').trim()),
    URL_mengandung_rest_v1: /rest\/v1/.test(process.env.SUPABASE_URL || ''),
    key_diawali_sb_secret: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim().startsWith('sb_secret_')
  };
}

async function loadServer() {
  if (handler || loadError) return;
  try {
    const mod = await import('../../server.js');
    handler = typeof mod === 'function' ? mod : mod.default;
    if (typeof handler !== 'function') {
      throw new Error('server.js tidak mengekspor fungsi handleRequest');
    }
  } catch (err) {
    loadError = err;
  }
}

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

export default async (request) => {
  syncEnv();
  const reqUrl = new URL(request.url);
  if (reqUrl.pathname === '/health' && reqUrl.searchParams.has('debug')) {
    return jsonResponse(200, envReport());
  }
  await loadServer();
  if (loadError) {
    return jsonResponse(500, {
      ok: false,
      stage: 'module_load',
      error: loadError.message
    });
  }

  const url = new URL(request.url);
  const headers = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });

  let body = '';
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    body = await request.text();
  }

  const req = {
    url: url.pathname + url.search,
    method: request.method,
    headers,
    body // string kosong dianggap {} oleh server.js
  };

  return await new Promise((resolve) => {
    const resHeaders = new Headers();
    let statusCode = 200;
    let ended = false;

    const res = {
      headersSent: false,
      get statusCode() {
        return statusCode;
      },
      set statusCode(code) {
        statusCode = code;
      },
      setHeader(name, value) {
        resHeaders.set(name, value);
      },
      writeHead(code, hdrs) {
        statusCode = code;
        if (hdrs) {
          for (const [name, value] of Object.entries(hdrs)) resHeaders.set(name, value);
        }
        this.headersSent = true;
      },
      end(chunk) {
        if (ended) return;
        ended = true;
        this.headersSent = true;
        const noBody = statusCode === 204 || statusCode === 304 || request.method === 'HEAD';
        resolve(new Response(noBody ? null : chunk ?? null, { status: statusCode, headers: resHeaders }));
      }
    };

    Promise.resolve(handler(req, res))
      .then(() => {
        if (!ended) resolve(jsonResponse(500, { error: 'Server tidak mengirim respons' }));
      })
      .catch((err) => {
        if (!ended) resolve(jsonResponse(500, { error: err.message || 'Terjadi kesalahan server' }));
      });
  });
};

export const config = {
  path: ['/api/*', '/health']
};
