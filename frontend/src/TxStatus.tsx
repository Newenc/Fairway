import type { Hash } from "viem";
import { EXPLORER, short } from "./lib/tx";
import type { TxState } from "./lib/useTx";

function TxLink({ hash }: { hash: Hash }) {
  if (!EXPLORER) return <code title={hash}>{short(hash)}</code>;
  return <a href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer">View on the explorer</a>;
}

/** The status line under a panel's action buttons. Fed by useTx. */
export function TxStatus({ state }: { state: TxState }) {
  switch (state.phase) {
    case "idle":
      return null;
    case "confirm":
      return <p className="tx tx-wait" role="status"><span className="spinner" aria-hidden /> {state.label}: confirm in your wallet</p>;
    case "pending":
      return <p className="tx tx-wait" role="status"><span className="spinner" aria-hidden /> {state.label}: waiting for the network. <TxLink hash={state.hash} /></p>;
    case "confirmed":
      return <p className="tx tx-ok" role="status">{state.label}: done. <TxLink hash={state.hash} /></p>;
    case "cancelled":
      return <p className="tx" role="status">{state.label}: cancelled in your wallet.</p>;
    case "failed":
      return <p className="tx tx-bad" role="alert">{state.label} failed. {state.message}{state.hash && <> <TxLink hash={state.hash} /></>}</p>;
  }
}
