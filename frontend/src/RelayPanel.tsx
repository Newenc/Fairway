import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { getRelayMessages, requestRelaySession, sendRelayMessage, subscribeRelayMessages, type RelayMessage } from "./lib/relay";
import { supabase } from "./lib/supabase";
import { loadTrip } from "./lib/trip";
import { Button, Note } from "./ui";

interface Props {
  rideId: bigint;
  passenger: Address;
  driver: Address;
  status: number;
  voucherKey?: Address;
}

/** Wallet authentication is an explicit action; on-chain actions never depend on the relay. */
export function RelayPanel({ rideId, passenger, driver, status, voucherKey }: Props) {
  const { address } = useAccount();
  const [messages, setMessages] = useState<RelayMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [text, setText] = useState("");
  const [pickup, setPickup] = useState(() => {
    const point = voucherKey && loadTrip(voucherKey)?.pickup;
    return point ? `${point.lat}, ${point.lng}` : "";
  });
  const isPassenger = address?.toLowerCase() === passenger.toLowerCase();
  const participant = isPassenger || address?.toLowerCase() === driver.toLowerCase();
  const prePickup = status === 2 || status === 3;
  const identity = `${address?.toLowerCase()}:${rideId}`;
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const refresh = useCallback(async () => {
    const rows = await getRelayMessages(rideId);
    if (currentIdentity.current === identity) setMessages(rows.filter((row) => row.kind !== "voucher"));
  }, [rideId, identity]);

  useEffect(() => {
    setConnected(false);
    setMessages([]);
    setError(undefined);
  }, [address, rideId]);

  useEffect(() => {
    if (!connected) return;
    let stopped = false;
    const reload = () => { void refresh().catch((cause: unknown) => { if (!stopped) setError(message(cause)); }); };
    reload();
    const stop = subscribeRelayMessages(rideId, reload);
    const timer = window.setInterval(reload, 8_000);
    return () => { stopped = true; stop(); window.clearInterval(timer); };
  }, [connected, rideId, refresh]);

  async function connect() {
    setBusy(true);
    setError(undefined);
    try {
      await requestRelaySession();
      await refresh();
      if (currentIdentity.current === identity) setConnected(true);
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }

  async function send(kind: "chat" | "pickup_address", body: string) {
    if (!body.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      await sendRelayMessage(rideId, kind, body.trim());
      if (kind === "chat") setText("");
      await refresh();
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }

  if (!participant || status < 2 || status > 4) return null;
  if (!supabase) return <Note>The private relay is not set up. Exchange the pickup details directly; pickup and wallet payment still work.</Note>;
  return (
    <section aria-label="Private ride messages">
      <h3>{prePickup ? "Find each other" : "Payment channel"}</h3>
      {!connected ? (
        <>
          <p className="hint">Sign a free wallet message to open this ride's private channel.</p>
          <Button small disabled={busy} onClick={() => void connect()}>{busy ? "Connecting…" : "Connect private channel"}</Button>
        </>
      ) : prePickup ? (
        <>
          {isPassenger && <label className="field">Exact pickup address
            <input value={pickup} maxLength={1000} onChange={(event) => setPickup(event.target.value)} autoComplete="off" />
            <Button small disabled={busy || !pickup.trim()} onClick={() => void send("pickup_address", pickup)}>Share pickup with driver</Button>
          </label>}
          <ul className="list" aria-live="polite">
            {messages.map((row) => <li key={String(row.id)}>
              <strong>{row.kind === "pickup_address" ? "Pickup" : row.sender.toLowerCase() === address?.toLowerCase() ? "You" : "Your ride partner"}</strong>
              <p>{row.body}</p>
            </li>)}
          </ul>
          <form onSubmit={(event) => { event.preventDefault(); void send("chat", text); }}>
            <label className="field">Message before pickup
              <input value={text} maxLength={1000} onChange={(event) => setText(event.target.value)} autoComplete="off" />
            </label>
            <Button small type="submit" disabled={busy || !text.trim()}>Send message</Button>
          </form>
        </>
      ) : <p className="hint">Private payment channel connected. Chat is closed once the ride starts.</p>}
      {error && <p className="hint bad" role="alert">{error} On-chain pickup and payment remain available.</p>}
    </section>
  );
}

function message(cause: unknown) { return cause instanceof Error ? cause.message : "The private relay is unavailable."; }
