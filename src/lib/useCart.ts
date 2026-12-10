import { useCallback, useEffect, useState } from 'react';
import { addProduct, clearCart, loadCart, reconcile, saveCart, setQty, totals, type CartItem } from './cart';
import type { MenuProduct } from './types';

export function useCart(eventId: string | undefined, maxItems = 200) {
  const [items, setItems] = useState<CartItem[]>([]);
  useEffect(() => { if (eventId) setItems(loadCart(eventId)); }, [eventId]);

  const update = useCallback((fn: (cur: CartItem[]) => CartItem[]) => {
    setItems((cur) => {
      const next = fn(cur);
      if (eventId) saveCart(eventId, next);
      return next;
    });
  }, [eventId]);

  // sincroniza entre abas do mesmo aparelho
  useEffect(() => {
    if (!eventId) return;
    const onStorage = (e: StorageEvent) => { if (e.key === `smartfood-cart-${eventId}`) setItems(loadCart(eventId)); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [eventId]);

  return {
    items,
    totals: totals(items),
    add: (p: MenuProduct, q = 1) => update((c) => addProduct(c, p, q, maxItems)),
    set: (id: string, q: number) => update((c) => setQty(c, id, q)),
    remove: (id: string) => update((c) => c.filter((i) => i.id !== id)),
    clear: () => { if (eventId) clearCart(eventId); setItems([]); },
    sync: (products: MenuProduct[]) => {
      const r = reconcile(items, products);
      if (JSON.stringify(r.items) !== JSON.stringify(items)) {
        setItems(r.items);
        if (eventId) saveCart(eventId, r.items);
      }
      return r.changes;
    },
    qtyOf: (id: string) => items.find((i) => i.id === id)?.qty ?? 0,
  };
}
