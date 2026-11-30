import { useEffect } from 'react';
import { CheckCircle2, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { VegMark } from '../VegMark';
import { formatCountdown, formatRupees, LIMITS } from '../../lib/validation';
import type { CartEntry, MenuItem } from '../../types';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  tableId: string;
  entries: CartEntry[];
  note: string;
  onNoteChange: (val: string) => void;
  onIncrement: (item: MenuItem) => void;
  onDecrement: (item: MenuItem) => void;
  onRemove: (itemId: string) => void;
  onPlaceOrder: () => Promise<void>;
  submitting: boolean;
  orderSuccess: boolean;
  cooldownRemainingMs: number;
}

export function CartDrawer({
  open,
  onClose,
  tableId,
  entries,
  note,
  onNoteChange,
  onIncrement,
  onDecrement,
  onRemove,
  onPlaceOrder,
  submitting,
  orderSuccess,
  cooldownRemainingMs,
}: CartDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const totalCount = entries.reduce((sum, e) => sum + e.qty, 0);
  const totalAmount = entries.reduce((sum, e) => sum + e.item.price * e.qty, 0);
  const inCooldown = cooldownRemainingMs > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-label="Your Order Cart"
        className="relative z-10 w-full md:max-w-lg max-h-[88vh] flex flex-col bg-white dark:bg-zinc-900 border-t md:border border-zinc-200 dark:border-zinc-800 rounded-t-3xl md:rounded-2xl shadow-2xl animate-slide-up"
      >
        <div className="md:hidden w-10 h-1.5 bg-zinc-300 dark:bg-zinc-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Your Order
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Table {tableId} · {totalCount} {totalCount === 1 ? 'item' : 'items'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {orderSuccess ? (
          <div className="py-14 px-6 text-center space-y-3 animate-fade-in">
            <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              Order Sent to Kitchen
            </h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Track live preparation progress right on this page.
            </p>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {entries.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mx-auto text-zinc-400">
                    <ShoppingBag className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Your cart is empty
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Add dishes from the menu to place your order.
                  </p>
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {entries.map(({ item, qty, itemNote }) => (
                      <li key={item.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <VegMark isVeg={item.isVeg} />
                            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {item.name}
                            </span>
                          </div>
                          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-0.5 pl-5">
                            {formatRupees(item.price)} × {qty} = {formatRupees(item.price * qty)}
                          </div>
                          {itemNote && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400 pl-5 mt-0.5 truncate">
                              Note: {itemNote}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800">
                            <button
                              type="button"
                              onClick={() => onDecrement(item)}
                              aria-label={`Decrease ${item.name}`}
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700 rounded-l-lg"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-7 text-center font-mono tabular-nums text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => onIncrement(item)}
                              disabled={qty >= LIMITS.ITEM_QTY_MAX}
                              aria-label={`Increase ${item.name}`}
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-700 disabled:opacity-40 rounded-r-lg"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onRemove(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="space-y-1.5 pt-1">
                    <label
                      htmlFor="order-note"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Kitchen note (optional)
                    </label>
                    <textarea
                      id="order-note"
                      rows={2}
                      maxLength={LIMITS.NOTE_MAX}
                      value={note}
                      onChange={(e) => onNoteChange(e.target.value)}
                      placeholder="e.g. Less spicy, serve starters first"
                      className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <div className="text-[11px] text-zinc-400 text-right font-mono tabular-nums">
                      {note.length}/{LIMITS.NOTE_MAX}
                    </div>
                  </div>

                  {/* Bill Summary */}
                  <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1.5 text-xs">
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                      <span>Items ({totalCount})</span>
                      <span className="font-mono tabular-nums">{formatRupees(totalAmount)}</span>
                    </div>
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                      <span>Payment</span>
                      <span>Settle at table or counter after meal</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-zinc-900 dark:text-zinc-100 pt-1.5 border-t border-zinc-200 dark:border-zinc-800">
                      <span>Estimated Total</span>
                      <span className="font-mono tabular-nums">{formatRupees(totalAmount)}</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {entries.length > 0 && (
              <div className="p-5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 rounded-b-2xl">
                <button
                  type="button"
                  onClick={onPlaceOrder}
                  disabled={submitting || inCooldown}
                  className="w-full min-h-[48px] rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-[0.99] disabled:bg-zinc-300 dark:disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {submitting
                    ? 'Sending to Kitchen...'
                    : inCooldown
                    ? `Next order available in ${formatCountdown(cooldownRemainingMs)}`
                    : `Place Order · ${formatRupees(totalAmount)}`}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
