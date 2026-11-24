import type { NoShowOutcome } from "./lib/driver";
import { Chip, Row, Rows, Status } from "./ui";
import { usdc } from "./ui/format";

export function DriverNoShowOutcome({ outcome, cancelFee, bond }: {
  outcome?: NoShowOutcome;
  cancelFee: bigint;
  bond: bigint;
}) {
  if (!outcome) {
    return <Status sub="Checking how this no-show claim ended...">No-show closed</Status>;
  }
  if (outcome === "contested") {
    return (
      <section aria-label="Contested no-show outcome">
        <Status sub="The passenger contested the claim. The contract destroyed the fee and your bond.">
          No-show claim contested
        </Status>
        <Chip kind="bad">Destroyed, goes to no one</Chip>
        <Rows>
          <Row label="Cancel fee destroyed">{usdc(cancelFee)}</Row>
          <Row label="Your bond destroyed">{usdc(bond)}</Row>
          <Row label="You received">{usdc(0n)}</Row>
        </Rows>
      </section>
    );
  }
  return (
    <section aria-label="Finalized no-show outcome">
      <Status sub="The challenge window closed without a contest, so the claim was paid.">
        No-show fee paid
      </Status>
      <Rows>
        <Row label="No-show fee">{usdc(cancelFee)}</Row>
        <Row label="Bond returned">{usdc(bond)}</Row>
        <Row label="Added to your balance">{usdc(cancelFee + bond)}</Row>
      </Rows>
    </section>
  );
}
