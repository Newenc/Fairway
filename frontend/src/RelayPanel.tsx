import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { getRelayMessages, requestRelaySession, sendRelayMessage, subscribeRelayMessages, type RelayMessage } from "./lib/relay";
import { supabase } from "./lib/supabase";
import { loadTrip } from "./lib/trip";
import { Button, Icon, Note } from "./ui";
import { sentence } from "./ui/format";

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
  const mine = (row: RelayMessage) => row.sender.toLowerCase() === address?.toLowerCase();
  const failure = error && <p className="hint bad" role="alert">{sentence(error)} On-chain pickup and payment remain available.</p>;

  if (!prePickup) {
    return (
      <section className="channel" aria-label="Private payment channel">
        {connected ? (
          <p className="channel-state"><i className="dot" />Private payment channel connected. Chat is closed once the ride starts.</p>
        ) : (
          <>
            <p className="channel-state">Sign a free wallet message to open this ride's private payment channel.</p>
            <Button small disabled={busy} onClick={() => void connect()}>{busy ? "Connecting…" : "Connect private channel"}</Button>
          </>
        )}
        {failure}
      </section>
    );
  }

  return (
    <section aria-label="Private ride messages">
      <h3 className="title">Find each other</h3>
      {!connected ? (
        <div className="chat chat-closed">
          <p>Share the exact pickup spot and chat before the ride. Opening the channel is a free wallet signature.</p>
          <Button small disabled={busy} onClick={() => void connect()}>{busy ? "Connecting…" : "Connect private channel"}</Button>
        </div>
      ) : (
        <div className="chat">
          {isPassenger && (
            <form className="chat-row" onSubmit={(event) => { event.preventDefault(); void send("pickup_address", pickup); }}>
              <input aria-label="Exact pickup address" placeholder="Exact pickup spot" value={pickup} maxLength={1000} onChange={(event) => setPickup(event.target.value)} autoComplete="off" />
              <Button small type="submit" aria-label="Share pickup with driver" title="Share pickup with driver" disabled={busy || !pickup.trim()}><Icon name="pin" />Share</Button>
            </form>
          )}
          <ul className="chat-log" aria-live="polite">
            {messages.length === 0 && <li className="chat-empty">No message yet.</li>}
            {messages.map((row) => row.kind === "pickup_address" ? (
              <li key={String(row.id)} className="bubble bubble-pin">
                <small>Pickup spot</small>
                {row.body}
              </li>
            ) : (
              <li key={String(row.id)} className={mine(row) ? "bubble bubble-mine" : "bubble"}>
                <small>{mine(row) ? "You" : isPassenger ? "Driver" : "Passenger"}</small>
                {row.body}
              </li>
            ))}
          </ul>
          <form className="chat-row" onSubmit={(event) => { event.preventDefault(); void send("chat", text); }}>
            <input aria-label="Message before pickup" placeholder={isPassenger ? "Message your driver" : "Message your passenger"} value={text} maxLength={1000} onChange={(event) => setText(event.target.value)} autoComplete="off" />
            <Button small icon kind="go" type="submit" aria-label="Send message" title="Send message" disabled={busy || !text.trim()}><Icon name="send" /></Button>
          </form>
        </div>
      )}
      {failure}
    </section>
  );
}

function message(cause: unknown) { return cause instanceof Error ? cause.message : "The private relay is unavailable."; }
