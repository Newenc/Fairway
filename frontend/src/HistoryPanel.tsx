import { useQuery } from "@tanstack/react-query";
import { formatUnits } from "viem";
import { useAccount, usePublicClient, useReadContract } from "wagmi";
import { DEPLOY_BLOCK, RIDE_ADDRESS, ride } from "./lib/ride";
import { rideHistory, type HistoryRide } from "./lib/history";
import { EXPLORER } from "./lib/tx";
import { CHAIN } from "./lib/wagmi";
import { Chip, Status, type ChipKind } from "./ui";

const OUTCOME: Record<HistoryRide["outcome"], string> = {
  open: "Open",
  paid: "Paid",
  cancelled: "Cancelled",
  "no-show": "No-show",
};

const CHIP: Record<HistoryRide["outcome"], ChipKind> = { open: "wait", paid: "done", cancelled: "off", "no-show": "off" };

const EVENT: Record<string, string> = {
  RideRequested: "Requested",
  RideAccepted: "Accepted",
  DriverArrived: "Driver arrived",
  RideStarted: "Picked up",
  Claimed: "Claimed",
  RideCompleted: "Paid",
  RideCancelled: "Cancelled",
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
    <>
      <Status sub="Rebuilt from the contract's events only: there is no database of rides.">Your rides</Status>
      {!address && <p className="hint">Connect a wallet to see its rides.</p>}
      {history.error && <p className="hint bad" role="alert">{history.error.message}</p>}
      {history.isLoading && <p className="hint">Reading the events...</p>}
      {history.data?.length === 0 && <p className="hint">No ride yet for this wallet.</p>}
      <ul className="list">
        {history.data?.map((r) => (
          <li key={r.id.toString()}>
            <div className="item-head">
              <span>Ride {r.id.toString()}, as {r.role}</span>
              <Chip kind={CHIP[r.outcome]}>{OUTCOME[r.outcome]}</Chip>
            </div>
            <p className="hint">
              {date(r.requestedAt)}, fare {usdc(r.fare)}
              <Amount r={r} />
            </p>
            <ol className="events">
              {r.events.map((e) => (
                <li key={`${e.txHash}-${e.eventName}`}>
                  {EXPLORER ? (
                    <a href={`${EXPLORER}/tx/${e.txHash}`} target="_blank" rel="noreferrer">{EVENT[e.eventName] ?? e.eventName}</a>
                  ) : (
                    EVENT[e.eventName] ?? e.eventName
                  )}
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </>
  );
}
