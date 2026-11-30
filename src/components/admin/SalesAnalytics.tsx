import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, Timestamp, where } from 'firebase/firestore';
import { BarChart3 } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { calculateOrderTotal, formatRupees } from '../../lib/validation';
import type { Order } from '../../types';

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function SalesAnalytics() {
  const { configValid, authReady, user, staffRole, menuById } = useFirebase();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!configValid || !db || !authReady || !user || staffRole !== 'owner') return;

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setHours(0, 0, 0, 0);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const q = query(
      collection(db, 'orders'),
      where('createdAt', '>=', Timestamp.fromDate(sevenDaysAgo))
    );

    const unsub = onSnapshot(
      q,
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
          } as Order;
        });
        setOrders(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setError('Unable to load sales analytics.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          showToast('Error loading sales data.', 'error');
        }
      }
    );

    return () => unsub();
  }, [configValid, authReady, user, staffRole, showToast]);

  const analytics = useMemo(() => {
    const todayKey = toDayKey(new Date());
    const paidOrders = orders.filter((o) => o.status === 'paid');

    let todayTotal = 0;
    let todayPaidCount = 0;

    let cashTotal = 0;
    let cashCount = 0;
    let counterTotal = 0;
    let counterCount = 0;
    let otherTotal = 0;
    let otherCount = 0;

    const dayBuckets = new Map<string, { label: string; total: number; count: number }>();
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const key = toDayKey(d);
      const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
      dayBuckets.set(key, { label, total: 0, count: 0 });
    }

    const itemCounts = new Map<string, { name: string; qty: number; revenue: number }>();

    for (const order of paidOrders) {
      const { total, resolvedItems } = calculateOrderTotal(order, menuById);
      const createdDate = order.createdAt ? order.createdAt.toDate() : new Date();
      const key = toDayKey(createdDate);

      if (key === todayKey) {
        todayTotal += total;
        todayPaidCount += 1;
      }

      if (order.payMethod === 'cash') {
        cashTotal += total;
        cashCount += 1;
      } else if (order.payMethod === 'counter') {
        counterTotal += total;
        counterCount += 1;
      } else {
        otherTotal += total;
        otherCount += 1;
      }

      const bucket = dayBuckets.get(key);
      if (bucket) {
        bucket.total += total;
        bucket.count += 1;
      }

      for (const entry of resolvedItems) {
        const existing = itemCounts.get(entry.id) ?? {
          name: entry.name,
          qty: 0,
          revenue: 0,
        };
        existing.qty += entry.qty;
        existing.revenue += entry.subtotal;
        itemCounts.set(entry.id, existing);
      }
    }

    const topItems = Array.from(itemCounts.values())
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 5);

    const chartDays = Array.from(dayBuckets.entries()).map(([key, val]) => ({
      key,
      ...val,
    }));
    const maxDayTotal = Math.max(1, ...chartDays.map((d) => d.total));
    const weekTotal = cashTotal + counterTotal + otherTotal;

    return {
      todayTotal,
      todayPaidCount,
      avgOrderValue: todayPaidCount > 0 ? Math.round(todayTotal / todayPaidCount) : 0,
      topItems,
      chartDays,
      maxDayTotal,
      totalPaidWeek: paidOrders.length,
      weekTotal,
      paymentSplit: [
        { label: 'Cash at table', total: cashTotal, count: cashCount },
        { label: 'Pay at counter', total: counterTotal, count: counterCount },
        { label: 'Settled by staff', total: otherTotal, count: otherCount },
      ],
    };
  }, [orders, menuById]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center text-sm text-red-600 dark:text-red-400">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Today’s Paid Revenue
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
            {formatRupees(analytics.todayTotal)}
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Paid Orders Today
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
            {analytics.todayPaidCount}
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Average Paid Order
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
            {formatRupees(analytics.avgOrderValue)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              7-Day Paid Sales
            </h3>
            <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {analytics.totalPaidWeek} paid orders · {formatRupees(analytics.weekTotal)}
            </span>
          </div>

          <div className="h-52 flex items-end justify-between gap-2 sm:gap-4 pt-6 border-b border-zinc-200 dark:border-zinc-800 pb-2">
            {analytics.chartDays.map((day) => {
              const heightPct = day.total > 0 ? Math.max(8, Math.round((day.total / analytics.maxDayTotal) * 100)) : 4;
              return (
                <div key={day.key} className="flex-1 h-full flex flex-col items-center justify-end gap-2">
                  <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate max-w-full">
                    {day.total > 0 ? formatRupees(day.total) : '₹0'}
                  </span>
                  <div className="w-full max-w-[44px] flex-1 flex items-end">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-lg transition-all ${
                        day.total > 0
                          ? 'bg-amber-600 dark:bg-amber-500'
                          : 'bg-zinc-200 dark:bg-zinc-800'
                      }`}
                    />
                  </div>
                  <span className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Top 5 Selling Items (7d)
          </h3>

          {analytics.topItems.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <BarChart3 className="w-6 h-6 text-zinc-400 mx-auto" />
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Mark completed orders as Paid in the Kitchen screen to see top sellers.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {analytics.topItems.map((item, idx) => (
                <li key={`${item.name}_${idx}`} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {idx + 1}. {item.name}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {item.qty} sold
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-semibold text-zinc-800 dark:text-zinc-200 shrink-0">
                    {formatRupees(item.revenue)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Payment Method Split (7d) */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Payment Method Split (7d Paid Orders)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {analytics.paymentSplit.map((pm) => {
            const pct =
              analytics.weekTotal > 0
                ? Math.round((pm.total / analytics.weekTotal) * 100)
                : 0;
            return (
              <div key={pm.label} className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">{pm.label}</span>
                  <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {pm.count} orders ({pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    style={{ width: `${pct}%` }}
                    className="h-full rounded-full bg-amber-600 dark:bg-amber-500"
                  />
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {formatRupees(pm.total)}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
