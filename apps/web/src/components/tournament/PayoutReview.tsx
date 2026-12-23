import { buildPayoutReview, isValidEscrowDistribution } from "@goodgameguild/escrow-sdk";
import { formatStroops } from "@/lib/format-stroops";
import { tokenUnits } from "@/lib/token-amount";

function formatBps(bps: number): string {
  const whole = Math.floor(bps / 100);
  const remainder = bps % 100;
  return remainder === 0 ? `${whole}%` : `${whole}.${remainder.toString().padStart(2, "0")}%`;
}

function parseUnits(value: string): bigint | null {
  try {
    return tokenUnits(value.trim() || "0");
  } catch {
    return null;
  }
}

export interface PayoutReviewProps {
  /** The exact `distribution_bps` vector that will be sent to the deploy transaction. */
  distributionBps: readonly number[];
  asset: "XLM" | "USDC";
  entryMode: "PAID" | "FREE";
  entryFee: string;
  sponsoredPrize: string;
  maxParticipants: string;
}

/**
 * Ordered pre-signing payout review (#437). Every amount comes from the escrow
 * SDK's `buildPayoutReview`, which mirrors the contract's `payout_amounts`
 * (asserted by a shared parity fixture), so the review cannot disagree with
 * what the contract pays for the same pool. No contract calls are made here.
 */
export function PayoutReview({
  distributionBps,
  asset,
  entryMode,
  entryFee,
  sponsoredPrize,
  maxParticipants,
}: PayoutReviewProps) {
  if (!isValidEscrowDistribution([...distributionBps])) {
    return (
      <section aria-labelledby="payout-review-title" data-testid="payout-review">
        <h3 id="payout-review-title" className="text-base font-semibold text-on-surface">
          Payout review
        </h3>
        <p className="mt-2 text-sm text-error">
          Fix the prize split before signing. Ranks must total exactly 10,000 BPS.
        </p>
      </section>
    );
  }

  const sponsored = parseUnits(sponsoredPrize);
  const fee = entryMode === "FREE" ? 0n : parseUnits(entryFee);
  const cap = /^\d+$/.test(maxParticipants) ? Number(maxParticipants) : Number.NaN;
  const capValid = Number.isInteger(cap) && cap >= distributionBps.length && cap <= 100;

  const atDeployPool = sponsored;
  const fullPool =
    sponsored !== null && fee !== null && capValid ? sponsored + fee * BigInt(cap) : null;
  const atDeploy = atDeployPool === null ? null : buildPayoutReview(atDeployPool, distributionBps);
  const whenFull = fullPool === null ? null : buildPayoutReview(fullPool, distributionBps);
  const amount = (value: bigint | undefined) =>
    value === undefined ? "—" : `${formatStroops(value.toString())} ${asset}`;

  return (
    <section aria-labelledby="payout-review-title" data-testid="payout-review">
      <h3 id="payout-review-title" className="text-base font-semibold text-on-surface">
        Payout review
      </h3>
      <p className="mt-1 text-xs text-on-surface-variant">
        Ranked exactly as signed. Amounts are exact to 7 decimals; rank 1 receives any indivisible
        remainder.
      </p>
      <p className="data-mono mt-2 text-xs text-on-surface-variant" data-testid="payout-vector">
        distribution_bps: [{distributionBps.join(", ")}]
      </p>
      <div
        role="region"
        aria-label="Payout amounts"
        tabIndex={0}
        className="mt-3 overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
      >
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-on-surface-variant">
              <th scope="col" className="py-1 pr-2 font-medium">
                Rank
              </th>
              <th scope="col" className="py-1 pr-2 font-medium">
                Share
              </th>
              <th scope="col" className="py-1 pr-2 text-right font-medium">
                At deployment
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                {capValid ? `When full (${cap})` : "When full"}
              </th>
            </tr>
          </thead>
          <tbody>
            {distributionBps.map((bps, index) => (
              <tr
                key={index}
                className="border-t border-outline-variant"
                data-testid={`payout-review-rank-${index + 1}`}
              >
                <th scope="row" className="py-1.5 pr-2 font-medium text-on-surface">
                  #{index + 1}
                </th>
                <td className="data-mono py-1.5 pr-2 text-on-surface">
                  {formatBps(bps)} <span className="text-xs text-on-surface-variant">({bps})</span>
                </td>
                <td className="data-mono py-1.5 pr-2 text-right text-acid-yellow">
                  {amount(atDeploy?.[index]?.amount)}
                </td>
                <td className="data-mono py-1.5 text-right text-acid-yellow">
                  {amount(whenFull?.[index]?.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-on-surface-variant">
        {atDeployPool === null
          ? "Enter a valid organizer prize to see amounts at deployment."
          : `Pool at deployment: ${amount(atDeployPool)} (organizer prize).`}{" "}
        {fullPool === null
          ? "Enter a valid entry fee and participant cap to see the full-pool payout."
          : `Pool when full: ${amount(fullPool)}.`}{" "}
        Settlement pays from the escrow balance at that time.
      </p>
    </section>
  );
}
