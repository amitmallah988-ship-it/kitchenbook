import type { Timestamp } from 'firebase/firestore';

export type StaffRole = 'owner' | 'kitchen';

export interface StaffDoc {
  role: StaffRole;
}

export type SpiceLevel = '' | 'mild' | 'medium' | 'hot';

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  description: string;
  isVeg: boolean;
  available: boolean;
  imageUrl: string;
  spiceLevel: SpiceLevel;
  bestseller: boolean;
  prepMins: number;
  allergens: string;
}

export type OrderStatus = 'new' | 'preparing' | 'ready' | 'served' | 'paid';

export type PayMethod = '' | 'cash' | 'counter';

export interface OrderItemEntry {
  id: string;
  qty: number;
}

export interface Order {
  id: string;
  tableId: string;
  uid: string;
  items: OrderItemEntry[];
  note: string;
  status: OrderStatus;
  payMethod: PayMethod;
  billRequested: boolean;
  createdAt: Timestamp | null;
}

export interface WaiterCall {
  id: string;
  tableId: string;
  done: boolean;
  createdAt: Timestamp | null;
}

export const REVIEW_TAGS = [
  'Tasty food',
  'Fast service',
  'Great ambience',
  'Value for money',
  'Needs improvement',
] as const;

export type ReviewTag = (typeof REVIEW_TAGS)[number];

export interface Review {
  id: string;
  orderId: string;
  uid: string;
  tableId: string;
  rating: number;
  tags: ReviewTag[];
  comment: string;
  couponCode: string;
  hidden: boolean;
  createdAt: Timestamp | null;
}

export interface RestaurantSettings {
  name: string;
  tagline: string;
  logoUrl: string;
  wifiName: string;
  wifiPass: string;
  reviewLink: string;
  prepTime: string;
  prepMinsDefault: number;
  complimentaryOffer: string;
  tableCount: number;
}

export interface CartEntry {
  item: MenuItem;
  qty: number;
  itemNote?: string;
}
