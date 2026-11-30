import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { Eye, EyeOff, Gift, Star } from 'lucide-react';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { formatElapsedTime, sanitizeText } from '../../lib/validation';
import type { Review, ReviewTag } from '../../types';

export function ReviewsManager() {
  const { configValid, authReady, user, staffRole } = useFirebase();
  const { showToast } = useToast();

  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    if (!configValid || !db || !authReady || !user || staffRole !== 'owner') return;

    const unsub = onSnapshot(
      collection(db, 'reviews'),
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
        list.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setReviews(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'reviews');
        } catch {
          showToast('Unable to load reviews.', 'error');
        }
      }
    );

    return () => unsub();
  }, [configValid, authReady, user, staffRole, showToast]);

  const stats = useMemo(() => {
    const visible = reviews.filter((r) => !r.hidden);
    const avgAll =
      reviews.length > 0
        ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
        : 0;
    return {
      total: reviews.length,
      visibleCount: visible.length,
      hiddenCount: reviews.length - visible.length,
      avgAll,
    };
  }, [reviews]);

  const handleToggleHidden = async (rev: Review) => {
    setTogglingId(rev.id);
    try {
      await updateDoc(doc(db, 'reviews', rev.id), { hidden: !rev.hidden });
      showToast(
        !rev.hidden ? 'Review hidden from guest view.' : 'Review restored to guest view.',
        'info'
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `reviews/${rev.id}`);
      } catch {
        showToast('Failed to update review visibility.', 'error');
      }
    } finally {
      setTogglingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stats Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Average Rating</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {stats.total > 0 ? `${stats.avgAll.toFixed(1)} ★` : '—'}
          </div>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Public Reviews</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {stats.visibleCount}
          </div>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Hidden Reviews</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {stats.hiddenCount}
          </div>
        </div>
      </div>

      {/* Reviews List */}
      {reviews.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-2">
          <Star className="w-7 h-7 text-zinc-400 mx-auto" />
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No guest reviews submitted yet
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Reviews appear here automatically after guests rate served or paid orders.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
          {reviews.map((rev) => {
            const cleanComment = rev.comment ? sanitizeText(rev.comment, 300) : '';
            return (
              <div
                key={rev.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  rev.hidden ? 'opacity-60 bg-zinc-50 dark:bg-zinc-950/40' : ''
                }`}
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Guest, Table {rev.tableId}
                    </span>
                    <span className="font-mono text-zinc-500">
                      · Order #{rev.orderId.slice(-4).toUpperCase()}
                    </span>
                    <span className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-3.5 h-3.5 ${
                            s <= rev.rating
                              ? 'text-amber-500 fill-amber-500'
                              : 'text-zinc-300 dark:text-zinc-700'
                          }`}
                        />
                      ))}
                    </span>
                    <span className="text-zinc-400 font-mono tabular-nums">
                      · {formatElapsedTime(rev.createdAt ? rev.createdAt.toDate() : null)}
                    </span>
                  </div>

                  {rev.tags.length > 0 && (
                    <div className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                      {rev.tags.join(' · ')}
                    </div>
                  )}

                  {cleanComment && (
                    <p className="text-sm text-zinc-700 dark:text-zinc-300">{cleanComment}</p>
                  )}

                  {rev.couponCode && (
                    <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                      <Gift className="w-3.5 h-3.5" />
                      Complimentary coupon: <span className="font-mono font-bold">{rev.couponCode}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={togglingId === rev.id}
                  onClick={() => handleToggleHidden(rev)}
                  className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap ${
                    rev.hidden
                      ? 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
                      : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {rev.hidden ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      Unhide
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      Hide from menu
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
