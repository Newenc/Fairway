import type { Address } from "viem";
import { useReadContract } from "wagmi";
import { RIDE_ADDRESS, ride } from "./lib/ride";
import type { Tx } from "./lib/useTx";
import { Amount, Button, Row, Rows } from "./ui";
import { amountOnly, usdc } from "./ui/format";

export function DriverBalance({ address, canAct, tx, onWithdraw }: {
  address: Address;
  canAct: boolean;
  tx: Tx;
  onWithdraw: () => void;
}) {
  const balance = useReadContract({
    ...ride,
    functionName: "owed",
    args: [address],
    query: { enabled: !!RIDE_ADDRESS, refetchInterval: 8_000 },
  });
  if (!RIDE_ADDRESS || balance.data === undefined) return null;

  return (
    <section aria-label="Driver balance">
      <h2 className="title">Your balance</h2>
      <Amount value={amountOnly(balance.data)} label="USDC ready to withdraw" />
      <Rows>
        <Row label="Held by the contract">{usdc(balance.data)}</Row>
      </Rows>
      <div className="item-actions">
        <Button
          disabled={!canAct || tx.busy || balance.data === 0n}
          onClick={onWithdraw}
        >
          {balance.data > 0n ? `Withdraw ${usdc(balance.data)}` : "Nothing to withdraw"}
        </Button>
      </div>
    </section>
  );
}
