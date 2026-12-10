/** CSV compatível com Excel (pt-BR): separador ";", vírgula decimal, BOM UTF-8. */
function cell(v: unknown, money = false): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'number' ? (Number.isInteger(v) && !money ? String(v) : v.toFixed(2).replace('.', ',')) : String(v);
  // Evita injeção de fórmulas no Excel
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`;
  if (/[";\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: Record<string, unknown>[], header: string[] = []): string {
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const lines = [...header.map((h) => cell(h)), cols.map((c) => cell(c)).join(';'), ...rows.map((r) => cols.map((c) => cell(r[c], c.includes('R$'))).join(';'))];
  return '﻿' + lines.join('\r\n');
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
