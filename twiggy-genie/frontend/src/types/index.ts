export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: 1 | 2 | 3 | 4;
  image_url?: string;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: 1 | 2 | 3 | 4 | 5;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  image_url?: string;
  is_available: boolean;
}

export interface CartItem {
  id: string;
  dish_id: string;
  name: string;
  veg_type: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  prep_minutes: number;
  image_url?: string;
}

export interface Cart {
  cart_id?: string;
  restaurant_id?: string;
  items: CartItem[];
  subtotal: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string;
  city?: string;
  diet: 'veg' | 'egg' | 'nonveg' | 'jain';
  allergens: string[];
  address?: string;
  lat?: number;
  lng?: number;
  role?: 'customer' | 'restaurant' | 'rider';
  restaurant_id?: string | null;
  vehicle?: string | null;
  notification_order?: boolean;
  notification_promo?: boolean;
  language?: string;
}

export type OrderStatus =
  | 'PLACED' | 'CONFIRMED' | 'PREPARING' | 'FOOD_READY' | 'RIDER_ASSIGNED'
  | 'PICKED_UP' | 'ON_THE_WAY' | 'ARRIVING_SOON' | 'DELIVERED'
  | 'CANCELLED' | 'REJECTED' | 'ACCEPTED' | 'OUT_FOR_DELIVERY';

export interface DeliveryCard {
  assignment_id: string;
  assignment_status: string;
  order_id: string;
  order_status: OrderStatus;
  items: CartItem[];
  total: number;
  delivery_address?: string;
  delivery_instructions?: string | null;
  discount_amount?: number;
  promo_code?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  estimated_delivery_minutes?: number | null;
  placed_at: string;
  restaurant_id: string;
  restaurant_name: string;
  r_lat?: number | null;
  r_lng?: number | null;
  customer_name?: string;
  customer_phone?: string;
  c_lat?: number | null;
  c_lng?: number | null;
}

export interface RouteInfo {
  distance_km: number | null;
  eta_min: number | null;
  source: 'directions' | 'estimate' | 'osrm';
}

export interface NotificationData {
  status?: string;
  restaurant_name?: string | null;
  cuisine?: string | null;
  items?: Array<{
    dish_id?: string | null;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  subtotal?: number;
  delivery_fee?: number;
  total?: number;
  eta_minutes?: number | null;
  delivery_address?: string | null;
  placed_at?: string | null;
}

export interface Notification {
  id: string;
  order_id?: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  created_at: string;
  data?: NotificationData;
}

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  lat?: number | null;
  lng?: number | null;
  is_default: boolean;
  created_at: string;
}

export interface RiderInfo {
  lat: number;
  lng: number;
  updated_at: string;
  order_status: string;
  eta_minutes: number;
}

export interface SupportTicket {
  id: string;
  category: string;
  subject: string;
  message?: string;
  status: string;
  reply?: string;
  created_at: string;
}

export type PaymentMethodId = 'UPI' | 'GOOGLE_PAY' | 'PHONEPE' | 'CARD' | 'NET_BANKING' | 'COD';

export interface PaymentMethodOption {
  id: PaymentMethodId;
  label: string;
  kind: 'online' | 'cod';
  icon: string;
  hint: string;
}

export interface PromoOffer {
  code: string;
  label: string;
  discount_percent: number;
  flat_amount: number;
  max_discount: number;
  min_order: number;
}

export interface OrderRating {
  order_id?: string;
  restaurant_rating: number;
  rider_rating?: number | null;
  review_text?: string | null;
  photos?: string[];
  created_at?: string;
}

export interface RefundRequest {
  id: string;
  reason: string;
  detail?: string | null;
  status: string;
  refund_amount: number;
  created_at: string;
}

export interface OrderTicket {
  id: string;
  category: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
}

export interface Order {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  cuisine?: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  discount_amount?: number;
  promo_code?: string | null;
  total: number;
  status: OrderStatus;
  payment_method?: PaymentMethodId;
  payment_status?: string;
  delivery_instructions?: string | null;
  invoice_no?: string | null;
  delivery_address?: string;
  house_number?: string | null;
  street?: string | null;
  area?: string | null;
  landmark?: string | null;
  contact_phone?: string | null;
  dest_lat?: number | null;
  dest_lng?: number | null;
  estimated_delivery_minutes?: number;
  placed_at: string;
  history?: Array<{ status: string; note: string; created_at: string }>;
  rating?: OrderRating | null;
  refunds?: RefundRequest[];
  tickets?: OrderTicket[];
}

export interface OrderPreview {
  confirmation_id: string;
  restaurant: { id: string; name: string };
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  discount_amount: number;
  promo: { code: string; label: string } | null;
  total: number;
  eta_minutes: number;
  payment_method: PaymentMethodId;
  delivery_instructions?: string | null;
  needs_extra_confirm: boolean;
  expires_in_seconds: number;
}

export interface OrderInvoice {
  invoice_no: string;
  order_id: string;
  status: string;
  issued_at: string;
  seller: { name: string; city: string };
  billed_to: { address?: string | null; phone?: string | null };
  items: Array<{ name: string; quantity: number; unit_price: number; line_total: number }>;
  subtotal: number;
  delivery_fee: number;
  discount_amount: number;
  promo_code?: string | null;
  total: number;
  payment: { method?: string; status?: string };
}

export interface RestaurantReview {
  order_id: string;
  restaurant_rating: number;
  review_text?: string | null;
  photos?: string[];
  created_at: string;
  placed_at: string;
  items: CartItem[];
}

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  cards?: ChatCard[];
  toolCalls?: ToolCallRecord[];
};

export type CardType =
  | 'restaurant_grid'
  | 'food_grid'
  | 'cart_preview'
  | 'order_confirmation'
  | 'order_tracking';

export interface ChatCard {
  type: CardType;
  data: any;
}

export type ToolCallRecord = {
  name: string;
  input: object;
  output: object;
};
