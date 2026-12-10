export type OrderStatus = 'aguardando_pagamento' | 'confirmado' | 'em_preparacao' | 'pronto' | 'entregue' | 'cancelado';
export type PaymentStatus = 'pendente' | 'confirmado' | 'estornado';
export type PaymentMethod = 'pix' | 'dinheiro';
export type Role = 'admin' | 'financeiro' | 'preparacao' | 'atendimento';
export type EventStatus = 'rascunho' | 'aberto' | 'pausado' | 'encerrado';

export interface EventColors { primary: string; dark: string; accent: string; background: string; board_bg: string; board_fg: string }

export interface PublicEvent {
  id: string; slug: string; name: string; slogan: string | null; description: string; location: string;
  event_date: string | null; opens_at: string | null; closes_at: string | null; logo_url: string | null;
  banner_url: string | null; banner_text: string; pickup_info: string; status: EventStatus; is_demo: boolean;
  allow_cash: boolean; allow_pix: boolean; colors: EventColors;
}
export interface PublicSettings {
  business_name: string; slogan: string; school_name: string; project_name: string; class_name: string;
  about_text: string; logo_url: string | null; public_base_url: string | null; timezone: string;
  pix_enabled: boolean; cash_enabled: boolean; max_items_per_order: number;
}
export interface MenuProduct {
  id: string; product_id: string; name: string; description: string; category_id: string | null; image_url: string | null;
  price_cents: number; promo_price_cents: number | null; ingredients: string; allergens: string; is_combo: boolean;
  combo_description: string; is_featured: boolean; stock_available: number; max_per_order: number; available: boolean; low_stock: boolean;
}
export interface Category { id: string; name: string; icon: string }
export interface MenuData { settings: PublicSettings; event: PublicEvent | null; categories: Category[]; products: MenuProduct[] }

export interface OrderReceipt {
  order_id: string; order_number: number; tracking_code: string; total_cents: number; status: OrderStatus;
  payment_status: PaymentStatus; payment_method: PaymentMethod; created_at: string; replay: boolean;
}

export interface PixInfo { key: string | null; receiver_name: string | null; city: string | null; show_qr: boolean; instructions: string; static_qr_url: string | null; txid: string }
export interface OrderStatusData {
  order_number: number; status: OrderStatus; payment_status: PaymentStatus; payment_method: PaymentMethod; channel: string;
  customer_name: string; notes: string; change_for_cents: number | null; subtotal_cents: number; discount_cents: number; total_cents: number;
  created_at: string; paid_at: string | null; preparing_at: string | null; ready_at: string | null; delivered_at: string | null;
  cancelled_at: string | null; cancel_reason: string | null; expires_at: string | null; orders_ahead: number | null;
  items: { name: string; quantity: number; unit_price_cents: number; line_total_cents: number }[];
  event: PublicEvent; business: { name: string; slogan: string; logo_url: string | null }; pix: PixInfo | null; reviewed: boolean;
}

export interface StaffOrder {
  id: string; order_number: number; status: OrderStatus; payment_status: PaymentStatus; payment_method: PaymentMethod;
  channel: 'online' | 'presencial'; customer_name: string; notes: string; change_for_cents: number | null; total_cents: number | null;
  created_at: string; paid_at: string | null; preparing_at: string | null; ready_at: string | null; delivered_at: string | null;
  cancelled_at: string | null; cancel_reason: string | null; expires_at: string | null; unpaid_prep_authorized: boolean; refunded: boolean;
  items: { name: string; quantity: number }[];
}

export interface StaffEvent {
  id: string; name: string; slug: string; status: EventStatus; is_demo: boolean; event_date: string | null;
  allow_cash: boolean; allow_pix: boolean; color_primary: string; color_dark: string; color_accent: string; color_background: string;
}
export interface Settings {
  business_name: string; slogan: string; school_name: string; project_name: string; class_name: string; about_text: string;
  logo_url: string | null; public_base_url: string | null; timezone: string; active_event_id: string | null;
  pix_enabled: boolean; pix_key: string | null; pix_receiver_name: string | null; pix_city: string | null; pix_show_qr: boolean;
  pix_instructions: string; pix_static_qr_url: string | null; cash_enabled: boolean; max_items_per_order: number; max_orders_per_minute: number;
}
export interface StaffContext {
  user_id: string; email: string; full_name?: string; roles: Role[]; settings?: Settings; events?: StaffEvent[];
}
