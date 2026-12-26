// Local practice only. Keep one optimal suffix per rank and occupied-fund mask.
// Prefer more awards, then higher-ranked recipients, then lower fund indices.
export const MAX_FUNDS = 8,
  MAX_RANKS = 16;
export function allocate(eligibility: readonly (readonly boolean[])[], exitRank = 0) {
  const n = eligibility.length;
  const m = eligibility[0]?.length ?? 0;
  if (
    !m ||
    m > MAX_FUNDS ||
    n > MAX_RANKS ||
    eligibility.some((row) => row.length !== m) ||
    !Number.isInteger(exitRank) ||
    exitRank < 0 ||
    exitRank > n
  )
    throw new RangeError('Invalid practice round');
  const cache = new Map<number, number[]>();
  const score = (a: number[]) => a.filter((f) => f >= 0).length;
  function better(a: number[], b: number[]) {
    const diff = score(a) - score(b);
    if (diff) return diff > 0;
    const different = a.findIndex((f, i) => (f >= 0) !== (b[i]! >= 0));
    if (different >= 0) return a[different]! >= 0;
    const tie = a.findIndex((f, i) => f !== b[i]);
    return tie >= 0 && a[tie]! < b[tie]!;
  }
  function next(index: number, mask: number): number[] {
    if (index === n) return [];
    const key = index * (1 << m) + mask;
    const known = cache.get(key);
    if (known) return known;
    let best = [-1, ...next(index + 1, mask)];
    if (index + 1 !== exitRank)
      eligibility[index]!.forEach((allowed, f) => {
        if (!allowed || mask & (1 << f)) return;
        const option = [f, ...next(index + 1, mask | (1 << f))];
        if (better(option, best)) best = option;
      });
    cache.set(key, best);
    return best;
  }
  return next(0, 0);
}
