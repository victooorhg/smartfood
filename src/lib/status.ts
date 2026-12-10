import type { OrderStatus, PaymentStatus, Role, EventStatus } from './types';

export const STATUS_LABEL: Record<OrderStatus, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  confirmado: 'Pedido confirmado',
  em_preparacao: 'Em preparação',
  pronto: 'Pronto para retirada',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};
export const STATUS_SHORT: Record<OrderStatus, string> = {
  aguardando_pagamento: 'Aguardando pagamento', confirmado: 'Confirmados', em_preparacao: 'Em preparação',
  pronto: 'Prontos', entregue: 'Entregues', cancelado: 'Cancelados',
};
export const STATUS_STYLE: Record<OrderStatus, string> = {
  aguardando_pagamento: 'bg-amber-100 text-amber-900 ring-amber-300',
  confirmado: 'bg-sky-100 text-sky-900 ring-sky-300',
  em_preparacao: 'bg-violet-100 text-violet-900 ring-violet-300',
  pronto: 'bg-green-100 text-green-900 ring-green-400',
  entregue: 'bg-gray-100 text-gray-700 ring-gray-300',
  cancelado: 'bg-red-100 text-red-800 ring-red-300',
};
export const STATUS_BAR: Record<OrderStatus, string> = {
  aguardando_pagamento: 'bg-amber-400', confirmado: 'bg-sky-500', em_preparacao: 'bg-violet-500',
  pronto: 'bg-green-500', entregue: 'bg-gray-400', cancelado: 'bg-red-500',
};
export const PAYMENT_LABEL: Record<PaymentStatus, string> = { pendente: 'Pagamento pendente', confirmado: 'Pago', estornado: 'Estornado' };
export const METHOD_LABEL = { pix: 'Pix', dinheiro: 'Dinheiro' } as const;
export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrador', financeiro: 'Financeiro', preparacao: 'Preparação', atendimento: 'Atendimento' };
export const EVENT_STATUS_LABEL: Record<EventStatus, string> = { rascunho: 'Rascunho', aberto: 'Aberto', pausado: 'Pausado', encerrado: 'Encerrado' };
export const ORDER_FLOW: OrderStatus[] = ['aguardando_pagamento', 'confirmado', 'em_preparacao', 'pronto', 'entregue'];
export const ALL_STATUSES: OrderStatus[] = [...ORDER_FLOW, 'cancelado'];

export function hasRole(roles: Role[] | undefined, ...need: Role[]): boolean {
  if (!roles) return false;
  return roles.includes('admin') || need.some((r) => roles.includes(r));
}
