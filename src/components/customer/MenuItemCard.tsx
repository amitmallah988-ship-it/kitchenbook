import { useEffect, useRef, useState } from 'react';
import { Clock, Flame, Minus, Plus, UtensilsCrossed } from 'lucide-react';
import { VegMark } from '../VegMark';
import { formatRupees, formatSpiceLabel, getSafeImageUrl, LIMITS } from '../../lib/validation';
import type { MenuItem } from '../../types';

interface MenuItemCardProps {
  item: MenuItem;
  qtyInCart: number;
  onOpenDetail: (item: MenuItem) => void;
  onAdd: (item: MenuItem) => void;
  onIncrement: (item: MenuItem) => void;
  onDecrement: (item: MenuItem) => void;
}

export function MenuItemCard({
  item,
  qtyInCart,
  onOpenDetail,
  onAdd,
  onIncrement,
  onDecrement,
}: MenuItemCardProps) {
  const safeImg = getSafeImageUrl(item.imageUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
  }, [safeImg]);

  useEffect(() => {
    if (safeImg && imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [safeImg]);

  const showImage = Boolean(safeImg && !imgFailed);
  const spiceLabel = formatSpiceLabel(item.spiceLevel);

  return (
    <article
      onClick={() => onOpenDetail(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenDetail(item);
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`View details for ${item.name}`}
      className={`animate-fade-in cursor-pointer text-left flex gap-3.5 p-4 rounded-2xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
        item.available
          ? 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
          : 'bg-zinc-100/80 dark:bg-zinc-900/50 border-zinc-200/70 dark:border-zinc-800/60 opacity-65'
      }`}
    >
      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <VegMark isVeg={item.isVeg} />
            {item.bestseller && (
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                Bestseller
              </span>
            )}
            {!item.available && (
              <span className="text-[11px] font-semibold text-red-600 dark:text-red-400 whitespace-nowrap">
                Sold out
              </span>
            )}
          </div>

          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-1">
            {item.name}
          </h3>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-mono tabular-nums text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {formatRupees(item.price)}
            </span>
            {spiceLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Flame className={`w-3 h-3 ${item.spiceLevel === 'hot' ? 'text-rose-500' : 'text-amber-500'}`} />
                  {spiceLabel}
                </span>
              </>
            )}
            {item.prepMins > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Clock className="w-3 h-3" />
                  {item.prepMins}m
                </span>
              </>
            )}
          </div>

          {item.description && (
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
              {item.description}
            </p>
          )}
        </div>

        <div className="pt-1" onClick={(e) => e.stopPropagation()}>
          {!item.available ? (
            <button
              type="button"
              disabled
              className="min-h-[40px] px-4 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-500 cursor-not-allowed whitespace-nowrap"
            >
              Sold out
            </button>
          ) : qtyInCart === 0 ? (
            <button
              type="button"
              onClick={() => onAdd(item)}
              className="min-h-[42px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          ) : (
            <div className="inline-flex items-center rounded-xl border border-amber-600 dark:border-amber-500 bg-amber-50/70 dark:bg-amber-950/40 overflow-hidden">
              <button
                type="button"
                onClick={() => onDecrement(item)}
                aria-label={`Decrease quantity of ${item.name}`}
                className="min-w-[42px] min-h-[42px] flex items-center justify-center text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="min-w-[28px] text-center font-mono tabular-nums text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {qtyInCart}
              </span>
              <button
                type="button"
                onClick={() => onIncrement(item)}
                disabled={qtyInCart >= LIMITS.ITEM_QTY_MAX}
                aria-label={`Increase quantity of ${item.name}`}
                className="min-w-[42px] min-h-[42px] flex items-center justify-center text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-40 transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Food Image or Loading / Missing Placeholder */}
      <div className="relative w-24 h-24 sm:w-28 sm:h-28 aspect-square rounded-xl overflow-hidden shrink-0 bg-gradient-to-br from-stone-100 to-stone-200 dark:from-zinc-800 dark:to-zinc-900 border border-zinc-200/70 dark:border-zinc-700/70 flex items-center justify-center text-center">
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
              loading="lazy"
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
          <div className="p-2 flex flex-col items-center justify-center gap-1 text-zinc-400 dark:text-zinc-500">
            <UtensilsCrossed className="w-6 h-6 opacity-70" />
            <span className="text-[10px] font-medium leading-tight line-clamp-1">
              {item.category}
            </span>
          </div>
        )}
      </div>
    </article>
  );
}
