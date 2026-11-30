export function VegMark({ isVeg, showLabel = false }: { isVeg: boolean; showLabel?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 shrink-0"
      aria-label={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      title={isVeg ? 'Veg' : 'Non-Veg'}
    >
      <span
        className={`w-3.5 h-3.5 rounded-[3px] border-[1.5px] flex items-center justify-center ${
          isVeg
            ? 'border-emerald-600 dark:border-emerald-500'
            : 'border-rose-600 dark:border-rose-500'
        }`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            isVeg ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-rose-600 dark:bg-rose-500'
          }`}
        />
      </span>
      {showLabel && (
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          {isVeg ? 'Veg' : 'Non-Veg'}
        </span>
      )}
    </span>
  );
}
