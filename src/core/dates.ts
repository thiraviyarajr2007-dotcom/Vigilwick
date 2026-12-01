const MS_PER_DAY = 86_400_000;

/**
 * Civil date (YYYY-MM-DD) to an integer day number.
 * Date.UTC is used only as a calendar conversion; no timezone can enter.
 */
export function toDay(iso: string): number {
  const parts = iso.slice(0, 10).split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 0;
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/** Whole days from `from` to `to`. Future intervals clamp to 0. */
export function daysBetween(from: string, to: string): number {
  return Math.max(0, toDay(to) - toDay(from));
}

export function daysAgo(iso: string, today: string): number {
  return daysBetween(iso, today);
}
