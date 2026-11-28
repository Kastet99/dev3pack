import type { Side } from "@/contracts/api";

/**
 * Taste Gap = percent of human votes against Byte's lean, whole number 0-100.
 * Null when there are no votes. Always show it next to the sample size.
 */
export function tasteGap(votes: { a: number; b: number; total: number }, lean: Side): number | null {
  if (votes.total === 0) return null;
  const against = lean === "a" ? votes.b : votes.a;
  return Math.round((against / votes.total) * 100);
}
