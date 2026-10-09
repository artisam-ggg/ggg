/** Referee-assisted draw: unbiased sampling without replacement, using Web Crypto. */
export function selectRandomWinners(
  participants: readonly string[],
  count: number,
  randomUint32: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]!,
): string[] {
  const candidates = [...new Set(participants)];
  if (!Number.isInteger(count) || count < 1 || count > 10 || candidates.length < count) {
    throw new Error("Not enough distinct confirmed participants for the payout ranks");
  }
  for (let i = 0; i < count; i++) {
    const remaining = candidates.length - i;
    const limit = 0x100000000 - (0x100000000 % remaining);
    let value: number;
    do {
      value = randomUint32();
      if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
        throw new Error("Random source must return an unsigned 32-bit integer");
      }
    } while (value >= limit);
    const selected = i + (value % remaining);
    [candidates[i], candidates[selected]] = [candidates[selected]!, candidates[i]!];
  }
  return candidates.slice(0, count);
}
