/** Pedidos feitos NESTE aparelho (para recuperar o link de acompanhamento). */
export interface SavedOrder { code: string; number: number; eventName: string; eventSlug: string; total: number; createdAt: string }
const KEY = 'smartfood-my-orders';

export function listSavedOrders(): SavedOrder[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') as SavedOrder[]; } catch { return []; }
}
export function saveOrder(o: SavedOrder) {
  const list = listSavedOrders().filter((x) => x.code !== o.code);
  list.unshift(o);
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); } catch { /* ignora */ }
}

/** Pedido em envio (para não perder a chave de idempotência se a internet cair no meio). */
const PENDING = 'smartfood-pending-checkout';
export interface PendingCheckout { eventId: string; key: string; signature: string; createdAt: number }
export function getPending(): PendingCheckout | null {
  try { const p = JSON.parse(localStorage.getItem(PENDING) || 'null') as PendingCheckout | null; return p && Date.now() - p.createdAt < 3600_000 ? p : null; } catch { return null; }
}
export function setPending(p: PendingCheckout | null) {
  try { if (p) localStorage.setItem(PENDING, JSON.stringify(p)); else localStorage.removeItem(PENDING); } catch { /* ignora */ }
}
