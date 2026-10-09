/** Supported XLM/USDC SAC amounts use seven decimal places. No floating point. */
export function tokenUnits(value: string): bigint {
  if (!/^\d{1,12}(\.\d{1,7})?$/.test(value))
    throw new Error("Amount must be nonnegative with at most 7 decimal places");
  const [whole = "0", fraction = ""] = value.split(".");
  const units = BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, "0"));
  if (units > 9_223_372_036_854_775_807n) throw new Error("Amount exceeds the supported limit");
  return units;
}
