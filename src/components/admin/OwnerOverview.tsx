import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, Timestamp, where } from 'firebase/firestore';
import { AlertTriangle, BellRing, IndianRupee, Receipt, Star, TrendingUp } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { calculateOrderTotal, formatRupees } from '../../lib/validation';
import type { Order, WaiterCall } from '../../types';

export function OwnerOverview() {
  const { configValid, authReady, user, staffRole, menuById, publicReviews } = useFirebase();
  const { showToast } = useToast();

  const [todayOrders, setTodayOrders] = useState<Order[]>([]);
  const [pendingCalls, setPendingCalls] = useState<WaiterCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!configValid || !db || !authReady || !user || staffRole !== 'owner') return;

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const ordersQuery = query(
      collection(db, 'orders'),
      where('createdAt', '>=', Timestamp.fromDate(startOfToday))
    );
    const unsubOrders = onSnapshot(
      ordersQuery,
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
        setTodayOrders(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setError('Unable to load today’s live sales and orders.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          showToast('Unable to load overview order metrics.', 'error');
        }
      }
    );

    const callsQuery = query(collection(db, 'calls'), where('done', '==', false));
    const unsubCalls = onSnapshot(
      callsQuery,
      (snap) => {
        setPendingCalls(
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
          showToast('Unable to load pending waiter calls.', 'error');
        }
      }
    );

    return () => {
      unsubOrders();
      unsubCalls();
    };
  }, [configValid, authReady, user, staffRole, showToast]);

  const metrics = useMemo(() => {
    const paidOrders = todayOrders.filter((o) => o.status === 'paid');
    const todaySales = paidOrders.reduce(
      (sum, o) => sum + calculateOrderTotal(o, menuById).total,
      0
    );
    const avgOrder = paidOrders.length > 0 ? Math.round(todaySales / paidOrders.length) : 0;
    const avgRating =
      publicReviews.length > 0
        ? publicReviews.reduce((s, r) => s + r.rating, 0) / publicReviews.length
        : 0;

    return {
      todaySales,
      totalOrdersCount: todayOrders.length,
      paidOrdersCount: paidOrders.length,
      avgOrder,
      avgRating,
      reviewCount: publicReviews.length,
      pendingCallsCount: pendingCalls.length,
    };
  }, [todayOrders, menuById, publicReviews, pendingCalls]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  const cards = [
    {
      label: "Today's Paid Sales",
      value: formatRupees(metrics.todaySales),
      sub: `${metrics.paidOrdersCount} paid orders`,
      icon: IndianRupee,
    },
    {
      label: "Today's Orders",
      value: String(metrics.totalOrdersCount),
      sub: `${todayOrders.filter((o) => o.status !== 'paid').length} active`,
      icon: Receipt,
    },
    {
      label: 'Avg Order Value',
      value: formatRupees(metrics.avgOrder),
      sub: 'Across paid orders',
      icon: TrendingUp,
    },
    {
      label: 'Average Rating',
      value: metrics.reviewCount > 0 ? `${metrics.avgRating.toFixed(1)} ★` : '—',
      sub: `${metrics.reviewCount} visible reviews`,
      icon: Star,
    },
    {
      label: 'Pending Waiter Calls',
      value: String(metrics.pendingCallsCount),
      sub: metrics.pendingCallsCount > 0 ? 'Needs attention' : 'All clear',
      icon: BellRing,
      alert: metrics.pendingCallsCount > 0,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`bg-white dark:bg-zinc-900 border rounded-2xl p-5 space-y-2 ${
                card.alert
                  ? 'border-amber-400 dark:border-amber-700'
                  : 'border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <span>{card.label}</span>
                <Icon className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {card.value}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">{card.sub}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
