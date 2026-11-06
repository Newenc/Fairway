import { useEffect, useState } from "react";
import { usePublicClient } from "wagmi";
import { CHAIN } from "./wagmi";

/**
 * The chain's current time in seconds, for deadlines. The latest block can be
 * old on a local node (it only mines on transactions), so the clock never runs
 * behind the wall clock; it runs ahead when the chain's time was moved forward.
 */
export function useChainNow(): bigint {
  const client = usePublicClient({ chainId: CHAIN.id });
  const [anchor, setAnchor] = useState<{ chain: number; observedAt: number }>();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!client) return;
    let stopped = false;
    const read = () =>
      client
        .getBlock()
        .then((block) => { if (!stopped) setAnchor({ chain: Number(block.timestamp), observedAt: Date.now() }); })
        .catch(() => {});
    void read();
    const timer = window.setInterval(read, 15_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [client]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const wall = Math.floor(now / 1000);
  const chain = anchor ? anchor.chain + Math.floor((now - anchor.observedAt) / 1000) : wall;
  return BigInt(Math.max(wall, chain));
}
