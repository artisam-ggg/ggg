import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildPayoutReview, calculatePayoutAmounts } from "@goodgameguild/escrow-sdk";
import { formatStroops } from "@/lib/format-stroops";
import { PayoutReview, type PayoutReviewProps } from "./PayoutReview";

// The contract test `payout_amounts_match_shared_sdk_parity_fixture` asserts this file,
// so matching it here ties the on-screen review to on-chain `payout_amounts`.
const fixturePath = resolve(
  process.cwd(),
  "../../contracts/escrow/test-fixtures/payout-parity.txt",
);
const I64_MAX = 9_223_372_036_854_775_807n;
const contractCases = readFileSync(fixturePath, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => {
    const [pool, bps, amounts] = line.split(";");
    return {
      line,
      pool: BigInt(pool!),
      bps: bps!.split(",").map(Number),
      amounts: amounts!.split(",").map(BigInt),
    };
  })
  // The form accepts amounts up to the i64 token limit (`tokenUnits`).
  .filter(({ pool }) => pool <= I64_MAX && pool.toString().length <= 19);

const base: PayoutReviewProps = {
  distributionBps: [6_000, 3_000, 1_000],
  asset: "XLM",
  entryMode: "PAID",
  entryFee: "1",
  sponsoredPrize: "0",
  maxParticipants: "10",
};

function cells(rank: number) {
  const row = screen.getByTestId(`payout-review-rank-${rank}`);
  const [share, atDeploy, whenFull] = within(row).getAllByRole("cell");
  return {
    share: share!.textContent,
    atDeploy: atDeploy!.textContent,
    whenFull: whenFull!.textContent,
  };
}

function renderedRanks() {
  return screen.getAllByTestId(/^payout-review-rank-/).map((row) => row.dataset.testid);
}

const MODES: [string, number[]][] = [
  ["winner takes all", [10_000]],
  ["Standard 60/30/10", [6_000, 3_000, 1_000]],
  ["Custom", [5_000, 1_667, 1_667, 1_666]],
];

describe("PayoutReview parity with the SDK payout vector (#437)", () => {
  it.each(MODES)("lists %s ranks in order with share and BPS", (_, bps) => {
    render(<PayoutReview {...base} distributionBps={bps} maxParticipants="10" />);
    expect(renderedRanks()).toEqual(bps.map((_, i) => `payout-review-rank-${i + 1}`));
    expect(screen.getByTestId("payout-vector")).toHaveTextContent(
      `distribution_bps: [${bps.join(", ")}]`,
    );
    bps.forEach((value, i) => expect(cells(i + 1).share).toContain(`(${value})`));
  });

  it.each(MODES)(
    "%s: displayed amounts equal buildPayoutReview for sponsored and full pools",
    (_, bps) => {
      render(
        <PayoutReview
          {...base}
          distributionBps={bps}
          sponsoredPrize="100.0000001"
          entryFee="2.5"
          maxParticipants="7"
        />,
      );
      const sponsored = 1_000_000_001n;
      const full = sponsored + 25_000_000n * 7n;
      const atDeploy = buildPayoutReview(sponsored, bps);
      const whenFull = buildPayoutReview(full, bps);
      bps.forEach((_, i) => {
        expect(cells(i + 1).atDeploy).toBe(`${formatStroops(atDeploy[i]!.amount.toString())} XLM`);
        expect(cells(i + 1).whenFull).toBe(`${formatStroops(whenFull[i]!.amount.toString())} XLM`);
      });
      expect(screen.getByText(/when full \(7\)/i)).toBeInTheDocument();
    },
  );

  it.each(contractCases)("matches the contract fixture $line", ({ pool, bps, amounts }) => {
    render(
      <PayoutReview
        {...base}
        distributionBps={bps}
        entryMode="FREE"
        sponsoredPrize={formatStroops(pool.toString())}
        maxParticipants="10"
      />,
    );
    amounts.forEach((amount, i) => {
      expect(cells(i + 1).atDeploy).toBe(`${formatStroops(amount.toString())} XLM`);
      expect(cells(i + 1).whenFull).toBe(`${formatStroops(amount.toString())} XLM`);
    });
    expect(contractCases.length).toBeGreaterThanOrEqual(50);
  });

  it("shows stroop-precision dust on rank 1 and uses the selected asset", () => {
    render(<PayoutReview {...base} asset="USDC" sponsoredPrize="0.0000001" entryMode="FREE" />);
    expect(cells(1).atDeploy).toBe("0.0000001 USDC");
    expect(cells(2).atDeploy).toBe("0.0000000 USDC");
    expect(cells(3).atDeploy).toBe("0.0000000 USDC");
    expect(calculatePayoutAmounts(1n, [6_000, 3_000, 1_000])).toEqual([1n, 0n, 0n]);
  });

  it("handles the largest accepted token amount without floating point", () => {
    render(<PayoutReview {...base} sponsoredPrize="922337203685.4775807" entryMode="FREE" />);
    const expected = calculatePayoutAmounts(I64_MAX, [6_000, 3_000, 1_000]);
    expect(cells(1).atDeploy).toBe(`${formatStroops(expected[0]!.toString())} XLM`);
    expect(cells(3).atDeploy).toBe("92233720368.5477580 XLM");
  });

  it("explains missing amounts instead of guessing them", () => {
    render(
      <PayoutReview {...base} sponsoredPrize="abc" entryFee="1.12345678" maxParticipants="2" />,
    );
    expect(cells(1).atDeploy).toBe("—");
    expect(cells(1).whenFull).toBe("—");
    expect(screen.getByText(/enter a valid organizer prize/i)).toBeInTheDocument();
    expect(screen.getByText(/enter a valid entry fee and participant cap/i)).toBeInTheDocument();
  });

  it("refuses to review an invalid vector", () => {
    render(<PayoutReview {...base} distributionBps={[6_000, 3_000, 999]} />);
    expect(screen.queryByTestId("payout-review-rank-1")).not.toBeInTheDocument();
    expect(screen.getByText(/must total exactly 10,000 bps/i)).toBeInTheDocument();
  });
});
