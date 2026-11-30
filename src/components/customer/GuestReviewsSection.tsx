import { Star } from 'lucide-react';
import { formatElapsedTime, sanitizeText } from '../../lib/validation';
import type { Review } from '../../types';

interface GuestReviewsSectionProps {
  reviews: Review[];
  loading: boolean;
  error?: string | null;
}

export function GuestReviewsSection({ reviews, loading, error }: GuestReviewsSectionProps) {
  const total = reviews.length;
  const average =
    total > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / total : 0;

  const distribution = [5, 4, 3, 2, 1].map((stars) => {
    const count = reviews.filter((r) => r.rating === stars).length;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return { stars, count, pct };
  });

  const latestReviews = reviews.slice(0, 10);

  return (
    <section id="reviews" aria-label="What our guests say" className="space-y-4">
      <div className="flex items-baseline justify-between border-b border-zinc-200 dark:border-zinc-800 pb-2">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          What our guests say
        </h2>
        {total > 0 && (
          <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            {total} {total === 1 ? 'review' : 'reviews'}
          </span>
        )}
      </div>

      {loading ? (
        <div className="h-36 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse" />
      ) : error ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 text-center text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      ) : total === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
          No guest reviews yet. Feedback shared after your meal appears here.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Rating Summary + Distribution Bars */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-5 items-center">
            <div className="text-center sm:text-left space-y-1">
              <div className="text-3xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {average.toFixed(1)}
              </div>
              <div className="flex items-center justify-center sm:justify-start gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`w-4 h-4 ${
                      s <= Math.round(average)
                        ? 'text-amber-500 fill-amber-500'
                        : 'text-zinc-300 dark:text-zinc-700'
                    }`}
                  />
                ))}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Based on {total} {total === 1 ? 'rating' : 'ratings'}
              </div>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              {distribution.map((row) => (
                <div key={row.stars} className="flex items-center gap-2.5 text-xs">
                  <span className="w-8 font-mono tabular-nums text-zinc-600 dark:text-zinc-400 text-right">
                    {row.stars}★
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                    <div
                      style={{ width: `${row.pct}%` }}
                      className="h-full rounded-full bg-amber-500"
                    />
                  </div>
                  <span className="w-8 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {row.count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Latest 10 Reviews */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {latestReviews.map((rev) => {
              const cleanComment = rev.comment ? sanitizeText(rev.comment, 300) : '';
              return (
                <article
                  key={rev.id}
                  className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Guest, Table {rev.tableId}
                    </div>
                    <div className="flex items-center gap-1">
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
                    </div>
                  </div>

                  {rev.tags.length > 0 && (
                    <div className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                      {rev.tags.join(' · ')}
                    </div>
                  )}

                  {cleanComment && (
                    <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {cleanComment}
                    </p>
                  )}

                  <div className="text-[11px] text-zinc-400 font-mono tabular-nums">
                    {formatElapsedTime(rev.createdAt ? rev.createdAt.toDate() : null)}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
