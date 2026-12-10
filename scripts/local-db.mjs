#!/usr/bin/env node
/**
 * Recria o banco LOCAL de testes: shim do Supabase + migrations (+ demo opcional) + usuários locais.
 * Uso: node scripts/local-db.mjs [--demo] [--db nome]
 * NUNCA aponte para o banco de produção (o script apaga o banco local indicado).
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const args = process.argv.slice(2);
const dbName = args.includes('--db') ? args[args.indexOf('--db') + 1] : (process.env.LOCAL_DB_NAME || 'smartfood');
const base = process.env.LOCAL_PG_URL || 'postgres://postgres@127.0.0.1:54322';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

export const LOCAL_USERS = [
  { email: 'admin@smartfood.local', password: 'admin-local-123', name: 'Admin Local', roles: ['admin'] },
  { email: 'financeiro@smartfood.local', password: 'fin-local-123', name: 'Ana Financeiro', roles: ['financeiro'] },
  { email: 'preparo@smartfood.local', password: 'prep-local-123', name: 'Pedro Preparo', roles: ['preparacao'] },
  { email: 'atendimento@smartfood.local', password: 'atend-local-123', name: 'Bia Atendimento', roles: ['atendimento'] },
  { email: 'semperfil@smartfood.local', password: 'none-local-123', name: 'Sem Perfil', roles: [] },
];

export async function resetDatabase({ name = dbName, demo = args.includes('--demo') } = {}) {
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('nome de banco inválido');
  const admin = new pg.Client({ connectionString: `${base}/postgres` });
  await admin.connect();
  await admin.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()`, [name]);
  await admin.query(`drop database if exists ${name}`);
  await admin.query(`create database ${name}`);
  await admin.end();

  const db = new pg.Client({ connectionString: `${base}/${name}` });
  await db.connect();
  await db.query('set client_min_messages = warning');
  await db.query(fs.readFileSync(path.join(root, 'dev/supabase-shim.sql'), 'utf8'));
  const migDir = path.join(root, 'supabase/migrations');
  for (const f of fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.query(fs.readFileSync(path.join(migDir, f), 'utf8'));
  }
  for (const u of LOCAL_USERS) {
    const { rows } = await db.query(
      `insert into auth.users(email, encrypted_password) values ($1, extensions.crypt($2, extensions.gen_salt('bf', 6))) returning id`,
      [u.email, u.password]);
    u.id = rows[0].id;
    if (u.roles.length) {
      await db.query('insert into public.profiles(id, full_name) values ($1, $2)', [u.id, u.name]);
      for (const r of u.roles) await db.query('insert into public.user_roles(user_id, role) values ($1, $2)', [u.id, r]);
    }
  }
  if (demo) await db.query('select public._seed_demo()');
  await db.end();
  return { name, users: LOCAL_USERS };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  resetDatabase().then((r) => {
    console.log(`Banco local "${r.name}" recriado.`);
    for (const u of r.users) console.log(`  ${u.email} / ${u.password}  [${u.roles.join(', ') || 'sem perfil'}]`);
  }).catch((e) => { console.error(e); process.exit(1); });
}
