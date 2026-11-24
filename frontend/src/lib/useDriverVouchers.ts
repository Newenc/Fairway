import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { parseDriverVoucher, rejectionMessage, validateDriverVoucher, type VoucherRejection } from "./driver";
import { getRelayMessages, subscribeRelayMessages } from "./relay";
import { supabase } from "./supabase";
import { loadLastVoucher, saveLastVoucher, type Voucher } from "./voucher";

/**
 * Keeps the highest voucher that is both in range and signed by this ride's
 * voucher key. The saved copy is checked again after every reload.
 */
export function useDriverVouchers({
  rideAddress,
  rideId,
  fare,
  voucherKey,
  active,
}: {
  rideAddress: Address;
  rideId: bigint;
  fare: bigint;
  voucherKey: Address;
  active: boolean;
}) {
  const [voucher, setVoucher] = useState<Voucher>();
  const [ready, setReady] = useState(false);
  const [rejected, setRejected] = useState(0);
  const [lastRejection, setLastRejection] = useState<VoucherRejection>();
  const [relayError, setRelayError] = useState<string>();
  const highest = useRef<Voucher | undefined>(undefined);
  const checked = useRef(new Set<string>());
  const refresh = useRef<() => Promise<void>>(async () => {});

  const reload = useCallback(async () => {
    await refresh.current();
  }, []);

  useEffect(() => {
    let stopped = false;
    highest.current = undefined;
    checked.current = new Set();
    setVoucher(undefined);
    setReady(false);
    setRejected(0);
    setLastRejection(undefined);
    setRelayError(undefined);

    const context = { rideId, fare, rideAddress, voucherKey };

    async function consider(candidate: Voucher, dedupe?: string) {
      if (stopped) return;
      if (dedupe) {
        if (checked.current.has(dedupe)) return;
        checked.current.add(dedupe);
      }
      if (highest.current && candidate.amount <= highest.current.amount) return;
      const result = await validateDriverVoucher(candidate, context);
      if (stopped) return;
      if (!result.ok) {
        setRejected((count) => count + 1);
        setLastRejection(result.reason);
        return;
      }
      if (highest.current && result.voucher.amount <= highest.current.amount) return;
      highest.current = result.voucher;
      setVoucher(result.voucher);
      saveLastVoucher(rideAddress, result.voucher);
    }

    async function considerBody(body: string, dedupe?: string) {
      const parsed = parseDriverVoucher(body, rideId, fare);
      if (!parsed.ok) {
        if (dedupe && checked.current.has(dedupe)) return;
        if (dedupe) checked.current.add(dedupe);
        setRejected((count) => count + 1);
        setLastRejection(parsed.reason);
        return;
      }
      await consider(parsed.voucher, dedupe);
    }

    const restored = loadLastVoucher(rideAddress, rideId);
    void (restored ? consider(restored) : Promise.resolve()).finally(() => {
      if (!stopped) setReady(true);
    });

    if (!active) {
      refresh.current = async () => {};
      return () => { stopped = true; };
    }

    refresh.current = async () => {
      try {
        const rows = await getRelayMessages(rideId);
        for (const row of rows) {
          if (row.kind !== "voucher") continue;
          await considerBody(row.body, `${String(row.id)}:${row.body}`);
        }
        if (!stopped) setRelayError(undefined);
      } catch (cause) {
        if (!stopped) setRelayError(cause instanceof Error ? cause.message : "The private relay is unavailable.");
      }
    };

    void refresh.current();
    let stop = () => {};
    const subscribe = () => {
      stop();
      try {
        stop = subscribeRelayMessages(rideId, () => { void refresh.current(); });
      } catch (cause) {
        stop = () => {};
        if (!stopped) setRelayError(cause instanceof Error ? cause.message : "The private relay is unavailable.");
      }
      void refresh.current();
    };
    subscribe();
    // requestRelaySession() is an explicit action in RelayPanel. Supabase fires
    // this event after SIWE, so the realtime channel can attach in the same
    // mounted hook. Defer the work: waiting on Supabase inside its auth callback
    // would hold the auth lock.
    const auth = supabase?.auth.onAuthStateChange(() => {
      window.setTimeout(() => {
        if (!stopped) subscribe();
      }, 0);
    });
    const timer = window.setInterval(() => { void refresh.current(); }, 8_000);
    return () => {
      stopped = true;
      stop();
      auth?.data.subscription.unsubscribe();
      window.clearInterval(timer);
    };
  }, [active, fare, rideAddress, rideId, voucherKey]);

  return {
    voucher,
    ready,
    rejected,
    rejection: lastRejection ? rejectionMessage(lastRejection) : undefined,
    relayError,
    refresh: reload,
  };
}
