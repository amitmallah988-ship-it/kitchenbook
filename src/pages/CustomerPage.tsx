import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  Copy,
  ExternalLink,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Star,
  UtensilsCrossed,
  Wifi,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { playOrderChime, unlockKitchenAudio } from '../lib/sound';
import {
  formatCountdown,
  formatRupees,
  getRemainingCooldown,
  getSafeExternalUrl,
  getSafeImageUrl,
  LIMITS,
  parseTableParam,
  recordCooldownTimestamp,
  sanitizeText,
} from '../lib/validation';
import type { CartEntry, MenuItem, Order, OrderStatus, PayMethod, Review, ReviewTag } from '../types';
import { MenuItemCard } from '../components/customer/MenuItemCard';
import { ItemDetailSheet } from '../components/customer/ItemDetailSheet';
import { CartDrawer } from '../components/customer/CartDrawer';
import { OrderTracker } from '../components/customer/OrderTracker';
import { ReviewModal } from '../components/customer/ReviewModal';
import { GuestReviewsSection } from '../components/customer/GuestReviewsSection';

const ORDER_COOLDOWN_KEY = 'tableorder_last_order_ts';
const CALL_COOLDOWN_KEY = 'tableorder_last_call_ts';

export function CustomerPage() {
  const tableId = useMemo(() => parseTableParam(window.location.search), []);
  const {
    configValid,
    connectionOffline,
    user,
    authReady,
    authError,
    menu,
    menuById,
    menuLoading,
    menuError,
    settings,
    settingsConfigured,
    settingsLoading,
    settingsError,
    publicReviews,
    reviewsLoading,
    reviewsError,
    ensureCustomerAuth,
  } = useFirebase();
  const { showToast } = useToast();

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'nonveg'>('all');
  const [bestsellerOnly, setBestsellerOnly] = useState(false);
  const [under200Only, setUnder200Only] = useState(false);

  // Cart & Item Detail
  const [cartQuantities, setCartQuantities] = useState<Record<string, number>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [orderNote, setOrderNote] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderSuccessAnim, setOrderSuccessAnim] = useState(false);

  // Waiter & WiFi
  const [callingWaiter, setCallingWaiter] = useState(false);
  const [waiterJustCalled, setWaiterJustCalled] = useState(false);
  const [wifiModalOpen, setWifiModalOpen] = useState(false);

  // Orders, Notifications & Reviews
  const [orders, setOrders] = useState<Order[]>([]);
  const [myReviews, setMyReviews] = useState<Review[]>([]);
  const [statusBanner, setStatusBanner] = useState<{ id: string; text: string } | null>(null);
  const [activeReviewOrder, setActiveReviewOrder] = useState<Order | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  const prevStatusesRef = useRef<Map<string, OrderStatus>>(new Map());
  const isInitialOrdersSnapshotRef = useRef(true);
  const autoPromptedOrdersRef = useRef<Set<string>>(new Set());

  const [orderCooldownMs, setOrderCooldownMs] = useState(() =>
    getRemainingCooldown(ORDER_COOLDOWN_KEY, LIMITS.ORDER_COOLDOWN_MS)
  );
  const [callCooldownMs, setCallCooldownMs] = useState(() =>
    getRemainingCooldown(CALL_COOLDOWN_KEY, LIMITS.WAITER_CALL_COOLDOWN_MS)
  );

  // Keep document title synchronized with real restaurant name and table
  useEffect(() => {
    if (tableId && settingsConfigured && settings.name) {
      document.title = `${settings.name} · Table ${tableId}`;
    } else {
      document.title = 'TableOrder — QR Restaurant Ordering';
    }
    return () => {
      document.title = 'TableOrder — QR Restaurant Ordering';
    };
  }, [tableId, settingsConfigured, settings.name]);

  // Silent anonymous auth for customers scanning table QR
  useEffect(() => {
    if (tableId && authReady && !user) {
      ensureCustomerAuth();
    }
  }, [tableId, authReady, user, ensureCustomerAuth]);

  // Cooldown ticker
  useEffect(() => {
    if (orderCooldownMs <= 0 && callCooldownMs <= 0) return;
    const timer = window.setInterval(() => {
      setOrderCooldownMs(getRemainingCooldown(ORDER_COOLDOWN_KEY, LIMITS.ORDER_COOLDOWN_MS));
      setCallCooldownMs(getRemainingCooldown(CALL_COOLDOWN_KEY, LIMITS.WAITER_CALL_COOLDOWN_MS));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [orderCooldownMs > 0, callCooldownMs > 0]);

  // Subscribe to customer's own session orders (requires auth.uid)
  useEffect(() => {
    if (!configValid || !db || !tableId || !authReady || !user) return;

    const ordersQuery = query(collection(db, 'orders'), where('uid', '==', user.uid));
    const unsub = onSnapshot(
      ordersQuery,
      (snap) => {
        const list: Order[] = snap.docs
          .map((d) => {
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
              status: (data.status ?? 'new') as OrderStatus,
              payMethod: data.payMethod ?? '',
              billRequested: Boolean(data.billRequested),
              createdAt: data.createdAt ?? null,
            } as Order;
          })
          .filter((o) => o.tableId === tableId);

        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tB - tA;
        });

        // Detect live status transitions to Ready or Served
        if (isInitialOrdersSnapshotRef.current) {
          const initMap = new Map<string, OrderStatus>();
          list.forEach((o) => initMap.set(o.id, o.status));
          prevStatusesRef.current = initMap;
          isInitialOrdersSnapshotRef.current = false;
        } else {
          for (const o of list) {
            const prevStatus = prevStatusesRef.current.get(o.id);
            if (prevStatus && prevStatus !== o.status) {
              if (o.status === 'ready') {
                const msg = `Order #${o.id.slice(-4).toUpperCase()} is Ready!`;
                setStatusBanner({ id: o.id, text: msg });
                showToast(msg, 'success');
                playOrderChime();
                if (typeof navigator !== 'undefined' && navigator.vibrate) {
                  navigator.vibrate([120, 60, 120]);
                }
              } else if (o.status === 'served') {
                const msg = `Order #${o.id.slice(-4).toUpperCase()} has been Served. Enjoy your meal!`;
                setStatusBanner({ id: o.id, text: msg });
                showToast(msg, 'success');
                playOrderChime();
                if (typeof navigator !== 'undefined' && navigator.vibrate) {
                  navigator.vibrate(100);
                }
              }
            }
            prevStatusesRef.current.set(o.id, o.status);
          }
        }

        setOrders(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          showToast('Unable to sync live order status.', 'error');
        }
      }
    );

    return () => unsub();
  }, [configValid, tableId, authReady, user, showToast]);

  // Subscribe to customer's own submitted reviews (to track 1-per-order + coupon display)
  useEffect(() => {
    if (!configValid || !db || !tableId || !authReady || !user) return;

    const myReviewsQuery = query(collection(db, 'reviews'), where('uid', '==', user.uid));
    const unsub = onSnapshot(
      myReviewsQuery,
      (snap) => {
        const list: Review[] = snap.docs.map((d) => {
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
        });
        setMyReviews(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'reviews');
        } catch {
          showToast('Unable to sync your meal review status.', 'error');
        }
      }
    );

    return () => unsub();
  }, [configValid, tableId, authReady, user, showToast]);

  const myReviewsByOrderId = useMemo(() => {
    const map = new Map<string, Review>();
    for (const r of myReviews) {
      map.set(r.orderId, r);
    }
    return map;
  }, [myReviews]);

  // Automatically open rating popup once when an order becomes served/paid and hasn't been reviewed
  useEffect(() => {
    if (activeReviewOrder) return;
    const unreviewedServed = orders.find(
      (o) =>
        (o.status === 'served' || o.status === 'paid') &&
        !myReviewsByOrderId.has(o.id) &&
        !autoPromptedOrdersRef.current.has(o.id)
    );
    if (unreviewedServed) {
      autoPromptedOrdersRef.current.add(unreviewedServed.id);
      setActiveReviewOrder(unreviewedServed);
    }
  }, [orders, myReviewsByOrderId, activeReviewOrder]);

  // Keep cart synced with live availability (strip sold-out or deleted items automatically)
  useEffect(() => {
    if (menuLoading) return;
    setCartQuantities((prev) => {
      let changed = false;
      const next: Record<string, number> = {};
      for (const [id, qty] of Object.entries(prev)) {
        const item = menuById.get(id);
        if (item && item.available && qty > 0) {
          next[id] = Math.min(qty, LIMITS.ITEM_QTY_MAX);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [menuById, menuLoading]);

  const averageRating = useMemo(() => {
    if (publicReviews.length === 0) return 0;
    const sum = publicReviews.reduce((acc, r) => acc + r.rating, 0);
    return sum / publicReviews.length;
  }, [publicReviews]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(menu.map((m) => m.category)));
    return ['All', ...unique];
  }, [menu]);

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menu.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (dietFilter === 'veg' && !item.isVeg) return false;
      if (dietFilter === 'nonveg' && item.isVeg) return false;
      if (bestsellerOnly && !item.bestseller) return false;
      if (under200Only && item.price > 200) return false;
      if (q) {
        const matchName = item.name.toLowerCase().includes(q);
        const matchDesc = item.description.toLowerCase().includes(q);
        const matchCat = item.category.toLowerCase().includes(q);
        if (!matchName && !matchDesc && !matchCat) return false;
      }
      return true;
    });
  }, [menu, selectedCategory, dietFilter, bestsellerOnly, under200Only, searchQuery]);

  const groupedMenu = useMemo(() => {
    const groups = new Map<string, MenuItem[]>();
    for (const item of filteredMenu) {
      const list = groups.get(item.category) ?? [];
      list.push(item);
      groups.set(item.category, list);
    }
    return Array.from(groups.entries());
  }, [filteredMenu]);

  const cartEntries: CartEntry[] = useMemo(() => {
    const entries: CartEntry[] = [];
    for (const [id, qty] of Object.entries(cartQuantities)) {
      const item = menuById.get(id);
      if (item && item.available && qty > 0) {
        entries.push({ item, qty, itemNote: itemNotes[id] });
      }
    }
    return entries;
  }, [cartQuantities, itemNotes, menuById]);

  const cartCount = useMemo(
    () => cartEntries.reduce((sum, e) => sum + e.qty, 0),
    [cartEntries]
  );

  const cartTotal = useMemo(
    () => cartEntries.reduce((sum, e) => sum + e.item.price * e.qty, 0),
    [cartEntries]
  );

  const handleAddItem = (item: MenuItem, qtyToAdd = 1, customNote?: string) => {
    unlockKitchenAudio();
    if (!item.available) {
      showToast('This dish is currently sold out.', 'error');
      return;
    }
    const distinctCount = Object.keys(cartQuantities).length;
    if (!cartQuantities[item.id] && distinctCount >= LIMITS.ORDER_ITEMS_MAX) {
      showToast(`Maximum ${LIMITS.ORDER_ITEMS_MAX} items allowed per order.`, 'error');
      return;
    }
    setCartQuantities((prev) => ({
      ...prev,
      [item.id]: Math.min((prev[item.id] ?? 0) + qtyToAdd, LIMITS.ITEM_QTY_MAX),
    }));
    if (customNote !== undefined) {
      const clean = sanitizeText(customNote, 80);
      setItemNotes((prev) => {
        if (!clean) {
          const next = { ...prev };
          delete next[item.id];
          return next;
        }
        return { ...prev, [item.id]: clean };
      });
    }
  };

  const handleDecrementItem = (item: MenuItem) => {
    setCartQuantities((prev) => {
      const current = prev[item.id] ?? 0;
      if (current <= 1) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      return { ...prev, [item.id]: current - 1 };
    });
  };

  const handleRemoveItem = (itemId: string) => {
    setCartQuantities((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setItemNotes((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const handlePlaceOrder = async () => {
    unlockKitchenAudio();
    if (!tableId || !user) {
      showToast('Connecting your table session, please try again.', 'error');
      ensureCustomerAuth();
      return;
    }
    const remaining = getRemainingCooldown(ORDER_COOLDOWN_KEY, LIMITS.ORDER_COOLDOWN_MS);
    if (remaining > 0) {
      setOrderCooldownMs(remaining);
      showToast(`Please wait ${formatCountdown(remaining)} before placing another order.`, 'info');
      return;
    }
    if (cartEntries.length === 0 || cartEntries.length > LIMITS.ORDER_ITEMS_MAX) {
      showToast('Your cart must contain between 1 and 30 items.', 'error');
      return;
    }

    // Merge per-item notes cleanly into the order note (capped at 200 chars)
    const perItemParts = cartEntries
      .filter((e) => e.itemNote)
      .map((e) => `${e.item.name}: ${e.itemNote}`);
    const combinedNoteRaw = [...perItemParts, orderNote.trim()].filter(Boolean).join(' · ');
    const sanitizedNote = sanitizeText(combinedNoteRaw, LIMITS.NOTE_MAX);

    // Security rule invariant: store ONLY { id, qty }, never prices or totals
    const orderPayload = {
      tableId,
      uid: user.uid,
      items: cartEntries.map((e) => ({
        id: e.item.id,
        qty: Math.min(Math.max(1, Math.floor(e.qty)), LIMITS.ITEM_QTY_MAX),
      })),
      note: sanitizedNote,
      status: 'new',
      payMethod: '',
      billRequested: false,
      createdAt: serverTimestamp(),
    };

    setPlacingOrder(true);
    try {
      await addDoc(collection(db, 'orders'), orderPayload);
      recordCooldownTimestamp(ORDER_COOLDOWN_KEY);
      setOrderCooldownMs(LIMITS.ORDER_COOLDOWN_MS);
      setCartQuantities({});
      setItemNotes({});
      setOrderNote('');
      setOrderSuccessAnim(true);
      showToast('Order sent to the kitchen!', 'success');
      window.setTimeout(() => {
        setOrderSuccessAnim(false);
        setCartOpen(false);
      }, 1300);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'orders');
      } catch {
        showToast('Failed to place order. Please try again.', 'error');
      }
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleCallWaiter = async () => {
    unlockKitchenAudio();
    if (!tableId) return;
    if (!user) {
      await ensureCustomerAuth();
    }
    const remaining = getRemainingCooldown(CALL_COOLDOWN_KEY, LIMITS.WAITER_CALL_COOLDOWN_MS);
    if (remaining > 0) {
      setCallCooldownMs(remaining);
      showToast(`Waiter already notified. Next call in ${formatCountdown(remaining)}.`, 'info');
      return;
    }

    setCallingWaiter(true);
    try {
      await addDoc(collection(db, 'calls'), {
        tableId,
        done: false,
        createdAt: serverTimestamp(),
      });
      recordCooldownTimestamp(CALL_COOLDOWN_KEY);
      setCallCooldownMs(LIMITS.WAITER_CALL_COOLDOWN_MS);
      setWaiterJustCalled(true);
      window.setTimeout(() => setWaiterJustCalled(false), 3000);
      showToast(`Waiter notified for Table ${tableId}.`, 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'calls');
      } catch {
        showToast('Could not send waiter request. Please try again.', 'error');
      }
    } finally {
      setCallingWaiter(false);
    }
  };

  const handleRequestBill = async (orderId: string, payMethod: Exclude<PayMethod, ''>) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        billRequested: true,
        payMethod,
      });
      showToast(
        payMethod === 'cash'
          ? 'Bill requested — cash at your table.'
          : 'Bill requested — pay at the counter.',
        'success'
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
      } catch {
        showToast('Could not request bill. Please try again.', 'error');
      }
    }
  };

  const handleCopyWifi = async () => {
    if (!settings.wifiPass) return;
    try {
      await navigator.clipboard.writeText(settings.wifiPass);
      showToast('WiFi password copied.', 'success');
    } catch {
      showToast('Copy not supported on this browser.', 'info');
    }
  };

  const handleQuickBillChip = () => {
    const el = document.getElementById('session-orders');
    if (el && orders.length > 0) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      showToast('Place an order first to view or request your bill.', 'info');
    }
  };

  // Missing ?table=NUMBER screen (no staff UI exposed)
  if (!tableId) {
    return (
      <main className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <QrCode className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-semibold">Please scan the QR code on your table</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Point your phone camera at the QR code placed on your table to view the live menu and order directly.
          </p>
        </div>
      </main>
    );
  }

  if (!configValid) {
    return (
      <main className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-5 h-5" />
            <h1 className="text-base font-semibold">Firebase Configuration Required</h1>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Update <code className="font-mono text-xs">firebase-applet-config.json</code> with your Firebase project credentials to connect the menu and live orders.
          </p>
        </div>
      </main>
    );
  }

  if (settingsLoading) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
        <header className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto px-4 pt-5 pb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
              <div className="space-y-2">
                <div className="h-5 w-44 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
                <div className="h-3 w-32 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 font-mono tabular-nums text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-300">
              Table {tableId}
            </div>
          </div>
        </header>
        <main className="max-w-6xl mx-auto px-4 pt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-36 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 animate-pulse flex gap-4"
            >
              <div className="flex-1 space-y-3">
                <div className="h-4 w-2/3 bg-zinc-200 dark:bg-zinc-800 rounded" />
                <div className="h-3 w-1/4 bg-zinc-200 dark:bg-zinc-800 rounded" />
              </div>
              <div className="w-24 h-24 rounded-xl bg-zinc-200 dark:bg-zinc-800 shrink-0" />
            </div>
          ))}
        </main>
      </div>
    );
  }

  if (!settingsConfigured) {
    return (
      <main className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            {settingsError ? (
              <AlertTriangle className="w-7 h-7" />
            ) : (
              <UtensilsCrossed className="w-7 h-7" />
            )}
          </div>
          <div className="inline-block px-3 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 font-mono text-xs font-bold text-amber-800 dark:text-amber-300">
            Table {tableId}
          </div>
          <h1 className="text-xl font-semibold">
            {settingsError ? 'Unable to load restaurant menu' : 'Restaurant Setup Pending'}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            {settingsError
              ? settingsError
              : 'This restaurant has not finished setting up its digital menu yet. Please ask your server for assistance.'}
          </p>
        </div>
      </main>
    );
  }

  const safeReviewUrl = getSafeExternalUrl(settings.reviewLink);
  const safeLogoUrl = getSafeImageUrl(settings.logoUrl);

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 pb-28">
      {/* Hero Header */}
      <header className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-6xl mx-auto px-4 pt-5 pb-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              {safeLogoUrl && !logoFailed ? (
                <img
                  src={safeLogoUrl}
                  alt={settings.name}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-12 h-12 rounded-2xl object-cover border border-zinc-200 dark:border-zinc-800 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-900/60 text-amber-700 dark:text-amber-400 flex items-center justify-center font-display font-bold text-lg shrink-0">
                  {settings.name.slice(0, 1).toUpperCase()}
                </div>
              )}

              <div className="min-w-0 space-y-0.5">
                <h1 className="font-display font-bold text-xl sm:text-2xl tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                  {settings.name}
                </h1>
                {settings.tagline && (
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 line-clamp-1">
                    {settings.tagline}
                  </p>
                )}
                <div className="flex items-center gap-2 pt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {publicReviews.length > 0 ? (
                    <a
                      href="#reviews"
                      className="inline-flex items-center gap-1 font-medium text-zinc-800 dark:text-zinc-200 hover:text-amber-600 transition-colors"
                    >
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                      <span className="font-mono tabular-nums">{averageRating.toFixed(1)}</span>
                      <span className="text-zinc-500 dark:text-zinc-400">
                        ({publicReviews.length} {publicReviews.length === 1 ? 'review' : 'reviews'})
                      </span>
                    </a>
                  ) : (
                    <span>Freshly prepared to order</span>
                  )}
                  {settings.prepTime && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{settings.prepTime}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 font-mono tabular-nums text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-300 whitespace-nowrap shrink-0">
              Table {tableId}
            </div>
          </div>

          {/* Quick Action Chips */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={handleCallWaiter}
              disabled={callingWaiter || callCooldownMs > 0}
              className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                waiterJustCalled
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                  : callCooldownMs > 0
                  ? 'bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-500 cursor-not-allowed'
                  : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:border-amber-500'
              }`}
            >
              {waiterJustCalled ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              )}
              {waiterJustCalled
                ? 'Waiter Coming'
                : callCooldownMs > 0
                ? `Waiter (${formatCountdown(callCooldownMs)})`
                : 'Call Waiter'}
            </button>

            <button
              type="button"
              onClick={() => setWifiModalOpen(true)}
              className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 hover:border-amber-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Wifi className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              WiFi
            </button>

            <button
              type="button"
              onClick={handleQuickBillChip}
              className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 hover:border-amber-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Receipt className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Request Bill
            </button>
          </div>
        </div>
      </header>

      {/* Sticky Category Tabs Strip (compact 48px height, well under 15% mobile sticky cap) */}
      {categories.length > 1 && (
        <nav
          aria-label="Menu categories"
          className="sticky top-0 z-30 h-12 bg-stone-50/95 dark:bg-zinc-950/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800"
        >
          <div className="max-w-6xl mx-auto h-full px-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <main className="max-w-6xl mx-auto px-4 pt-5 space-y-8">
        {/* Network / Auth Warning Banner */}
        {(connectionOffline || authError) && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <p className="leading-relaxed">
              {authError || 'Firestore appears offline. Check your connection or Firebase setup.'}
            </p>
          </div>
        )}

        {/* In-Website Live Status Notification Banner */}
        {statusBanner && (
          <div
            role="status"
            className="animate-fade-in rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 flex items-center justify-between gap-3 text-sm font-medium text-emerald-900 dark:text-emerald-100"
          >
            <div className="flex items-center gap-2.5">
              <BellRing className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{statusBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              aria-label="Dismiss update"
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Active Session Orders Tracker */}
        <OrderTracker
          orders={orders}
          menuById={menuById}
          settings={settings}
          myReviewsByOrderId={myReviewsByOrderId}
          onRequestBill={handleRequestBill}
          onOpenReview={(ord) => setActiveReviewOrder(ord)}
        />

        {/* Search + Filter Chips */}
        <section aria-label="Search and Filters" className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, ingredients, or categories..."
              aria-label="Search menu items"
              className="w-full min-h-[44px] pl-10 pr-9 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setDietFilter((d) => (d === 'veg' ? 'all' : 'veg'))}
              aria-pressed={dietFilter === 'veg'}
              className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                dietFilter === 'veg'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-[2px] border border-emerald-600 flex items-center justify-center">
                <span className="w-1 h-1 rounded-full bg-emerald-600" />
              </span>
              Veg
            </button>

            <button
              type="button"
              onClick={() => setDietFilter((d) => (d === 'nonveg' ? 'all' : 'nonveg'))}
              aria-pressed={dietFilter === 'nonveg'}
              className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                dietFilter === 'nonveg'
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-500 text-rose-800 dark:text-rose-300'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-[2px] border border-rose-600 flex items-center justify-center">
                <span className="w-1 h-1 rounded-full bg-rose-600" />
              </span>
              Non-veg
            </button>

            <button
              type="button"
              onClick={() => setBestsellerOnly((b) => !b)}
              aria-pressed={bestsellerOnly}
              className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                bestsellerOnly
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 text-amber-800 dark:text-amber-300'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              Bestseller
            </button>

            <button
              type="button"
              onClick={() => setUnder200Only((u) => !u)}
              aria-pressed={under200Only}
              className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                under200Only
                  ? 'bg-zinc-900 dark:bg-zinc-100 border-zinc-900 dark:border-zinc-100 text-white dark:text-zinc-900'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              Under ₹200
            </button>
          </div>
        </section>

        {/* Menu List */}
        {menuLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-36 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 animate-pulse flex gap-4"
              >
                <div className="flex-1 space-y-3">
                  <div className="h-4 w-2/3 bg-zinc-200 dark:bg-zinc-800 rounded" />
                  <div className="h-3 w-1/4 bg-zinc-200 dark:bg-zinc-800 rounded" />
                  <div className="h-8 w-20 bg-zinc-200 dark:bg-zinc-800 rounded-xl mt-2" />
                </div>
                <div className="w-24 h-24 rounded-xl bg-zinc-200 dark:bg-zinc-800 shrink-0" />
              </div>
            ))}
          </div>
        ) : menuError ? (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center space-y-2">
            <AlertTriangle className="w-7 h-7 text-red-500 mx-auto" />
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{menuError}</p>
          </div>
        ) : groupedMenu.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-3">
            <UtensilsCrossed className="w-7 h-7 text-zinc-400 mx-auto" />
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {menu.length === 0 ? 'Menu is being prepared' : 'No matching dishes found'}
            </p>
            {menu.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                  setDietFilter('all');
                  setBestsellerOnly(false);
                  setUnder200Only(false);
                }}
                className="min-h-[40px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {groupedMenu.map(([category, items]) => (
              <section key={category} className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-zinc-200 dark:border-zinc-800 pb-2">
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    {category}
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {items.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {items.map((item) => (
                    <MenuItemCard
                      key={item.id}
                      item={item}
                      qtyInCart={cartQuantities[item.id] ?? 0}
                      onOpenDetail={(it) => setDetailItem(it)}
                      onAdd={(it) => handleAddItem(it)}
                      onIncrement={(it) => handleAddItem(it)}
                      onDecrement={handleDecrementItem}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* Guest Reviews Section */}
        <GuestReviewsSection
          reviews={publicReviews}
          loading={reviewsLoading}
          error={reviewsError}
        />

        {/* Guest Info Section: WiFi & Google Review link */}
        <section
          aria-label="Guest Information"
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-5"
        >
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <Wifi className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Guest WiFi
            </div>
            {settings.wifiName ? (
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="space-y-0.5">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Network: <span className="font-medium text-zinc-900 dark:text-zinc-100">{settings.wifiName}</span>
                  </div>
                  {settings.wifiPass && (
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      Password:{' '}
                      <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                        {settings.wifiPass}
                      </span>
                    </div>
                  )}
                </div>
                {settings.wifiPass && (
                  <button
                    type="button"
                    onClick={handleCopyWifi}
                    className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy password
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Ask your server for guest WiFi details.
              </p>
            )}
          </div>

          {safeReviewUrl && (
            <div className="flex flex-col justify-between gap-2 md:border-l md:border-zinc-200 dark:md:border-zinc-800 md:pl-5">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Enjoyed dining with us?
              </div>
              <a
                href={safeReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-medium text-zinc-900 dark:text-zinc-100 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap w-full sm:w-fit"
              >
                Rate us on Google
                <ExternalLink className="w-4 h-4 text-zinc-500" />
              </a>
            </div>
          )}
        </section>
      </main>

      {/* Floating Bottom Cart Bar (compact 48px height) */}
      {cartCount > 0 && (
        <div className="fixed bottom-3 left-0 right-0 z-40 px-4 pointer-events-none">
          <div className="max-w-lg mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="w-full h-12 px-4 rounded-2xl bg-amber-600 hover:bg-amber-700 active:scale-[0.99] text-white shadow-xl shadow-amber-900/20 flex items-center justify-between gap-3 transition-all"
            >
              <div className="flex items-center gap-2.5 text-sm font-medium">
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="font-mono tabular-nums">
                  {cartCount} {cartCount === 1 ? 'item' : 'items'}
                </span>
                <span aria-hidden="true" className="opacity-70">·</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatRupees(cartTotal)}
                </span>
              </div>
              <span className="text-sm font-semibold whitespace-nowrap">View Cart</span>
            </button>
          </div>
        </div>
      )}

      {/* WiFi Quick Modal */}
      {wifiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setWifiModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Guest WiFi"
            className="relative z-10 w-full sm:max-w-sm bg-white dark:bg-zinc-900 border-t sm:border border-zinc-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-2xl animate-slide-up"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-base">
                <Wifi className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                Guest WiFi
              </div>
              <button
                type="button"
                onClick={() => setWifiModalOpen(false)}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {settings.wifiName ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-500">Network</span>
                    <span className="font-medium">{settings.wifiName}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-500">Password</span>
                    <span className="font-mono font-semibold">{settings.wifiPass || 'Open'}</span>
                  </div>
                </div>
                {settings.wifiPass && (
                  <button
                    type="button"
                    onClick={handleCopyWifi}
                    className="w-full min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Copy className="w-4 h-4" />
                    Copy Password
                  </button>
                )}
              </div>
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Ask your server for the WiFi credentials.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Item Detail Sheet */}
      <ItemDetailSheet
        item={detailItem}
        initialNote={detailItem ? itemNotes[detailItem.id] ?? '' : ''}
        onClose={() => setDetailItem(null)}
        onAddToCart={(it, q, n) => handleAddItem(it, q, n)}
      />

      {/* Cart Drawer */}
      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        tableId={tableId}
        entries={cartEntries}
        note={orderNote}
        onNoteChange={setOrderNote}
        onIncrement={(it) => handleAddItem(it)}
        onDecrement={handleDecrementItem}
        onRemove={handleRemoveItem}
        onPlaceOrder={handlePlaceOrder}
        submitting={placingOrder}
        orderSuccess={orderSuccessAnim}
        cooldownRemainingMs={orderCooldownMs}
      />

      {/* Meal Rating Popup */}
      <ReviewModal
        order={activeReviewOrder}
        existingReview={activeReviewOrder ? myReviewsByOrderId.get(activeReviewOrder.id) : undefined}
        settings={settings}
        onClose={() => setActiveReviewOrder(null)}
      />
    </div>
  );
}
