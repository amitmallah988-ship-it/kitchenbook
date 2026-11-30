import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  BellRing,
  Check,
  Clock,
  Gift,
  Receipt,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { playOrderChime, unlockKitchenAudio } from '../../lib/sound';
import {
  calculateOrderTotal,
  estimateOrderPrepMins,
  formatElapsedTime,
  formatRupees,
  sanitizeText,
} from '../../lib/validation';
import type { Order, OrderStatus, Review, ReviewTag, WaiterCall } from '../../types';

const STATUS_BUTTONS: { value: OrderStatus; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready', label: 'Ready' },
  { value: 'served', label: 'Served' },
  { value: 'paid', label: 'Paid' },
];

type KitchenFilter = 'new' | 'preparing' | 'ready' | 'all';

function getStatusAccentClasses(status: OrderStatus): string {
  switch (status) {
    case 'new':
      return 'bg-amber-600 text-white';
    case 'preparing':
      return 'bg-sky-600 text-white';
    case 'ready':
      return 'bg-emerald-600 text-white';
    case 'served':
      return 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900';
    case 'paid':
      return 'bg-emerald-700 text-white';
  }
}

function getCardHeaderColor(status: OrderStatus): string {
  switch (status) {
    case 'new':
      return 'text-amber-600 dark:text-amber-400';
    case 'preparing':
      return 'text-sky-600 dark:text-sky-400';
    case 'ready':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'served':
      return 'text-zinc-700 dark:text-zinc-300';
    case 'paid':
      return 'text-emerald-700 dark:text-emerald-400';
  }
}

interface KitchenViewProps {
  isOwnerView?: boolean;
}

export function KitchenView({ isOwnerView = false }: KitchenViewProps) {
  const { configValid, authReady, user, staffRole, menuById, settings } = useFirebase();
  const { showToast } = useToast();
  const showOwnerExtras = Boolean(isOwnerView && staffRole === 'owner');

  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const [calls, setCalls] = useState<WaiterCall[]>([]);
  const [reviewsByOrderId, setReviewsByOrderId] = useState<Map<string, Review>>(new Map());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [filterMode, setFilterMode] = useState<KitchenFilter>('all');
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [resolvingCallId, setResolvingCallId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isInitialOrdersLoadRef = useRef(true);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());

  // Tick elapsed timers every 10 seconds
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  // Subscribe to today's orders
  useEffect(() => {
    if (!configValid || !db || !authReady || !user || !staffRole) return;

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayTs = Timestamp.fromDate(startOfToday);

    const q = query(collection(db, 'orders'), where('createdAt', '>=', todayTs));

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

        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tB - tA;
        });

        // Detect genuinely new arrivals after initial snapshot
        if (isInitialOrdersLoadRef.current) {
          knownOrderIdsRef.current = new Set(list.map((o) => o.id));
          isInitialOrdersLoadRef.current = false;
        } else {
          const freshIds: string[] = [];
          for (const o of list) {
            if (!knownOrderIdsRef.current.has(o.id)) {
              knownOrderIdsRef.current.add(o.id);
              if (o.status === 'new') {
                freshIds.push(o.id);
              }
            }
          }
          if (freshIds.length > 0) {
            if (soundEnabled) {
              playOrderChime();
            }
            setHighlightedIds((prev) => {
              const next = new Set(prev);
              freshIds.forEach((id) => next.add(id));
              return next;
            });
            window.setTimeout(() => {
              setHighlightedIds((prev) => {
                const next = new Set(prev);
                freshIds.forEach((id) => next.delete(id));
                return next;
              });
            }, 6000);
          }
        }

        setOrders(list);
        setOrdersError(null);
        setOrdersLoading(false);
      },
      (err) => {
        setOrdersLoading(false);
        setOrdersError('Failed to load live orders.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          showToast('Permission or network error loading kitchen orders.', 'error');
        }
      }
    );

    return () => unsub();
  }, [configValid, authReady, user, staffRole, soundEnabled, showToast]);

  // Subscribe to unresolved waiter calls
  useEffect(() => {
    if (!configValid || !db || !authReady || !user || !staffRole) return;

    const q = query(collection(db, 'calls'), where('done', '==', false));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: WaiterCall[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            tableId: String(data.tableId ?? ''),
            done: Boolean(data.done),
            createdAt: data.createdAt ?? null,
          };
        });
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tA - tB;
        });
        setCalls(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'calls');
        } catch {
          showToast('Unable to listen for waiter calls.', 'error');
        }
      }
    );

    return () => unsub();
  }, [configValid, authReady, user, staffRole, showToast]);

  // Subscribe to reviews only in owner view so owners see complimentary coupon codes on live orders
  useEffect(() => {
    if (!configValid || !db || !authReady || !user || !showOwnerExtras) {
      setReviewsByOrderId(new Map());
      return;
    }

    const unsub = onSnapshot(
      collection(db, 'reviews'),
      (snap) => {
        const map = new Map<string, Review>();
        for (const d of snap.docs) {
          const data = d.data();
          const review: Review = {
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
          map.set(review.orderId, review);
        }
        setReviewsByOrderId(map);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'reviews');
        } catch {
          showToast('Unable to load guest review coupons.', 'error');
        }
      }
    );

    return () => unsub();
  }, [configValid, authReady, user, showOwnerExtras, showToast]);

  const counts = useMemo(() => {
    return {
      new: orders.filter((o) => o.status === 'new').length,
      preparing: orders.filter((o) => o.status === 'preparing').length,
      ready: orders.filter((o) => o.status === 'ready').length,
      all: orders.length,
    };
  }, [orders]);

  const visibleOrders = useMemo(() => {
    if (filterMode === 'all') return orders;
    return orders.filter((o) => o.status === filterMode);
  }, [orders, filterMode]);

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    unlockKitchenAudio();
    setUpdatingOrderId(orderId);
    try {
      await updateDoc(doc(db, 'orders', orderId), { status: nextStatus });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
      } catch {
        showToast('Failed to update order status.', 'error');
      }
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleMarkCallDone = async (callId: string) => {
    unlockKitchenAudio();
    setResolvingCallId(callId);
    try {
      await updateDoc(doc(db, 'calls', callId), { done: true });
      showToast('Waiter request cleared.', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `calls/${callId}`);
      } catch {
        showToast('Failed to clear waiter call.', 'error');
      }
    } finally {
      setResolvingCallId(null);
    }
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      unlockKitchenAudio();
      playOrderChime();
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Tabs + Sound Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-x-auto no-scrollbar">
          {(
            [
              { key: 'new', label: `New (${counts.new})` },
              { key: 'preparing', label: `Preparing (${counts.preparing})` },
              { key: 'ready', label: `Ready (${counts.ready})` },
              { key: 'all', label: `All today (${counts.all})` },
            ] as { key: KitchenFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterMode(tab.key)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                filterMode === tab.key
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={toggleSound}
          className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
            soundEnabled
              ? 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
              : 'bg-zinc-100 dark:bg-zinc-900/50 border-zinc-200 dark:border-zinc-800 text-zinc-500'
          }`}
        >
          {soundEnabled ? (
            <Volume2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          ) : (
            <VolumeX className="w-4 h-4" />
          )}
          {soundEnabled ? 'Sound On' : 'Sound Muted'}
        </button>
      </div>

      {/* Pinned Waiter Call Alerts */}
      {calls.length > 0 && (
        <section
          aria-label="Active Waiter Calls"
          className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
            <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            Active Waiter Requests ({calls.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {calls.map((call) => (
              <div
                key={call.id}
                className="flex items-center justify-between gap-3 bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-900/60 rounded-xl px-3.5 py-2.5"
              >
                <div>
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 font-mono">
                    Table {call.tableId}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {formatElapsedTime(call.createdAt ? call.createdAt.toDate() : null, nowMs)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={resolvingCallId === call.id}
                  onClick={() => handleMarkCallDone(call.id)}
                  className="min-h-[40px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  Done
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Orders Grid */}
      {ordersLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-56 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse"
            />
          ))}
        </div>
      ) : ordersError ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center text-sm text-red-600 dark:text-red-400">
          {ordersError}
        </div>
      ) : visibleOrders.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-12 text-center space-y-2">
          <Utensils className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No {filterMode === 'all' ? '' : filterMode} orders right now
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            New table orders will appear here automatically with a sound alert.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleOrders.map((order) => {
            const ownerSummary = showOwnerExtras ? calculateOrderTotal(order, menuById) : null;
            const resolvedItems = ownerSummary
              ? ownerSummary.resolvedItems
              : order.items.map((entry) => {
                  const menuItem = menuById.get(entry.id);
                  return {
                    id: entry.id,
                    name: menuItem ? menuItem.name : 'Item removed from menu',
                    qty: entry.qty,
                  };
                });
            const isHighlighted = highlightedIds.has(order.id);
            const cleanNote = order.note ? sanitizeText(order.note, 200) : '';
            const createdDate = order.createdAt ? order.createdAt.toDate() : null;
            const prepMins = estimateOrderPrepMins(order, menuById, settings);
            const elapsedMins = createdDate
              ? Math.floor((nowMs - createdDate.getTime()) / 60_000)
              : 0;
            const isOverdue =
              (order.status === 'new' || order.status === 'preparing') &&
              elapsedMins >= prepMins;
            const review = showOwnerExtras ? reviewsByOrderId.get(order.id) : undefined;

            return (
              <article
                key={order.id}
                className={`animate-fade-in flex flex-col justify-between bg-white dark:bg-zinc-900 rounded-2xl border p-4 space-y-4 transition-all ${
                  isHighlighted
                    ? 'border-amber-500 ring-2 ring-amber-500/40'
                    : isOverdue
                    ? 'border-rose-300 dark:border-rose-800'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-bold font-mono text-zinc-900 dark:text-zinc-100">
                          Table {order.tableId}
                        </span>
                        {isHighlighted && (
                          <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                            · New
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-xs font-mono tabular-nums flex items-center gap-1.5 ${
                          isOverdue
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {isOverdue ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Clock className="w-3 h-3 shrink-0" />
                        )}
                        <span>
                          #{order.id.slice(-4).toUpperCase()} · {formatElapsedTime(createdDate, nowMs)}
                        </span>
                        {isOverdue && <span>(Over {prepMins}m)</span>}
                      </div>
                    </div>

                    <div className="text-right">
                      {ownerSummary && (
                        <div className="text-sm font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                          {formatRupees(ownerSummary.total)}
                        </div>
                      )}
                      <div className={`text-xs font-semibold capitalize ${getCardHeaderColor(order.status)}`}>
                        {order.status}
                      </div>
                    </div>
                  </div>

                  {/* Bill Requested Banner */}
                  {order.billRequested && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                      <Receipt className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      Bill requested ·{' '}
                      {order.payMethod === 'cash' ? 'Cash at table' : 'Pay at counter'}
                    </div>
                  )}

                  {/* Complimentary Coupon Code if Reviewed (Owner View Only) */}
                  {showOwnerExtras && review?.couponCode && (
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Gift className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Guest rated {review.rating}★ · Coupon
                      </span>
                      <span className="font-mono font-bold">{review.couponCode}</span>
                    </div>
                  )}

                  {/* Line Items */}
                  <ul className="space-y-1.5 border-t border-zinc-100 dark:border-zinc-800 pt-3">
                    {resolvedItems.map((item, idx) => (
                      <li key={`${item.id}_${idx}`} className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="text-zinc-900 dark:text-zinc-100 font-medium">
                          <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400 mr-2">
                            {item.qty}×
                          </span>
                          {item.name}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {cleanNote && (
                    <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800 px-3 py-2 text-xs text-zinc-700 dark:text-zinc-300">
                      <span className="font-semibold">Note:</span> {cleanNote}
                    </div>
                  )}
                </div>

                {/* Big Touch Color-Coded Status Controls */}
                <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  {STATUS_BUTTONS.map((btn) => {
                    const active = order.status === btn.value;
                    return (
                      <button
                        key={btn.value}
                        type="button"
                        disabled={updatingOrderId === order.id}
                        onClick={() => handleStatusChange(order.id, btn.value)}
                        className={`min-h-[44px] px-1 rounded-xl text-[11px] font-semibold transition-all whitespace-nowrap ${
                          active
                            ? getStatusAccentClasses(btn.value)
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
