import { describe, expect, it } from 'vitest';
import { buildPixPayload, crc16, normalizePixKey } from '../../src/lib/pix';
import { addProduct, reconcile, setQty, totals, type CartItem } from '../../src/lib/cart';
import { brl, parseBRL, orderNo, slugify } from '../../src/lib/format';
import { toCsv } from '../../src/lib/csv';
import type { MenuProduct } from '../../src/lib/types';

const prod = (over: Partial<MenuProduct> = {}): MenuProduct => ({
  id: 'p1', product_id: 'x', name: 'Coxinha', description: '', category_id: null, image_url: null, price_cents: 300, promo_price_cents: null,
  ingredients: '', allergens: '', is_combo: false, combo_description: '', is_featured: false, stock_available: 5, max_per_order: 10, available: true, low_stock: false, ...over,
});

describe('Pix BR Code', () => {
  it('CRC16 confere com o exemplo do manual do Banco Central', () => {
    const p = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    expect(crc16(p)).toBe('1D3D');
  });
  it('gera payload com valor, nome/cidade sem acentos e CRC válido', () => {
    const s = buildPixPayload({ key: '+55 (85) 99999-8888', name: 'Lanchonete São João', city: 'Fortaleza', amountCents: 1750, txid: 'SF-12' });
    expect(s).toContain('0114+5585999998888');
    expect(s).toContain('540517.50');
    expect(s).toContain('5919Lanchonete Sao Joao');
    expect(s).toContain('62070503***');  // estático: txid sempre ***
    expect(crc16(s.slice(0, -4))).toBe(s.slice(-4));
  });
  it('normaliza chaves', () => {
    expect(normalizePixKey('123.456.789-09')).toBe('12345678909');
    expect(normalizePixKey('+55 85 99999-8888')).toBe('+5585999998888');
    expect(normalizePixKey('a@b.com')).toBe('a@b.com');
  });
});

describe('Carrinho', () => {
  it('soma, desconto e limites de estoque', () => {
    let c: CartItem[] = [];
    c = addProduct(c, prod(), 3);
    c = addProduct(c, prod({ id: 'p2', name: 'Combo', price_cents: 700, promo_price_cents: 600 }), 2);
    expect(totals(c)).toEqual({ subtotal: 900 + 1400, discount: 200, total: 2100, count: 5 });
    c = setQty(c, 'p1', 99);
    expect(c.find((i) => i.id === 'p1')!.qty).toBe(5);
    c = setQty(c, 'p1', -3);
    expect(c.find((i) => i.id === 'p1')).toBeUndefined();
  });
  it('não adiciona produto esgotado e respeita o máximo de itens', () => {
    expect(addProduct([], prod({ available: false }))).toEqual([]);
    expect(totals(addProduct([], prod({ stock_available: 50 }), 30, 20)).count).toBe(10);
  });
  it('reconcilia preço e estoque com o servidor', () => {
    const c = addProduct([], prod(), 4);
    const r = reconcile(c, [prod({ price_cents: 350, stock_available: 2 })]);
    expect(r.items[0]).toMatchObject({ qty: 2, unit_cents: 350 });
    expect(r.changes.length).toBe(2);
    expect(reconcile(c, []).items).toEqual([]);
  });
});

describe('Formatação', () => {
  it('moeda em centavos', () => {
    expect(brl(1234)).toBe('R$ 12,34');
    expect(parseBRL('12,5')).toBe(1250);
    expect(parseBRL('R$ 1.234,56')).toBe(123456);
    expect(parseBRL('0.1')).toBe(10);
    expect(parseBRL('abc')).toBeNull();
    expect(parseBRL('-5')).toBeNull();
    expect(orderNo(23)).toBe('023');
    expect(slugify('Feira JEPP — Edição 2026!')).toBe('feira-jepp-edicao-2026');
  });
  it('CSV compatível com Excel e sem injeção de fórmula', () => {
    const csv = toCsv([{ Nome: '=HYPERLINK("x")', Valor: 3.5, Qtd: 2, Obs: 'a;b' }]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")";3,50;2;"a;b"`);
  });
});
