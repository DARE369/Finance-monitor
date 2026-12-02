/**
 * Money is always an integer number of kobo (minor units). No floats, ever.
 * See docs/03-calculation-spec.md §0 and docs/00-decisions.md D18/D19.
 */

export type Kobo = number;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

export function assertKobo(value: number, label = "amount"): Kobo {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} must be a safe integer number of kobo, got ${value}`);
  }
  return value;
}

export function add(a: Kobo, b: Kobo): Kobo {
  return assertKobo(assertKobo(a) + assertKobo(b), "sum");
}

export function sub(a: Kobo, b: Kobo): Kobo {
  return assertKobo(assertKobo(a) - assertKobo(b), "difference");
}

export function sum(values: readonly Kobo[]): Kobo {
  let total = 0;
  for (const v of values) total = add(total, v);
  return total;
}

/** floor(a / b) for integers, correct for negatives too. b must be > 0. */
export function floorDiv(a: Kobo, b: number): Kobo {
  assertKobo(a);
  if (!Number.isSafeInteger(b) || b <= 0) throw new MoneyError(`divisor must be a positive integer, got ${b}`);
  return Number(floorDivBig(BigInt(a), BigInt(b)));
}

function floorDivBig(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}

export function max0(a: Kobo): Kobo {
  return a < 0 ? 0 : a;
}

/**
 * Split `total` across `weights` using the largest-remainder method.
 * Outputs always sum exactly to `total`. Ties on remainder go to the lowest index (D19).
 */
export function allocate(total: Kobo, weights: readonly number[]): Kobo[] {
  assertKobo(total, "total");
  if (total < 0) throw new MoneyError("cannot allocate a negative total");
  if (weights.length === 0) throw new MoneyError("weights must not be empty");
  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) throw new MoneyError("weights must be non-negative integers");
  }
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum === 0) throw new MoneyError("weights must not all be zero");

  const T = BigInt(total);
  const S = BigInt(weightSum);
  const base: bigint[] = [];
  const rem: bigint[] = [];
  for (const w of weights) {
    const scaled = T * BigInt(w);
    base.push(scaled / S);
    rem.push(scaled % S);
  }
  const leftover = Number(T - base.reduce((a, b) => a + b, 0n));
  const order = rem
    .map((r, i) => ({ r, i }))
    .sort((x, y) => (x.r === y.r ? x.i - y.i : x.r > y.r ? -1 : 1));
  const out = base.map((b) => Number(b));
  for (let k = 0; k < leftover; k++) {
    const target = order[k];
    if (target) out[target.i] = (out[target.i] ?? 0) + 1;
  }
  return out;
}

/**
 * Integer threshold check: has `used` reached `pct` percent of `limit`? (D18)
 * A limit of 0 is considered reached by any usage greater than 0, and at 0 usage for pct<=0.
 */
export function reachedPercent(used: Kobo, limit: Kobo, pct: number): boolean {
  assertKobo(used, "used");
  assertKobo(limit, "limit");
  if (!Number.isSafeInteger(pct) || pct < 0) throw new MoneyError("pct must be a non-negative integer");
  return BigInt(used) * 100n >= BigInt(limit) * BigInt(pct);
}

/** Format kobo as ₦1,234.56. Presentation boundary only — never feed this back into calculations. */
export function formatNaira(kobo: Kobo, opts: { symbol?: boolean } = {}): string {
  assertKobo(kobo);
  const negative = kobo < 0;
  const abs = BigInt(kobo < 0 ? -kobo : kobo);
  const naira = abs / 100n;
  const cents = (abs % 100n).toString().padStart(2, "0");
  const grouped = naira.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const symbol = opts.symbol === false ? "" : "₦";
  return `${negative ? "-" : ""}${symbol}${grouped}.${cents}`;
}

/**
 * Parse a user/bank-entered naira amount into kobo without floating point.
 * Accepts "1,234.56", "₦1234", "NGN 50", "(500.00)" (negative), "-20". More than 2 decimals is an error.
 */
export function parseNairaToKobo(input: string): Kobo {
  let s = input.trim();
  if (s === "") throw new MoneyError("empty amount");
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/^(₦|NGN|N)\s*/i, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1).trim();
    s = s.replace(/^(₦|NGN|N)\s*/i, "");
  }
  if (!/^\d{1,3}(,\d{3})*(\.\d+)?$|^\d+(\.\d+)?$/.test(s)) {
    throw new MoneyError(`unparseable amount: "${input}"`);
  }
  const [intPart = "0", frac = ""] = s.replace(/,/g, "").split(".");
  if (frac.length > 2) throw new MoneyError(`amount has more than 2 decimal places: "${input}"`);
  const kobo = BigInt(intPart) * 100n + BigInt(frac.padEnd(2, "0") || "0");
  if (kobo > BigInt(Number.MAX_SAFE_INTEGER)) throw new MoneyError("amount too large");
  const n = Number(kobo);
  return negative ? -n : n;
}

/** ₦ → kobo for literals in tests and seeds: naira(1234.5) is NOT allowed (float); pass integer naira. */
export function naira(wholeNaira: number): Kobo {
  if (!Number.isSafeInteger(wholeNaira)) throw new MoneyError("naira() takes whole naira; use parseNairaToKobo for decimals");
  return assertKobo(wholeNaira * 100);
}
