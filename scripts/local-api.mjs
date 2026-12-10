#!/usr/bin/env node
/**
 * GATEWAY LOCAL (somente desenvolvimento/testes).
 * Imita o subconjunto do Supabase que o SmartFood usa:
 *   - PostgREST:  POST /rest/v1/rpc/<funcao>   (com troca de papel anon/authenticated e RLS real)
 *   - GoTrue:     POST /auth/v1/token?grant_type=password|refresh_token, GET /auth/v1/user, POST /auth/v1/logout
 * Realtime e Storage NÃO são emulados (o app usa consulta periódica como plano B).
 *
 * Variáveis: DATABASE_URL (padrão postgres://postgres@127.0.0.1:54322/smartfood), PORT (54321), JWT_SECRET.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import pg from 'pg';
import jwt from 'jsonwebtoken';

const PORT = Number(process.env.PORT || 54321);
export const JWT_SECRET = process.env.JWT_SECRET || 'smartfood-local-dev-secret-not-for-production-0123456789';
let poolInstance = null;
const pool = new Proxy({}, {
  get(_t, prop) {
    poolInstance ??= new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54322/smartfood', max: 20 });
    const v = poolInstance[prop];
    return typeof v === 'function' ? v.bind(poolInstance) : v;
  },
});

export function anonKey() {
  return jwt.sign({ role: 'anon', iss: 'smartfood-local' }, JWT_SECRET, { expiresIn: '10y' });
}

const refreshTokens = new Map(); // token -> user id

function send(res, status, body, extraHeaders = {}) {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    ...extraHeaders,
  };
  if (body === undefined) {
    res.writeHead(status, headers);
    res.end();
    return;
  }
  headers['Content-Type'] = 'application/json; charset=utf-8';
  res.writeHead(status, headers);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1_000_000) reject(new Error('payload too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function claimsFrom(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : req.headers.apikey;
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return 'invalid';
  }
}

function userJson(row) {
  return {
    id: row.id, aud: 'authenticated', role: 'authenticated', email: row.email,
    app_metadata: { provider: 'email' }, user_metadata: {}, created_at: row.created_at,
  };
}

function issueSession(row) {
  const expiresIn = 3600;
  const access_token = jwt.sign({ sub: row.id, role: 'authenticated', aud: 'authenticated', email: row.email }, JWT_SECRET, { expiresIn });
  const refresh_token = crypto.randomBytes(24).toString('hex');
  refreshTokens.set(refresh_token, row.id);
  return {
    access_token, token_type: 'bearer', expires_in: expiresIn,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn, refresh_token, user: userJson(row),
  };
}

// Metadados das funções (nomes e tipos dos argumentos)
let fnCache = null;
async function functions() {
  if (fnCache) return fnCache;
  const { rows } = await pool.query(`
    select p.proname, p.proargnames, pg_get_function_identity_arguments(p.oid) as ident,
           format_type(p.prorettype, null) as rettype,
           (select array_agg(format_type(t, null) order by o) from unnest(p.proargtypes) with ordinality as x(t, o)) as argtypes
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`);
  fnCache = new Map(rows.map((r) => [r.proname, r]));
  return fnCache;
}

async function handleRpc(req, res, fname) {
  const claims = claimsFrom(req);
  if (claims === 'invalid' || !claims) return send(res, 401, { code: 'PGRST301', message: 'JWT inválido' });
  const role = claims.role === 'authenticated' ? 'authenticated' : 'anon';
  const meta = (await functions()).get(fname);
  if (!meta) return send(res, 404, { code: 'PGRST202', message: `Function ${fname} not found`, hint: null, details: null });
  let args = {};
  const raw = await readBody(req);
  if (raw) {
    try { args = JSON.parse(raw); } catch { return send(res, 400, { code: 'PGRST102', message: 'JSON inválido' }); }
  }
  const names = meta.proargnames || [];
  const types = meta.argtypes || [];
  const parts = []; const values = [];
  for (const [k, v] of Object.entries(args)) {
    const idx = names.indexOf(k);
    if (idx < 0) return send(res, 404, { code: 'PGRST202', message: `Argumento ${k} desconhecido em ${fname}` });
    const t = types[idx];
    values.push(t === 'jsonb' || t === 'json' ? (v === null ? null : JSON.stringify(v)) : v);
    parts.push(`${k} => $${values.length}::${t}`);
  }
  const call = `public.${fname}(${parts.join(', ')})`;
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${role}`);
    const headers = { ...req.headers }; // como no Supabase: IP do cliente vem do proxy (x-forwarded-for)
    await client.query(`select set_config('request.jwt.claims', $1, true), set_config('request.headers', $2, true)`,
      [JSON.stringify(claims), JSON.stringify(headers)]);
    let out;
    if (meta.rettype === 'void') {
      await client.query(`select ${call}`, values);
    } else {
      const r = await client.query(`select to_json(${call})::text as r`, values);
      out = r.rows[0].r;
    }
    await client.query('commit');
    if (meta.rettype === 'void') return send(res, 204);
    return send(res, 200, out ?? 'null');
  } catch (e) {
    await client.query('rollback').catch(() => {});
    const status = e.code === '42501' ? (role === 'anon' ? 401 : 403) : e.code === '23505' ? 409 : e.code?.startsWith('P0') ? 400 : 400;
    return send(res, status, { code: e.code, message: e.message, hint: e.hint ?? null, details: e.detail ?? null });
  } finally {
    client.release();
  }
}

async function handleAuth(req, res, url) {
  const path = url.pathname.replace('/auth/v1', '');
  if (path === '/token' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}');
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') {
      const { rows } = await pool.query(
        `select id, email, created_at from auth.users where lower(email) = lower($1) and encrypted_password = extensions.crypt($2, encrypted_password)`,
        [body.email || '', body.password || '']);
      if (!rows[0]) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return send(res, 200, issueSession(rows[0]));
    }
    if (grant === 'refresh_token') {
      const uid = refreshTokens.get(body.refresh_token);
      if (!uid) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token', code: 'refresh_token_not_found' });
      refreshTokens.delete(body.refresh_token);
      const { rows } = await pool.query('select id, email, created_at from auth.users where id = $1', [uid]);
      return send(res, 200, issueSession(rows[0]));
    }
    return send(res, 400, { error: 'unsupported_grant_type' });
  }
  if (path === '/user' && req.method === 'GET') {
    const c = claimsFrom(req);
    if (!c || c === 'invalid' || !c.sub) return send(res, 401, { code: 401, msg: 'invalid JWT' });
    const { rows } = await pool.query('select id, email, created_at from auth.users where id = $1', [c.sub]);
    if (!rows[0]) return send(res, 404, { msg: 'user not found' });
    return send(res, 200, userJson(rows[0]));
  }
  if (path === '/logout') return send(res, 204);
  if (path === '/signup') return send(res, 422, { code: 'signup_disabled', msg: 'Signups not allowed for this instance' });
  return send(res, 404, { msg: 'not found' });
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') return send(res, 204);
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname.startsWith('/rest/v1/rpc/') && req.method === 'POST') {
        return await handleRpc(req, res, url.pathname.slice('/rest/v1/rpc/'.length));
      }
      if (url.pathname.startsWith('/rest/v1/')) {
        return send(res, 404, { code: 'PGRST', message: 'Somente RPC é emulado localmente.' });
      }
      if (url.pathname.startsWith('/auth/v1/')) return await handleAuth(req, res, url);
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      return send(res, 404, { message: 'not found' });
    } catch (e) {
      return send(res, 500, { message: String(e?.message || e) });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(PORT, '0.0.0.0', () => {
    console.log(`SmartFood local API em http://127.0.0.1:${PORT}`);
    console.log(`VITE_SUPABASE_ANON_KEY=${anonKey()}`);
  });
}
