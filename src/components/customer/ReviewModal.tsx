import { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ExternalLink, Gift, Star, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { generateCouponCode, getSafeExternalUrl, LIMITS, sanitizeText } from '../../lib/validation';
import { REVIEW_TAGS, type Order, type RestaurantSettings, type Review, type ReviewTag } from '../../types';

interface ReviewModalProps {
  order: Order | null;
  existingReview?: Review;
  settings: RestaurantSettings;
  onClose: () => void;
}

export function ReviewModal({
  order,
  existingReview,
  settings,
  onClose,
}: ReviewModalProps) {
  const { showToast } = useToast();

  const [rating, setRating] = useState<number>(0);
  const [selectedTags, setSelectedTags] = useState<ReviewTag[]>([]);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);

  useEffect(() => {
    setRating(0);
    setSelectedTags([]);
    setComment('');
    setSubmittedCode(existingReview?.couponCode ?? null);
  }, [order?.id, existingReview?.couponCode]);

  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  if (!order) return null;

  const safeGoogleReviewUrl = getSafeExternalUrl(settings.reviewLink);
  const thankYouMsg =
    settings.complimentaryOffer ||
    'Show this screen to our staff for a complimentary mint or sweet bite.';

  const toggleTag = (tag: ReviewTag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async () => {
    if (rating < 1 || rating > 5) {
      showToast('Tap a star rating (1–5) to submit.', 'info');
      return;
    }

    const couponCode = generateCouponCode();
    const cleanComment = sanitizeText(comment, LIMITS.REVIEW_COMMENT_MAX);

    setSubmitting(true);
    try {
      // Enforce 1 review per order by using order.id as the document ID
      await setDoc(doc(db, 'reviews', order.id), {
        orderId: order.id,
        uid: order.uid,
        tableId: order.tableId,
        rating,
        tags: selectedTags,
        comment: cleanComment,
        couponCode,
        hidden: false,
        createdAt: serverTimestamp(),
      });
      setSubmittedCode(couponCode);
      showToast('Thank you for your feedback!', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `reviews/${order.id}`);
      } catch {
        showToast('Could not submit review. It may have already been submitted.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-label="Rate your meal"
        className="relative z-10 w-full sm:max-w-md bg-white dark:bg-zinc-900 border-t sm:border border-zinc-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 shadow-2xl animate-slide-up"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {submittedCode ? 'Thank you for dining with us' : 'How was your meal?'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Table {order.tableId} · Order #{order.id.slice(-4).toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rating popup"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submittedCode ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 space-y-2.5 text-center">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
                <Gift className="w-5 h-5" />
              </div>
              <p className="text-xs font-medium text-amber-900 dark:text-amber-200 leading-relaxed">
                {thankYouMsg}
              </p>
              <div className="inline-block px-4 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 font-mono text-base font-bold tracking-wider text-zinc-900 dark:text-zinc-100">
                {submittedCode}
              </div>
            </div>

            {safeGoogleReviewUrl && (
              <a
                href={safeGoogleReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center justify-center gap-2 transition-colors"
              >
                Rate us on Google
                <ExternalLink className="w-4 h-4 text-zinc-500" />
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* 1-Click 5-Star Rating */}
            <div className="flex items-center justify-center gap-2" role="radiogroup" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = star <= rating;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                    aria-checked={rating === star}
                    role="radio"
                    className="min-w-[48px] min-h-[48px] rounded-xl flex items-center justify-center transition-transform active:scale-95 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Star
                      className={`w-8 h-8 transition-colors ${
                        filled
                          ? 'text-amber-500 fill-amber-500'
                          : 'text-zinc-300 dark:text-zinc-700'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Quick Optional Tags */}
            <div className="flex flex-wrap justify-center gap-1.5">
              {REVIEW_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`min-h-[36px] px-3 rounded-xl border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-amber-600 border-amber-600 text-white'
                        : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            {/* Optional Comment */}
            <div className="space-y-1">
              <textarea
                rows={2}
                maxLength={LIMITS.REVIEW_COMMENT_MAX}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share a quick thought (optional)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <div className="text-[11px] text-zinc-400 text-right font-mono tabular-nums">
                {comment.length}/{LIMITS.REVIEW_COMMENT_MAX}
              </div>
            </div>

            <button
              type="button"
              disabled={submitting || rating === 0}
              onClick={handleSubmit}
              className="w-full min-h-[48px] rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-zinc-200 dark:disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-sm font-semibold transition-colors"
            >
              {submitting ? 'Submitting...' : 'Submit Feedback'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
