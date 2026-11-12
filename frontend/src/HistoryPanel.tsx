import { useQuery } from "@tanstack/react-query";
import { formatUnits } from "viem";
import { useAccount, usePublicClient, useReadContract } from "wagmi";
import { DEPLOY_BLOCK, RIDE_ADDRESS, ride } from "./lib/ride";
import { rideHistory, type HistoryRide } from "./lib/history";
import { EXPLORER } from "./lib/tx";
import { CHAIN } from "./lib/wagmi";

const OUTCOME: Record<HistoryRide["outcome"], string> = {
  open: "Open",
  paid: "Paid",
  cancelled: "Cancelled",
  "no-show": "No-show",
  disputed: "Disputed",
  ruled: "Ruled",
};

const EVENT: Record<string, string> = {
  RideRequested: "Requested",
  RideAccepted: "Accepted",
  DriverArrived: "Driver arrived",
  RideStarted: "Picked up",
  Claimed: "Claimed",
  Disputed: "Disputed",
  RideCompleted: "Paid",
  RideCancelled: "Cancelled",
  Ruled: "Ruled",
};

function usdc(value: bigint) {
  return `${Number(formatUnits(value, 6)).toLocaleString(undefined, { maximumFractionDigits: 4 })} USDC`;
}

function date(seconds?: number) {
  return seconds ? new Date(seconds * 1000).toLocaleString() : "...";
}

function Amount({ r }: { r: HistoryRide }) {
  if (r.amount === undefined) return null;
  if (r.role === "passenger") return <>, you paid {usdc(r.amount)}</>;
  return r.amount < 0n ? <>, you lost your bond of {usdc(-r.amount)}</> : <>, you earned {usdc(r.amount)}</>;
}

export function HistoryPanel() {
  const { address } = useAccount();
  const client = usePublicClient({ chainId: CHAIN.id });
  const config = useReadContract({ ...ride, functionName: "getConfig", query: { enabled: !!RIDE_ADDRESS } });
  const bond = config.data?.driverBond;

  const history = useQuery({
    queryKey: ["rideHistory", CHAIN.id, RIDE_ADDRESS, address],
    queryFn: () => rideHistory(client!, RIDE_ADDRESS!, DEPLOY_BLOCK, address!, bond!),
    enabled: !!client && !!RIDE_ADDRESS && !!address && bond !== undefined,
    refetchInterval: 30_000,
  });

  return (
    <section>
      <h2>History</h2>
      <p className="hint">Rebuilt only from the contract's events: there is no database of rides.</p>
      {!address && <p>Connect a wallet to see its rides.</p>}
      {history.error && <p className="bad" role="alert">{history.error.message}</p>}
      {history.isLoading && <p>Reading events...</p>}
      {history.data?.length === 0 && <p>No ride yet for this wallet.</p>}
      <ul className="ride-list">
        {history.data?.map((r) => (
          <li key={r.id.toString()}>
            <strong>
              Ride #{r.id.toString()}: {OUTCOME[r.outcome]}
            </strong>{" "}
            as {r.role}
            <div className="hint">
              {date(r.requestedAt)}, fare {usdc(r.fare)}
              <Amount r={r} />
            </div>
            <ol className="events">
              {r.events.map((e) => (
                <li key={`${e.txHash}-${e.eventName}`}>
                  {EVENT[e.eventName] ?? e.eventName}{" "}
                  {EXPLORER ? <a href={`${EXPLORER}/tx/${e.txHash}`} target="_blank" rel="noreferrer">tx</a> : <code>{e.txHash.slice(0, 10)}</code>}
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </section>
  );
}
