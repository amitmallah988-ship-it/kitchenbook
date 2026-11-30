import { useEffect, useState } from 'react';
import { Banknote, Check, Clock, Gift, Receipt, Star, Store } from 'lucide-react';
import {
  calculateOrderTotal,
  estimateOrderPrepMins,
  formatCountdown,
  formatElapsedTime,
  formatRupees,
  sanitizeText,
} from '../../lib/validation';
import type { MenuItem, Order, OrderStatus, PayMethod, RestaurantSettings, Review } from '../../types';

const TRACKER_STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'new', label: 'Order received' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'served', label: 'Served' },
];

function getStepIndex(status: OrderStatus): number {
  if (status === 'paid') return 4;
  return TRACKER_STEPS.findIndex((s) => s.key === status);
}

interface OrderTrackerProps {
  orders: Order[];
  menuById: Map<string, MenuItem>;
  settings: RestaurantSettings;
  myReviewsByOrderId: Map<string, Review>;
  onRequestBill: (orderId: string, method: Exclude<PayMethod, ''>) => Promise<void>;
  onOpenReview: (order: Order) => void;
}

export function OrderTracker({
  orders,
  menuById,
  settings,
  myReviewsByOrderId,
  onRequestBill,
  onOpenReview,
}: OrderTrackerProps) {
  const [billChooserOrderId, setBillChooserOrderId] = useState<string | null>(null);
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick every second while any order is in 'new' or 'preparing' for live prep countdown
  const hasActivePrep = orders.some((o) => o.status === 'new' || o.status === 'preparing');
  useEffect(() => {
    if (!hasActivePrep) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActivePrep]);

  if (orders.length === 0) return null;

  const handleChooseMethod = async (orderId: string, method: Exclude<PayMethod, ''>) => {
    setRequestingId(orderId);
    try {
      await onRequestBill(orderId, method);
      setBillChooserOrderId(null);
    } finally {
      setRequestingId(null);
    }
  };

  return (
    <section id="session-orders" aria-label="Your Session Orders" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          Your Orders ({orders.length})
        </h2>
        {settings.prepTime && (
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Est. {settings.prepTime}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {orders.map((order) => {
          const { total, resolvedItems } = calculateOrderTotal(order, menuById);
          const stepIndex = getStepIndex(order.status);
          const createdDate = order.createdAt ? order.createdAt.toDate() : null;
          const cleanNote = order.note ? sanitizeText(order.note, 200) : '';
          const prepMins = estimateOrderPrepMins(order, menuById, settings);
          const review = myReviewsByOrderId.get(order.id);

          let remainingPrepMs = 0;
          if (createdDate && (order.status === 'new' || order.status === 'preparing')) {
            remainingPrepMs = createdDate.getTime() + prepMins * 60_000 - nowMs;
          }

          return (
            <article
              key={order.id}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2">
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    Order #{order.id.slice(-4).toUpperCase()}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatElapsedTime(createdDate, nowMs)}</span>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    order.status === 'paid' || order.status === 'served'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : order.status === 'ready'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {order.status === 'paid'
                    ? 'Paid'
                    : TRACKER_STEPS[Math.max(0, stepIndex)]?.label ?? 'Order received'}
                </span>
              </div>

              {/* Live Prep Countdown */}
              {(order.status === 'new' || order.status === 'preparing') && createdDate && (
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 px-3 py-2 flex items-center justify-between text-xs">
                  <span className="text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    {remainingPrepMs > 0 ? 'Estimated time remaining' : 'Finishing up in kitchen'}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-amber-800 dark:text-amber-300">
                    {remainingPrepMs > 0 ? formatCountdown(remainingPrepMs) : 'Any moment'}
                  </span>
                </div>
              )}

              {/* Realtime Step Tracker */}
              <div
                className="grid grid-cols-4 gap-1.5"
                role="progressbar"
                aria-valuenow={Math.min(4, stepIndex + 1)}
                aria-valuemax={4}
              >
                {TRACKER_STEPS.map((step, idx) => {
                  const completed = idx <= stepIndex;
                  const active = idx === stepIndex && order.status !== 'paid';
                  return (
                    <div key={step.key} className="space-y-1.5">
                      <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            completed ? 'w-full bg-amber-600 dark:bg-amber-500' : 'w-0'
                          } ${active ? 'opacity-90' : ''}`}
                        />
                      </div>
                      <div
                        className={`text-[11px] flex items-center gap-1 leading-tight ${
                          active
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : completed
                            ? 'font-medium text-zinc-800 dark:text-zinc-200'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {completed && <Check className="w-3 h-3 shrink-0" />}
                        <span className="truncate">{step.label}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Item-wise Bill Summary */}
              <div className="border-t border-zinc-100 dark:border-zinc-800 pt-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                  Bill Summary
                </div>
                <ul className="space-y-1.5 text-sm">
                  {resolvedItems.map((entry, idx) => (
                    <li key={`${entry.id}_${idx}`} className="flex items-center justify-between gap-2">
                      <span className="text-zinc-800 dark:text-zinc-200 truncate">
                        <span className="font-mono tabular-nums font-semibold mr-1.5">
                          {entry.qty}×
                        </span>
                        {entry.name}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-zinc-600 dark:text-zinc-400 shrink-0">
                        {entry.missing ? '—' : formatRupees(entry.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {cleanNote && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800 rounded-xl px-3 py-2">
                  Note: {cleanNote}
                </p>
              )}

              {/* Footer total + Bill Request + Review / Coupon */}
              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Total</span>
                  <span className="text-base font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {formatRupees(total)}
                  </span>
                </div>

                {order.status === 'paid' ? (
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <Check className="w-4 h-4" />
                    Settled ({order.payMethod === 'counter' ? 'Paid at counter' : 'Cash at table'})
                  </div>
                ) : order.billRequested ? (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 px-3 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <Receipt className="w-4 h-4 shrink-0" />
                    <span>
                      Bill requested, staff is coming ·{' '}
                      {order.payMethod === 'cash' ? 'Cash at table' : 'Pay at counter'}
                    </span>
                  </div>
                ) : billChooserOrderId === order.id ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      How would you like to settle the bill?
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={requestingId === order.id}
                        onClick={() => handleChooseMethod(order.id, 'cash')}
                        className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-xs font-medium text-zinc-900 dark:text-zinc-100 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Banknote className="w-4 h-4 text-amber-600" />
                        Cash at table
                      </button>
                      <button
                        type="button"
                        disabled={requestingId === order.id}
                        onClick={() => handleChooseMethod(order.id, 'counter')}
                        className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-xs font-medium text-zinc-900 dark:text-zinc-100 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Store className="w-4 h-4 text-amber-600" />
                        Pay at counter
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setBillChooserOrderId(order.id)}
                    className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Receipt className="w-4 h-4" />
                    Request Bill
                  </button>
                )}

                {/* Rating CTA or Submitted Complimentary Code */}
                {(order.status === 'served' || order.status === 'paid') && (
                  review ? (
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-medium">
                        <Gift className="w-3.5 h-3.5 shrink-0" />
                        Complimentary code
                      </span>
                      <span className="font-mono font-bold text-emerald-900 dark:text-emerald-200">
                        {review.couponCode}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenReview(order)}
                      className="w-full min-h-[42px] rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity"
                    >
                      <Star className="w-3.5 h-3.5 text-amber-400 dark:text-amber-600 fill-current" />
                      Rate this meal
                    </button>
                  )
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
