import type { MenuProduct } from './types';

export interface CartItem {
  id: string;            // event_product_id
  name: string;
  image_url: string | null;
  unit_cents: number;    // preço efetivo (promoção, se houver)
  original_cents: number;
  qty: number;
  max: number;           // min(estoque, limite por pedido)
}

export interface CartTotals { subtotal: number; discount: number; total: number; count: number }

export function maxFor(p: Pick<MenuProduct, 'stock_available' | 'max_per_order' | 'available'>): number {
  if (!p.available) return 0;
  return Math.max(0, Math.min(p.stock_available, p.max_per_order));
}

export function totals(items: CartItem[]): CartTotals {
  let subtotal = 0, discount = 0, count = 0;
  for (const i of items) {
    subtotal += i.original_cents * i.qty;
    discount += (i.original_cents - i.unit_cents) * i.qty;
    count += i.qty;
  }
  return { subtotal, discount, total: subtotal - discount, count };
}

export function setQty(items: CartItem[], id: string, qty: number): CartItem[] {
  return items
    .map((i) => (i.id === id ? { ...i, qty: Math.max(0, Math.min(Math.floor(qty), i.max)) } : i))
    .filter((i) => i.qty > 0);
}

export function addProduct(items: CartItem[], p: MenuProduct, qty = 1, maxItems = 200): CartItem[] {
  const max = maxFor(p);
  if (max <= 0 || qty <= 0) return items;
  const count = totals(items).count;
  const room = Math.max(0, maxItems - count);
  if (room === 0) return items;
  const existing = items.find((i) => i.id === p.id);
  if (existing) return setQty(items, p.id, existing.qty + Math.min(qty, room));
  return [...items, {
    id: p.id, name: p.name, image_url: p.image_url, unit_cents: p.promo_price_cents ?? p.price_cents,
    original_cents: p.price_cents, qty: Math.min(qty, max, room), max,
  }];
}

/** Atualiza o carrinho com o cardápio mais recente (preço, estoque, disponibilidade). */
export function reconcile(items: CartItem[], products: MenuProduct[]): { items: CartItem[]; changes: string[] } {
  const changes: string[] = [];
  const out: CartItem[] = [];
  for (const i of items) {
    const p = products.find((x) => x.id === i.id);
    if (!p || maxFor(p) === 0) {
      changes.push(`${i.name} saiu do carrinho (indisponível).`);
      continue;
    }
    const unit = p.promo_price_cents ?? p.price_cents;
    const max = maxFor(p);
    const qty = Math.min(i.qty, max);
    if (unit !== i.unit_cents) changes.push(`O preço de ${p.name} mudou.`);
    if (qty < i.qty) changes.push(`Só restam ${max} unidade(s) de ${p.name}.`);
    out.push({ ...i, name: p.name, image_url: p.image_url, unit_cents: unit, original_cents: p.price_cents, qty, max });
  }
  return { items: out, changes };
}

const key = (eventId: string) => `smartfood-cart-${eventId}`;
export function loadCart(eventId: string): CartItem[] {
  try {
    const raw = localStorage.getItem(key(eventId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { items: CartItem[]; savedAt: number };
    if (Date.now() - parsed.savedAt > 12 * 3600_000) return [];
    return Array.isArray(parsed.items) ? parsed.items.filter((i) => i && typeof i.id === 'string' && i.qty > 0) : [];
  } catch {
    return [];
  }
}
export function saveCart(eventId: string, items: CartItem[]) {
  try { localStorage.setItem(key(eventId), JSON.stringify({ items, savedAt: Date.now() })); } catch { /* armazenamento cheio/bloqueado */ }
}
export function clearCart(eventId: string) {
  try { localStorage.removeItem(key(eventId)); } catch { /* ignora */ }
}
