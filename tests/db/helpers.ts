import pg from 'pg';
import { randomUUID } from 'node:crypto';
// @ts-expect-error módulo JS sem tipos
import { resetDatabase, LOCAL_USERS } from '../../scripts/local-db.mjs';

export const DB_NAME = 'smartfood_test';
const URL = `${process.env.LOCAL_PG_URL || 'postgres://postgres@127.0.0.1:54322'}/${DB_NAME}`;

export type Who = 'anon' | 'admin' | 'financeiro' | 'preparo' | 'atendimento' | 'semperfil';
let pool: pg.Pool;
let users: Record<string, string> = {};

export async function setupDb(demo = true) {
  const r = await resetDatabase({ name: DB_NAME, demo });
  users = Object.fromEntries(
    (r.users as { email: string; id: string }[]).map((u) => [u.email.split('@')[0], u.id]),
  );
  pool = new pg.Pool({ connectionString: URL, max: 30 });
  return { users };
}
export async function teardownDb() { await pool?.end(); }
export function userId(who: Who) { return users[who]; }

/** Executa uma chamada como o papel indicado (igual ao PostgREST), numa transação própria. */
export async function call<T = any>(who: Who, fn: string, args: Record<string, unknown> = {}, opts: { ip?: string } = {}): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const role = who === 'anon' ? 'anon' : 'authenticated';
    await client.query(`set local role ${role}`);
    const claims = who === 'anon' ? { role: 'anon' } : { role: 'authenticated', sub: users[who] };
    await client.query(`select set_config('request.jwt.claims', $1, true), set_config('request.headers', $2, true)`,
      [JSON.stringify(claims), JSON.stringify({ 'x-forwarded-for': opts.ip ?? '10.0.0.1' })]);
    const keys = Object.keys(args);
    const types = await argTypes(fn);
    const params = keys.map((k, i) => `${k} => $${i + 1}::${types[k] ?? 'text'}`).join(', ');
    const vals = keys.map((k) => (types[k] === 'jsonb' && args[k] !== null ? JSON.stringify(args[k]) : args[k]));
    const res = await client.query(`select to_jsonb(public.${fn}(${params})) as r`, vals);
    await client.query('commit');
    return res.rows[0]?.r as T;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** SQL direto como superusuário (para conferências). */
export async function sql<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(text, params)).rows as T[];
}

/** SQL direto com papel anon/authenticated (testes de RLS). */
export async function sqlAs<T = any>(who: Who, text: string): Promise<T[]> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${who === 'anon' ? 'anon' : 'authenticated'}`);
    const claims = who === 'anon' ? { role: 'anon' } : { role: 'authenticated', sub: users[who] };
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    const r = await client.query(text);
    await client.query('commit');
    return r.rows as T[];
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const typeCache = new Map<string, Record<string, string>>();
async function argTypes(fn: string) {
  if (typeCache.has(fn)) return typeCache.get(fn)!;
  const { rows } = await pool.query(
    `select p.proargnames as names, (select array_agg(format_type(t, null) order by o) from unnest(p.proargtypes) with ordinality x(t, o)) as types
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`, [fn]);
  const map: Record<string, string> = {};
  (rows[0]?.names ?? []).forEach((n: string, i: number) => { map[n] = rows[0].types[i]; });
  typeCache.set(fn, map);
  return map;
}

export const uuid = () => randomUUID();

export async function expectError(p: Promise<unknown>, hint: string | RegExp) {
  try {
    await p;
  } catch (e: any) {
    const ok = typeof hint === 'string' ? e.hint === hint || e.code === hint : hint.test(`${e.hint} ${e.code} ${e.message}`);
    if (!ok) throw new Error(`Erro inesperado: ${e.code} ${e.hint} ${e.message}`);
    return e;
  }
  throw new Error(`Esperava erro ${hint}, mas a operação passou`);
}

export async function demoEvent() {
  const [e] = await sql<{ id: string }>(`select id from events where slug = 'demonstracao'`);
  return e.id;
}
export async function eventProducts(eventId: string) {
  return sql<{ id: string; name: string; price_cents: number; stock_available: number; cost_cents: number }>(
    `select ep.id, p.name, ep.price_cents, ep.stock_available, ep.cost_cents from event_products ep join products p on p.id = ep.product_id where ep.event_id = $1 order by ep.sort_order`, [eventId]);
}
export { LOCAL_USERS };
