#!/usr/bin/env node
/** Junta todas as migrations em supabase/setup_completo.sql (para colar no SQL Editor do Supabase). */
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dir = path.join(root, 'supabase/migrations');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
let out = `-- =====================================================================
-- SmartFood — CONFIGURAÇÃO COMPLETA DO BANCO (gerado por scripts/build-setup-sql.mjs)
-- Cole TUDO no Supabase > SQL Editor > New query e clique em RUN, UMA única vez,
-- em um projeto NOVO. Depois siga SETUP.md (criar o primeiro administrador).
-- Arquivos incluídos: ${files.join(', ')}
-- =====================================================================
`;
for (const f of files) out += `\n-- >>>>>>>>>> ${f}\n${fs.readFileSync(path.join(dir, f), 'utf8')}\n`;
fs.writeFileSync(path.join(root, 'supabase/setup_completo.sql'), out);
console.log(`supabase/setup_completo.sql gerado (${files.length} migrations, ${out.length} caracteres)`);
