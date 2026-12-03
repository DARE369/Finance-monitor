/** Spending-limit states and spend checks. See docs/04-limit-state-machine.md. */
import { add, assertKobo, reachedPercent, type Kobo } from "../money/money";

export type LimitState = "ok" | "notice" | "warning" | "restricted" | "exceeded";

/** State is a pure function of usage and limit (never stored). Thresholds default to 50/80 (100 is fixed). */
export function limitState(used: Kobo, limit: Kobo, thresholds: { notice: number; warning: number } = { notice: 50, warning: 80 }): LimitState {
  assertKobo(used, "used");
  assertKobo(limit, "limit");
  if (used > limit) return "exceeded";
  if (used === limit) return "restricted"; // also covers limit 0 with nothing spent: nothing may be spent
  if (reachedPercent(used, limit, thresholds.warning)) return "warning";
  if (reachedPercent(used, limit, thresholds.notice)) return "notice";
  return "ok";
}

export interface LimitRule {
  id: string;
  label: string;
  limit: Kobo;
  /** Usage in the rule's window BEFORE the proposed spending. */
  used: Kobo;
  /** The part of the proposed spending that this rule covers (e.g. only discretionary splits). */
  proposed: Kobo;
}

export interface Breach {
  id: string;
  label: string;
  limit: Kobo;
  usedAfter: Kobo;
  over: Kobo;
}

/** Which limits would the proposed spending push past 100%? A rule the proposal does not touch (proposed = 0) is never reported. */
export function breaches(rules: readonly LimitRule[]): Breach[] {
  const out: Breach[] = [];
  for (const r of rules) {
    if (r.proposed <= 0) continue;
    const usedAfter = add(r.used, r.proposed);
    if (usedAfter > r.limit) out.push({ id: r.id, label: r.label, limit: r.limit, usedAfter, over: usedAfter - r.limit });
  }
  return out;
}
