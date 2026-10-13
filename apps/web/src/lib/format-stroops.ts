export function formatStroops(stroops: string): string {
  const amount = BigInt(stroops);
  return `${amount / 10_000_000n}.${(amount % 10_000_000n).toString().padStart(7, "0")}`;
}

/** Formats token amounts cleanly by trimming trailing zeros from decimal fraction */
export function formatAmount(stroops: string): string {
  const amount = BigInt(stroops);
  const whole = amount / 10_000_000n;
  const fracRaw = (amount % 10_000_000n).toString().padStart(7, "0");
  const frac = fracRaw.replace(/0+$/, "");
  return frac.length > 0 ? `${whole}.${frac}` : whole.toString();
}
