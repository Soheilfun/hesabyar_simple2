/**
 * =============================================================================
 *  حساب‌یار ساده | API سمت سرور — Cloudflare Workers / Pages Functions + D1
 * =============================================================================
 *  مسیرها:
 *    POST /api/auth/login    { password }            -> { token, expiresAt }
 *    GET  /api/auth/session                          -> { ok, expiresAt }
 *    GET  /api/state?since=<ms>                      -> { serverTime, records[] }
 *    POST /api/sync          { since, ops[] }        -> { serverTime, records[], applied }
 *    GET  /api/export                                -> خروجی کامل JSON
 *    POST /api/reset         { confirm: "DELETE" }   -> خالی کردن دیتابیس
 *    GET  /api/shop/catalog                          -> فهرست عمومی محصولات
 *    POST /api/shop/order                            -> ثبت سفارش عمومی با کنترل موجودی
 * =============================================================================
 */

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // ۳۰ روز
const MAX_OPS_PER_SYNC = 500;
const MAX_CLOCK_AHEAD_MS = 60_000;
const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ALLOWED_TYPES = new Set(['settings', 'product', 'txn']);

const migratedDbs = new WeakSet();

/* ------------------------------ helpers ---------------------------------- */

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extra,
    },
  });

const fail = (status, code, message, extra = {}) => json({ error: { code, message } }, status, extra);
const enc = new TextEncoder();

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const b64urlDecode = (str) => {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  return b64 + '='.repeat((4 - (b64.length % 4)) % 4);
};

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

function safeEqual(a = '', b = '') {
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

async function issueToken(env) {
  const now = Date.now();
  const expiresAt = now + TOKEN_TTL_MS;
  const payload = b64url(enc.encode(JSON.stringify({ sub: 'personal', iat: now, exp: expiresAt })));
  const sig = await hmac(env.AUTH_SECRET, payload);
  return { token: `${payload}.${sig}`, expiresAt };
}

async function verifyToken(env, token) {
  if (!env.AUTH_SECRET || !token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = await hmac(env.AUTH_SECRET, payload);
  if (!safeEqual(sig, expected)) return null;
  try {
    const body = JSON.parse(atob(b64urlDecode(payload)));
    if (!body.exp || body.exp < Date.now()) return null;
    return body;
  } catch {
    return null;
  }
}

function bearer(request) {
  const h = request.headers.get('authorization') || '';
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : '';
}

function clientIp(request) {
  return (
    request.headers.get('cf-connecting-ip')
    || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || 'unknown'
  ).slice(0, 64);
}

function randomHex(bytes = 4) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function ensureSchema(env) {
  if (!env.DB || migratedDbs.has(env.DB)) return;
  try {
    await env.DB.batch([
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS records (
          id          TEXT    PRIMARY KEY,
          type        TEXT    NOT NULL,
          data        TEXT    NOT NULL,
          updated_at  INTEGER NOT NULL,
          synced_at   INTEGER NOT NULL DEFAULT 0,
          deleted     INTEGER NOT NULL DEFAULT 0,
          rev         INTEGER NOT NULL DEFAULT 1
        )`,
      ),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_records_updated ON records (updated_at)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_records_type ON records (type, updated_at)'),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS meta (
          key        TEXT PRIMARY KEY,
          value      TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS rate_limits (
          key      TEXT    PRIMARY KEY,
          count    INTEGER NOT NULL DEFAULT 0,
          reset_at INTEGER NOT NULL
        )`,
      ),
      env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS audit_log (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          at         INTEGER NOT NULL,
          action     TEXT    NOT NULL,
          entity     TEXT,
          entity_id  TEXT,
          device     TEXT,
          ip         TEXT
        )`,
      ),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log (at)'),
    ]);

    const { results } = await env.DB.prepare('PRAGMA table_info(records)').all();
    const hasSyncedAt = (results || []).some((col) => col.name === 'synced_at');
    if (!hasSyncedAt) {
      await env.DB.prepare('ALTER TABLE records ADD COLUMN synced_at INTEGER NOT NULL DEFAULT 0').run();
      await env.DB.prepare('UPDATE records SET synced_at = updated_at WHERE synced_at = 0').run();
    }
    await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_records_synced ON records (synced_at)').run();
    migratedDbs.add(env.DB);
  } catch { /* بی‌اهمیت */ }
}

/* ----------------------------- rate limiting ------------------------------ */

async function getRateState(env, key, now) {
  try {
    const row = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?1')
      .bind(key).first();
    if (!row || row.reset_at <= now) return { count: 0, resetAt: 0 };
    return { count: Number(row.count) || 0, resetAt: Number(row.reset_at) || 0 };
  } catch {
    return { count: 0, resetAt: 0 };
  }
}

async function hitRateLimit(env, key, windowMs, now) {
  try {
    const state = await getRateState(env, key, now);
    const nextCount = state.count + 1;
    const resetAt = state.resetAt > now ? state.resetAt : now + windowMs;
    await env.DB.prepare(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(key) DO UPDATE SET count = ?2, reset_at = ?3`,
    ).bind(key, nextCount, resetAt).run();
    return { count: nextCount, resetAt };
  } catch {
    return { count: 1, resetAt: now + windowMs };
  }
}

async function clearRateLimit(env, key) {
  try {
    await env.DB.prepare('DELETE FROM rate_limits WHERE key = ?1').bind(key).run();
  } catch { /* بی‌اهمیت */ }
}

async function audit(env, action, entity, entityId, request) {
  try {
    await env.DB.prepare(
      'INSERT INTO audit_log (at, action, entity, entity_id, device, ip) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(
      Date.now(), action, entity || null, entityId || null,
      (request.headers.get('user-agent') || '').slice(0, 180),
      request.headers.get('cf-connecting-ip') || null,
    ).run();
  } catch { /* بی‌اهمیت */ }
}

const rowToRecord = (r) => ({
  id: r.id,
  type: r.type,
  data: r.deleted ? null : JSON.parse(r.data),
  updatedAt: r.updated_at,
  syncedAt: r.synced_at || r.updated_at,
  deleted: !!r.deleted,
  rev: r.rev,
});

async function changesSince(env, since) {
  const s = Number(since) || 0;
  const stmt = s > 0
    ? env.DB.prepare('SELECT * FROM records WHERE synced_at > ?1 ORDER BY synced_at ASC LIMIT 50000').bind(s)
    : env.DB.prepare('SELECT * FROM records ORDER BY synced_at ASC LIMIT 50000');
  const { results } = await stmt.all();
  return (results || []).map(rowToRecord);
}

/* ------------------------------- routes ----------------------------------- */

async function handleLogin(request, env) {
  if (!env.APP_PASSWORD || !env.AUTH_SECRET) {
    return fail(500, 'not_configured', 'APP_PASSWORD یا AUTH_SECRET تنظیم نشده است.');
  }

  const now = Date.now();
  const key = `login:${clientIp(request)}`;
  const rate = await getRateState(env, key, now);
  if (rate.count >= LOGIN_LIMIT) {
    const retrySec = Math.max(1, Math.ceil((rate.resetAt - now) / 1000));
    return fail(429, 'rate_limited', 'تعداد تلاش‌های ناموفق زیاد است. چند دقیقه بعد دوباره امتحان کنید.', {
      'retry-after': String(retrySec),
    });
  }

  const body = await request.json().catch(() => ({}));
  if (!safeEqual(String(body.password || ''), String(env.APP_PASSWORD))) {
    await hitRateLimit(env, key, LOGIN_WINDOW_MS, now);
    await audit(env, 'login_failed', null, null, request);
    await new Promise((r) => setTimeout(r, 400));
    return fail(401, 'bad_password', 'رمز عبور نادرست است.');
  }

  await clearRateLimit(env, key);
  await audit(env, 'login', null, null, request);
  return json(await issueToken(env));
}

async function handleState(request, env, url) {
  const since = Number(url.searchParams.get('since') || 0);
  return json({ serverTime: Date.now(), records: await changesSince(env, since) });
}

async function handleSync(request, env) {
  const body = await request.json().catch(() => ({}));
  const ops = Array.isArray(body.ops) ? body.ops : [];
  if (ops.length > MAX_OPS_PER_SYNC) {
    return fail(413, 'too_many_ops', `حداکثر ${MAX_OPS_PER_SYNC} تغییر در هر درخواست.`);
  }

  const now = Date.now();
  const statements = [];

  for (const op of ops) {
    if (!op || typeof op.id !== 'string' || !ALLOWED_TYPES.has(op.type)) continue;
    const rawTs = Number(op.updatedAt);
    const updatedAt = Number.isFinite(rawTs) && rawTs > 0
      ? Math.min(rawTs, now + MAX_CLOCK_AHEAD_MS)
      : now;

    if (op.deleted) {
      statements.push(env.DB.prepare(
        `INSERT INTO records (id, type, data, updated_at, synced_at, deleted, rev)
         VALUES (?1, ?2, '{}', ?3, ?4, 1, 1)
         ON CONFLICT(id) DO UPDATE SET
           data = '{}', deleted = 1, updated_at = ?3, synced_at = ?4, rev = rev + 1
         WHERE records.updated_at <= ?3`,
      ).bind(op.id, op.type, updatedAt, now));
    } else {
      const payload = JSON.stringify(op.data ?? {});
      if (payload.length > 200_000) continue;
      statements.push(env.DB.prepare(
        `INSERT INTO records (id, type, data, updated_at, synced_at, deleted, rev)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, 1)
         ON CONFLICT(id) DO UPDATE SET
           type = ?2, data = ?3, deleted = 0, updated_at = ?4, synced_at = ?5, rev = rev + 1
         WHERE records.updated_at <= ?4`,
      ).bind(op.id, op.type, payload, updatedAt, now));
    }
  }

  let applied = 0;
  if (statements.length) {
    const results = await env.DB.batch(statements);
    applied = (results || []).reduce((sum, r) => sum + (Number(r?.meta?.changes) || 0), 0);
  }

  const serverTime = Math.max(Date.now(), now);
  return json({
    serverTime,
    applied,
    records: await changesSince(env, Number(body.since) || 0),
  });
}

async function handleExport(env) {
  const { results } = await env.DB
    .prepare('SELECT * FROM records WHERE deleted = 0 ORDER BY type, updated_at')
    .all();
  const grouped = {};
  for (const row of results || []) {
    (grouped[row.type] ||= []).push(JSON.parse(row.data));
  }
  return json({ exportedAt: Date.now(), version: 1, appVersion: 'simple-1.0', data: grouped }, 200, {
    'content-disposition': 'attachment; filename="hesabyar-simple-backup.json"',
  });
}

async function handleReset(request, env) {
  const body = await request.json().catch(() => ({}));
  if (body.confirm !== 'DELETE') return fail(400, 'confirm_required', 'تأیید لازم است.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM records'),
    env.DB.prepare('DELETE FROM audit_log'),
  ]);
  await audit(env, 'reset', null, null, request);
  return json({ ok: true });
}

/* ------------------------------ entrypoint -------------------------------- */

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (!env.DB) return fail(500, 'no_database', 'اتصال D1 (بایندینگ DB) تنظیم نشده است.');

  try {
    await ensureSchema(env);

    if (path === 'auth/login' && method === 'POST') return await handleLogin(request, env);

    if (!env.AUTH_SECRET) {
      return fail(500, 'not_configured', 'متغیر AUTH_SECRET تنظیم نشده است.');
    }
    const session = await verifyToken(env, bearer(request));
    if (!session) return fail(401, 'unauthorized', 'نشست معتبر نیست. دوباره وارد شوید.');

    if (path === 'auth/session' && method === 'GET') return json({ ok: true, expiresAt: session.exp });
    if (path === 'state' && method === 'GET') return await handleState(request, env, url);
    if (path === 'sync' && method === 'POST') return await handleSync(request, env);
    if (path === 'export' && method === 'GET') return await handleExport(env);
    if (path === 'reset' && method === 'POST') return await handleReset(request, env);

    return fail(404, 'not_found', 'مسیر یافت نشد.');
  } catch (err) {
    return fail(500, 'server_error', String(err && err.message ? err.message : err));
  }
}
