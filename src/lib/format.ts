export const TZ = 'America/Fortaleza';

const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function brl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '—';
  return brlFmt.format(cents / 100).replace(/[\u00a0\u202f]/g, ' ');
}

/** Converte "12,50", "12.5", "R$ 1.234,56" em centavos inteiros. Retorna null se inválido. */
export function parseBRL(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input * 100) : null;
  let s = input.replace(/[R$\s]/g, '').trim();
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, dec = ''] = s.split('.');
  return Number(int) * 100 + Number((dec + '00').slice(0, 2));
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toFixed(2).replace('.', ',');
}

export function orderNo(n: number | null | undefined): string {
  return n === null || n === undefined ? '—' : String(n).padStart(3, '0');
}

export function dateTime(iso: string | null | undefined, tz = TZ): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function timeOnly(iso: string | null | undefined, tz = TZ): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
}
export function dateOnly(d: string | null | undefined): string {
  if (!d) return '—';
  const [y, m, day] = d.slice(0, 10).split('-');
  return `${day}/${m}/${y}`;
}

export function elapsed(fromIso: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

export function minutesFromSeconds(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return '—';
  const m = sec / 60;
  return m < 1 ? `${Math.round(sec)}s` : `${m.toFixed(1).replace('.', ',')} min`;
}

export function pct(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return `${Number(v).toFixed(1).replace('.', ',')}%`;
}

/** Converte data local (yyyy-mm-dd + hh:mm) em ISO considerando o fuso de Fortaleza (UTC-3, sem horário de verão). */
export function localToIso(date: string, time = '00:00'): string {
  return new Date(`${date}T${time}:00-03:00`).toISOString();
}

export function slugify(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}
