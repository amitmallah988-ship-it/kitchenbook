import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { Printer } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { calculateOrderTotal, formatRupees } from '../../lib/validation';
import type { Order, Review, ReviewTag, WaiterCall } from '../../types';

function toLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function DailyReport() {
  const { configValid, authReady, user, staffRole, menuById, settings } = useFirebase();
  const { showToast } = useToast();

  const [selectedDate, setSelectedDate] = useState(() => toLocalYmd(new Date()));
  const [orders, setOrders] = useState<Order[]>([]);
  const [calls, setCalls] = useState<WaiterCall[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!configValid || !db || !authReady || !user || staffRole !== 'owner') return;

    const unsubOrders = onSnapshot(
      collection(db, 'orders'),
      (snap) => {
        setOrders(
          snap.docs.map((d) => {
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
          })
        );
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          showToast('Error loading report data.', 'error');
        }
      }
    );

    const unsubCalls = onSnapshot(
      collection(db, 'calls'),
      (snap) => {
        setCalls(
          snap.docs.map((d) => ({
            id: d.id,
            tableId: String(d.data().tableId ?? ''),
            done: Boolean(d.data().done),
            createdAt: d.data().createdAt ?? null,
          }))
        );
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'calls');
        } catch {
          showToast('Error loading waiter call logs.', 'error');
        }
      }
    );

    const unsubReviews = onSnapshot(
      collection(db, 'reviews'),
      (snap) => {
        setReviews(
          snap.docs.map((d) => {
            const data = d.data();
            return {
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
            };
          })
        );
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'reviews');
        } catch {
          showToast('Error loading review metrics.', 'error');
        }
      }
    );

    return () => {
      unsubOrders();
      unsubCalls();
      unsubReviews();
    };
  }, [configValid, authReady, user, staffRole, showToast]);

  const report = useMemo(() => {
    const dayOrders = orders.filter((o) => {
      if (!o.createdAt) return false;
      return toLocalYmd(o.createdAt.toDate()) === selectedDate;
    });
    const paidOrders = dayOrders.filter((o) => o.status === 'paid');

    let totalSales = 0;
    let cashSales = 0;
    let counterSales = 0;
    let otherSales = 0;
    const itemMap = new Map<string, { name: string; qty: number; revenue: number }>();

    for (const order of paidOrders) {
      const { total, resolvedItems } = calculateOrderTotal(order, menuById);
      totalSales += total;
      if (order.payMethod === 'cash') cashSales += total;
      else if (order.payMethod === 'counter') counterSales += total;
      else otherSales += total;

      for (const item of resolvedItems) {
        const prev = itemMap.get(item.id) ?? { name: item.name, qty: 0, revenue: 0 };
        prev.qty += item.qty;
        prev.revenue += item.subtotal;
        itemMap.set(item.id, prev);
      }
    }

    const topItems = Array.from(itemMap.values())
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 5);

    const dayCalls = calls.filter(
      (c) => c.createdAt && toLocalYmd(c.createdAt.toDate()) === selectedDate
    );

    const dayReviews = reviews.filter(
      (r) => r.createdAt && toLocalYmd(r.createdAt.toDate()) === selectedDate
    );
    const avgRating =
      dayReviews.length > 0
        ? dayReviews.reduce((sum, r) => sum + r.rating, 0) / dayReviews.length
        : 0;

    return {
      totalOrders: dayOrders.length,
      paidOrdersCount: paidOrders.length,
      totalSales,
      avgOrderValue: paidOrders.length > 0 ? Math.round(totalSales / paidOrders.length) : 0,
      cashSales,
      counterSales,
      otherSales,
      topItems,
      waiterCallsCount: dayCalls.length,
      reviewsCount: dayReviews.length,
      avgRating,
    };
  }, [orders, calls, reviews, menuById, selectedDate]);

  if (loading) {
    return (
      <div className="h-72 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse" />
    );
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="print-hide flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <label htmlFor="report-date" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Report Date
          </label>
          <input
            id="report-date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono"
          />
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[42px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
        >
          <Printer className="w-4 h-4" />
          Print / Save as PDF
        </button>
      </div>

      {/* Printable Report Sheet */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-4">
          <div>
            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
              {settings.name ? `${settings.name} — Daily Summary Report` : 'Daily Summary Report'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Generated for {selectedDate}
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
            Printed {new Date().toLocaleTimeString('en-IN')}
          </span>
        </div>

        {/* Summary Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="text-xs text-zinc-500">Paid Sales</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-1">
              {formatRupees(report.totalSales)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="text-xs text-zinc-500">Orders</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-1">
              {report.totalOrders} ({report.paidOrdersCount} paid)
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="text-xs text-zinc-500">Avg Order</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-1">
              {formatRupees(report.avgOrderValue)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="text-xs text-zinc-500">Avg Rating</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-1">
              {report.reviewsCount > 0 ? `${report.avgRating.toFixed(1)}★ (${report.reviewsCount})` : '—'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="text-xs text-zinc-500">Waiter Calls</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-1">
              {report.waiterCallsCount}
            </div>
          </div>
        </div>

        {/* Top Items & Payment Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Top Items Sold
            </h3>
            {report.topItems.length === 0 ? (
              <p className="text-xs text-zinc-500">No paid orders recorded on this date.</p>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
                {report.topItems.map((it, idx) => (
                  <li key={`${it.name}_${idx}`} className="py-2 flex items-center justify-between">
                    <span>
                      {idx + 1}. {it.name} ({it.qty})
                    </span>
                    <span className="font-mono tabular-nums font-semibold">
                      {formatRupees(it.revenue)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Settlement Split
            </h3>
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
              <li className="py-2 flex justify-between">
                <span>Cash at table</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatRupees(report.cashSales)}
                </span>
              </li>
              <li className="py-2 flex justify-between">
                <span>Pay at counter</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatRupees(report.counterSales)}
                </span>
              </li>
              <li className="py-2 flex justify-between">
                <span>Direct staff settlement</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatRupees(report.otherSales)}
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
