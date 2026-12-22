/** Helpers for the speed demo page. */

export type Side = "wordpress" | "nextjs";

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 1530 -> "1.53 s", 6.2 -> "6 ms" */
export function formatTime(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.max(1, Math.round(ms))} ms`;
}

/** The result in words. Never claims a win that was not measured. */
export function verdict(wordpress: number, nextjs: number): string {
  if (nextjs < wordpress * 0.9) return `Next.js answered ${formatTime(wordpress - nextjs)} sooner.`;
  if (wordpress < nextjs * 0.9) return `WordPress answered ${formatTime(nextjs - wordpress)} sooner this time.`;
  return "Both answered in about the same time.";
}
