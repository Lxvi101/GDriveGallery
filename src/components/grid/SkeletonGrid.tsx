/** Loading-state placeholder grid. */
export function SkeletonGrid() {
  // Pre-computed varied aspect ratios so the skeleton echoes a real masonry.
  const tiles = [
    1.5, 0.8, 1.7, 1.2, 0.7, 1.9, 1.0, 1.3, 1.6, 0.9, 1.4, 1.1, 1.8, 0.85, 1.5, 1.2, 1.6, 0.95,
  ];
  return (
    <div className="mx-auto max-w-[1800px] px-4 pt-4">
      <div className="flex flex-wrap gap-2">
        {tiles.map((aspect, i) => {
          const w = Math.round(220 * aspect);
          return (
            <div
              key={i}
              className="bg-surface animate-pulse rounded-[var(--radius-md)]"
              style={{ width: w, height: 220 }}
            />
          );
        })}
      </div>
    </div>
  );
}
