import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { Gift, Receipt } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { calculateOrderTotal, formatRupees, sanitizeText } from '../../lib/validation';
import type { Order, OrderStatus, Review, ReviewTag } from '../../types';

type DatePreset = 'today' | '7d' | '30d' | 'all' | 'custom';

export function OrdersHistory() {
  const { configValid, authReady, user, staffRole, menuById } = useFirebase();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [reviewsByOrderId, setReviewsByOrderId] = useState<Map<string, Review>>(new Map());
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('7d');
  const [customDate, setCustomDate] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    if (!configValid || !db || !authReady || !user || staffRole !== 'owner') return;

    const unsubOrders = onSnapshot(
      collection(db, 'orders'),
      (snap) => {
        const list: Order[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            tableId: String(data.tableId ?? ''),
            uid: String(data.uid ?? ''),
            items: Array.isArray(data.items)
              ? data.items.map((entry: { id?: unknown; qty?: unknown }) => ({
                  id: String(entry.id ?? ''),
                  qty: Number(entry.qty ?? 0),
                }))
              : [],
            note: String(data.note ?? ''),
            status: data.status ?? 'new',
            payMethod: data.payMethod ?? '',
            billRequested: Boolean(data.billRequested),
            createdAt: data.createdAt ?? null,
          };
        });
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setOrders(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          showToast('Unable to load order history.', 'error');
        }
      }
    );

    const unsubReviews = onSnapshot(
      collection(db, 'reviews'),
      (snap) => {
        const map = new Map<string, Review>();
        for (const d of snap.docs) {
          const data = d.data();
          map.set(String(data.orderId ?? d.id), {
            id: d.id,
            orderId: String(data.orderId ?? d.id),
            uid: String(data.uid ?? ''),
            tableId: String(data.tableId ?? ''),
            rating: Number(data.rating ?? 5),
            tags: Array.isArray(data.tags) ? (data.tags as ReviewTag[]) : [],
            comment: String(data.comment ?? ''),
            couponCode: String(data.couponCode ?? ''),
            hidden: Boolean(data.hidden),
            createdAt: data.createdAt ?? null,
          });
        }
        setReviewsByOrderId(map);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'reviews');
        } catch {
          showToast('Unable to load guest feedback for order history.', 'error');
        }
      }
    );

    return () => {
      unsubOrders();
      unsubReviews();
    };
  }, [configValid, authReady, user, staffRole, showToast]);

  const filteredOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysMs = startOfToday - 6 * 86_400_000;
    const thirtyDaysMs = startOfToday - 29 * 86_400_000;

    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      const ms = order.createdAt ? order.createdAt.toMillis() : 0;
      if (datePreset === 'today') return ms >= startOfToday;
      if (datePreset === '7d') return ms >= sevenDaysMs;
      if (datePreset === '30d') return ms >= thirtyDaysMs;
      if (datePreset === 'custom' && customDate) {
        const d = order.createdAt ? order.createdAt.toDate() : null;
        if (!d) return false;
        const localStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
          d.getDate()
        ).padStart(2, '0')}`;
        return localStr === customDate;
      }
      return true;
    });
  }, [orders, statusFilter, datePreset, customDate]);

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Date range filter"
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePreset)}
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-medium"
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="all">All time</option>
            <option value="custom">Specific date</option>
          </select>

          {datePreset === 'custom' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono"
            />
          )}

          <select
            aria-label="Status filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as OrderStatus | 'all')}
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-medium"
          >
            <option value="all">All statuses</option>
            <option value="new">New</option>
            <option value="preparing">Preparing</option>
            <option value="ready">Ready</option>
            <option value="served">Served</option>
            <option value="paid">Paid</option>
          </select>
        </div>

        <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
          {filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'}
        </span>
      </div>

      {/* History List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse"
            />
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-2">
          <Receipt className="w-7 h-7 text-zinc-400 mx-auto" />
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No orders match these filters
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
          {filteredOrders.map((order) => {
            const { total, resolvedItems } = calculateOrderTotal(order, menuById);
            const createdDate = order.createdAt ? order.createdAt.toDate() : null;
            const review = reviewsByOrderId.get(order.id);
            const cleanNote = order.note ? sanitizeText(order.note, 200) : '';

            return (
              <div key={order.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                      Table {order.tableId}
                    </span>
                    <span className="font-mono text-xs text-zinc-500">
                      #{order.id.slice(-4).toUpperCase()}
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      · {createdDate ? createdDate.toLocaleString('en-IN') : '—'}
                    </span>
                  </div>

                  <div className="text-xs text-zinc-700 dark:text-zinc-300">
                    {resolvedItems.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                  </div>

                  {cleanNote && (
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      Note: {cleanNote}
                    </div>
                  )}

                  {review?.couponCode && (
                    <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      <Gift className="w-3.5 h-3.5" />
                      Rated {review.rating}★ · Coupon{' '}
                      <span className="font-mono font-bold">{review.couponCode}</span>
                    </div>
                  )}
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                  <span className="font-mono tabular-nums font-bold text-sm text-zinc-900 dark:text-zinc-100">
                    {formatRupees(total)}
                  </span>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 capitalize">
                    {order.status}
                    {order.payMethod ? ` · ${order.payMethod}` : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
