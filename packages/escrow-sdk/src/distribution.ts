const TOTAL_BPS = 10_000;
const MAX_WINNERS = 10;

export const isValidEscrowDistribution = (values: unknown): values is number[] =>
  Array.isArray(values) &&
  values.length >= 1 &&
  values.length <= MAX_WINNERS &&
  values.every((value) => Number.isInteger(value) && value > 0 && value <= TOTAL_BPS) &&
  values.reduce((sum, value) => sum + value, 0) === TOTAL_BPS;

/** Divide the BPS remaining after first place equally, assigning extra BPS by rank. */
export function calculateEqualPayoutDistribution(
  firstPlaceBps: number,
  winnerCount: number,
): number[] {
  if (!Number.isInteger(winnerCount) || winnerCount < 1 || winnerCount > MAX_WINNERS) {
    throw new RangeError("Winner count must be an integer from 1 to 10");
  }
  if (winnerCount === 1) return [TOTAL_BPS];
  if (!Number.isInteger(firstPlaceBps)) {
    throw new RangeError("First place must be a whole number of basis points");
  }

  const remaining = TOTAL_BPS - firstPlaceBps;
  const otherRanks = winnerCount - 1;
  if (firstPlaceBps <= 0 || remaining < otherRanks) {
    throw new RangeError("First place must leave at least one basis point for every other rank");
  }

  const equalShare = Math.floor(remaining / otherRanks);
  const extraBps = remaining % otherRanks;
  return [
    firstPlaceBps,
    ...Array.from({ length: otherRanks }, (_, index) => equalShare + (index < extraBps ? 1 : 0)),
  ];
}

/** Divide the BPS remaining after first place using descending rank weights. */
export function calculateDescendingPayoutDistribution(
  firstPlaceBps: number,
  winnerCount: number,
): number[] {
  if (!Number.isInteger(winnerCount) || winnerCount < 1 || winnerCount > MAX_WINNERS) {
    throw new RangeError("Winner count must be an integer from 1 to 10");
  }
  if (winnerCount === 1) return [TOTAL_BPS];
  if (!Number.isInteger(firstPlaceBps)) {
    throw new RangeError("First place must be a whole number of basis points");
  }

  const remaining = TOTAL_BPS - firstPlaceBps;
  const otherRanks = winnerCount - 1;
  if (firstPlaceBps <= 0 || remaining < otherRanks) {
    throw new RangeError("First place must leave at least one basis point for every other rank");
  }

  const weightTotal = (otherRanks * (otherRanks + 1)) / 2;
  let shares = Array.from({ length: otherRanks }, (_, index) =>
    Math.floor((remaining * (otherRanks - index)) / weightTotal),
  );
  if (shares.includes(0)) {
    // Extremely small remainders still reserve one BPS for every winning rank.
    const distributable = remaining - otherRanks;
    shares = shares.map(
      (_, index) => 1 + Math.floor((distributable * (otherRanks - index)) / weightTotal),
    );
  }

  const extraBps = remaining - shares.reduce((sum, value) => sum + value, 0);
  for (let index = 0; index < extraBps; index += 1) shares[index]! += 1;

  if (shares[0]! > firstPlaceBps) {
    throw new RangeError("First place must be at least as large as second place");
  }

  return [firstPlaceBps, ...shares];
}

const I128_MAX = (1n << 127n) - 1n;

/**
 * Exact per-rank payout amounts (smallest token units, 7-decimal stroops for
 * XLM/USDC SACs) that the escrow contract's `payout_amounts` pays for `pool`.
 * Each rank receives floor(pool × bps / 10,000); the indivisible remainder
 * ("dust") goes to rank 1. Same integer steps as the contract, no floats.
 */
export function calculatePayoutAmounts(pool: bigint, distributionBps: readonly number[]): bigint[] {
  if (typeof pool !== "bigint" || pool < 0n || pool > I128_MAX) {
    throw new RangeError("Pool must be a nonnegative i128");
  }
  if (!isValidEscrowDistribution([...distributionBps])) {
    throw new RangeError("Distribution must be 1–10 positive integer BPS summing to 10,000");
  }
  const whole = pool / BigInt(TOTAL_BPS);
  const remainder = pool % BigInt(TOTAL_BPS);
  const amounts = distributionBps.map(
    (bps) => whole * BigInt(bps) + (remainder * BigInt(bps)) / BigInt(TOTAL_BPS),
  );
  const distributed = amounts.reduce((sum, amount) => sum + amount, 0n);
  amounts[0]! += pool - distributed;
  return amounts;
}

export interface PayoutReviewRow {
  /** 1-based rank, in payout order. */
  rank: number;
  bps: number;
  amount: bigint;
}

/** Rank-ordered review rows for a distribution vector, built from `calculatePayoutAmounts`. */
export function buildPayoutReview(
  pool: bigint,
  distributionBps: readonly number[],
): PayoutReviewRow[] {
  const amounts = calculatePayoutAmounts(pool, distributionBps);
  return distributionBps.map((bps, index) => ({ rank: index + 1, bps, amount: amounts[index]! }));
}
