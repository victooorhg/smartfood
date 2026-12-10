import { STATUS_SHORT } from './status';
import type { OrderStatus } from './types';

export interface Summary {
  categories: { id: string; name: string }[];
  kpis: {
    total_orders: number; by_status: Record<OrderStatus, number>; paid_cents: number; refund_cents: number; net_revenue_cents: number;
    pending_cents: number; cogs_cents: number; expenses_cents: number; investment_cents: number; gross_profit_cents: number; result_cents: number;
    margin_pct: number | null; gross_margin_pct: number | null; avg_ticket_cents: number | null; paid_orders: number; items_sold: number;
    avg_prep_seconds: number | null; avg_wait_seconds: number | null;
    reviews: { count: number; overall: number | null; quality: number | null; service: number | null; speed: number | null; digital: number | null };
  };
  low_stock: { name: string; stock_available: number; stock_min: number }[];
  top_products: { name: string; quantity: number; revenue_cents: number; cost_cents: number }[];
  by_category: { name: string; quantity: number; revenue_cents: number }[];
  by_payment: { method: string; count: number; amount_cents: number }[];
  by_hour: { hour: string; orders: number; revenue_cents: number }[];
  timeline: { t: string; orders: number; revenue_cents: number }[];
}

export const statusRows = (s: Summary) =>
  (Object.keys(STATUS_SHORT) as OrderStatus[]).map((k) => ({ name: STATUS_SHORT[k], value: s.kpis.by_status?.[k] ?? 0 }));
export const paymentRows = (s: Summary) => s.by_payment.map((p) => ({ name: p.method === 'pix' ? 'Pix' : 'Dinheiro', value: p.amount_cents }));
export const revCostRows = (s: Summary) => [
  { name: 'Receita líquida', value: s.kpis.net_revenue_cents },
  { name: 'Custo dos produtos', value: s.kpis.cogs_cents },
  { name: 'Despesas', value: s.kpis.expenses_cents },
];
