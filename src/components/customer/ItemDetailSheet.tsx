import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Clock, Flame, Minus, Plus, UtensilsCrossed, X } from 'lucide-react';
import { VegMark } from '../VegMark';
import { formatRupees, formatSpiceLabel, getSafeImageUrl, LIMITS } from '../../lib/validation';
import type { MenuItem } from '../../types';

interface ItemDetailSheetProps {
  item: MenuItem | null;
  initialNote?: string;
  onClose: () => void;
  onAddToCart: (item: MenuItem, qty: number, note: string) => void;
}

export function ItemDetailSheet({
  item,
  initialNote = '',
  onClose,
  onAddToCart,
}: ItemDetailSheetProps) {
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState(initialNote);
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const safeImg = item ? getSafeImageUrl(item.imageUrl) : null;

  useEffect(() => {
    setQty(1);
    setNote(initialNote);
  }, [item?.id, initialNote]);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
  }, [safeImg]);

  useEffect(() => {
    if (safeImg && imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [safeImg]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const showImage = Boolean(safeImg && !imgFailed);
  const spiceLabel = formatSpiceLabel(item.spiceLevel);

  const handleSubmit = () => {
    if (!item.available) return;
    onAddToCart(item, qty, note);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        className="relative z-10 w-full md:max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-zinc-900 border-t md:border border-zinc-200 dark:border-zinc-800 rounded-t-3xl md:rounded-2xl shadow-2xl animate-slide-up overflow-hidden"
      >
        <div className="md:hidden w-10 h-1.5 bg-zinc-300 dark:bg-zinc-700 rounded-full mx-auto mt-3 shrink-0" />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close item details"
          className="absolute top-3 right-3 z-20 min-w-[40px] min-h-[40px] rounded-full bg-white/90 dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shadow-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Big Image or Loading / Missing Placeholder */}
        <div className="relative w-full h-52 sm:h-60 bg-gradient-to-br from-stone-100 to-stone-200 dark:from-zinc-800 dark:to-zinc-900 shrink-0 flex items-center justify-center overflow-hidden">
          {showImage ? (
            <>
              {!imgLoaded && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-stone-200/80 dark:bg-zinc-800 animate-pulse"
                />
              )}
              <img
                ref={imgRef}
                src={safeImg!}
                alt={item.name}
                referrerPolicy="no-referrer"
                onLoad={() => setImgLoaded(true)}
                onError={() => {
                  setImgFailed(true);
                  setImgLoaded(false);
                }}
                className={`w-full h-full object-cover transition-opacity duration-300 ${
                  imgLoaded ? 'opacity-100' : 'opacity-0'
                } ${!item.available ? 'grayscale' : ''}`}
              />
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 text-zinc-400 dark:text-zinc-500">
              <UtensilsCrossed className="w-10 h-10 opacity-70" />
              <span className="text-xs font-medium">{item.category}</span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs">
              <VegMark isVeg={item.isVeg} showLabel />
              {item.bestseller && (
                <>
                  <span aria-hidden="true" className="text-zinc-400">·</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    Bestseller
                  </span>
                </>
              )}
              {spiceLabel && (
                <>
                  <span aria-hidden="true" className="text-zinc-400">·</span>
                  <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-400">
                    <Flame className="w-3.5 h-3.5 text-amber-500" />
                    {spiceLabel}
                  </span>
                </>
              )}
              {item.prepMins > 0 && (
                <>
                  <span aria-hidden="true" className="text-zinc-400">·</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                    <Clock className="w-3.5 h-3.5" />
                    ~{item.prepMins} mins
                  </span>
                </>
              )}
            </div>

            <div className="flex items-start justify-between gap-4">
              <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
                {item.name}
              </h2>
              <span className="font-mono tabular-nums text-lg font-bold text-zinc-900 dark:text-zinc-100 shrink-0">
                {formatRupees(item.price)}
              </span>
            </div>
          </div>

          {item.description && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {item.description}
            </p>
          )}

          {item.allergens && (
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 flex items-start gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-zinc-500" />
              <span>
                <strong className="text-zinc-800 dark:text-zinc-200">Ingredients / Allergens:</strong>{' '}
                {item.allergens}
              </span>
            </div>
          )}

          {item.available && (
            <div className="space-y-1.5">
              <label
                htmlFor="item-detail-note"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Special instruction for this dish (optional)
              </label>
              <input
                id="item-detail-note"
                type="text"
                maxLength={80}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Less spicy, extra butter"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 flex items-center gap-3">
          {!item.available ? (
            <button
              type="button"
              disabled
              className="w-full min-h-[48px] rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-500 text-sm font-semibold cursor-not-allowed"
            >
              Currently Sold Out
            </button>
          ) : (
            <>
              <div className="inline-flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 shrink-0">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="min-w-[44px] min-h-[46px] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-l-xl"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center font-mono tabular-nums text-sm font-semibold">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(LIMITS.ITEM_QTY_MAX, q + 1))}
                  aria-label="Increase quantity"
                  className="min-w-[44px] min-h-[46px] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-r-xl"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleSubmit}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-[0.99] text-white text-sm font-semibold transition-all whitespace-nowrap"
              >
                Add to cart · {formatRupees(item.price * qty)}
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
