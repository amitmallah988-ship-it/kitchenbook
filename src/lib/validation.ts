import type { MenuItem, Order, RestaurantSettings, SpiceLevel } from '../types';

// Validation constants synchronized with firebase-blueprint.json and firestore.rules
export const LIMITS = {
  TABLE_ID_MAX: 16,
  TABLE_ID_REGEX: /^[a-zA-Z0-9_-]{1,16}$/,
  NOTE_MAX: 200,
  ORDER_ITEMS_MIN: 1,
  ORDER_ITEMS_MAX: 30,
  ITEM_QTY_MIN: 1,
  ITEM_QTY_MAX: 20,
  MENU_NAME_MAX: 80,
  MENU_CATEGORY_MAX: 40,
  MENU_DESC_MAX: 300,
  MENU_PRICE_MAX: 100000,
  IMAGE_URL_MAX: 500,
  ALLERGENS_MAX: 150,
  SETTINGS_NAME_MAX: 80,
  TAGLINE_MAX: 120,
  WIFI_MAX: 60,
  REVIEW_LINK_MAX: 300,
  PREP_TIME_MAX: 40,
  COMPLIMENTARY_OFFER_MAX: 160,
  REVIEW_COMMENT_MAX: 300,
  TABLE_COUNT_MIN: 1,
  TABLE_COUNT_MAX: 60,
  ORDER_COOLDOWN_MS: 60_000,
  WAITER_CALL_COOLDOWN_MS: 120_000,
} as const;

/**
 * Strips HTML tags and control characters from user-supplied text before storage or display.
 */
export function sanitizeText(raw: string, maxLen: number): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim();
  return cleaned.slice(0, maxLen);
}

/**
 * Validates that a URL is safe to open (http/https).
 */
export function getSafeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getSafeImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  return getSafeExternalUrl(trimmed);
}

export function parseTableParam(search: string): string | null {
  const params = new URLSearchParams(search);
  const raw = params.get('table')?.trim() ?? '';
  if (!LIMITS.TABLE_ID_REGEX.test(raw)) {
    return null;
  }
  return raw;
}

export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatSpiceLabel(spice: SpiceLevel): string {
  if (spice === 'mild') return 'Mild';
  if (spice === 'medium') return 'Medium spice';
  if (spice === 'hot') return 'Spicy';
  return '';
}

/**
 * Calculates order total dynamically from current menu prices.
 * Orders never store prices or totals in Firestore.
 */
export function calculateOrderTotal(
  order: Pick<Order, 'items'>,
  menuById: Map<string, MenuItem>
): {
  total: number;
  resolvedItems: {
    id: string;
    name: string;
    qty: number;
    unitPrice: number;
    subtotal: number;
    isVeg?: boolean;
    prepMins?: number;
    missing: boolean;
  }[];
} {
  let total = 0;
  const resolvedItems = order.items.map((entry) => {
    const menuItem = menuById.get(entry.id);
    if (!menuItem) {
      return {
        id: entry.id,
        name: 'Item removed from menu',
        qty: entry.qty,
        unitPrice: 0,
        subtotal: 0,
        missing: true,
      };
    }
    const subtotal = menuItem.price * entry.qty;
    total += subtotal;
    return {
      id: entry.id,
      name: menuItem.name,
      qty: entry.qty,
      unitPrice: menuItem.price,
      subtotal,
      isVeg: menuItem.isVeg,
      prepMins: menuItem.prepMins,
      missing: false,
    };
  });
  return { total, resolvedItems };
}

/**
 * Determines estimated preparation minutes for an order using per-item prep times or settings fallback.
 */
export function estimateOrderPrepMins(
  order: Pick<Order, 'items'>,
  menuById: Map<string, MenuItem>,
  settings: RestaurantSettings
): number {
  let maxItemPrep = 0;
  for (const entry of order.items) {
    const item = menuById.get(entry.id);
    if (item && item.prepMins > 0) {
      maxItemPrep = Math.max(maxItemPrep, item.prepMins);
    }
  }
  if (maxItemPrep > 0) return maxItemPrep;
  if (settings.prepMinsDefault > 0) return settings.prepMinsDefault;

  const match = settings.prepTime.match(/\d+/g);
  if (match && match.length > 0) {
    const nums = match.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length > 0) return Math.max(...nums);
  }
  return 18;
}

export function generateCouponCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `MINT-${suffix}`;
}

export function formatElapsedTime(date: Date | null, nowMs: number = Date.now()): string {
  if (!date) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - date.getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ${diffMin % 60}m ago`;
}

export function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getRemainingCooldown(storageKey: string, durationMs: number): number {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return 0;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return 0;
    const remaining = ts + durationMs - Date.now();
    return remaining > 0 ? remaining : 0;
  } catch {
    return 0;
  }
}

export function recordCooldownTimestamp(storageKey: string): void {
  try {
    localStorage.setItem(storageKey, String(Date.now()));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}
