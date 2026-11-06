import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Abi, Address, ContractFunctionArgs, ContractFunctionName, Hash, TransactionReceipt } from "viem";
import { getAccount, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { CHAIN, config } from "./wagmi";
import { explain, isRejection } from "./errors";

/** What the user sees for the last transaction a panel sent. */
export type TxState =
  | { phase: "idle" }
  | { phase: "confirm"; label: string }
  | { phase: "pending"; label: string; hash: Hash }
  | { phase: "confirmed"; label: string; hash: Hash }
  | { phase: "failed"; label: string; message: string; hash?: Hash }
  | { phase: "cancelled"; label: string };

type Mutability = "nonpayable" | "payable";

// Call sites are fully typed through TxCall below. Inside the hook the ABI is a
// generic that wagmi's types cannot follow, so these two are seen untyped.
const simulate = simulateContract as unknown as (c: typeof config, call: object) => Promise<{ request: object }>;
const write = writeContract as unknown as (c: typeof config, request: object) => Promise<Hash>;

/** A contract write, e.g. { ...ride, functionName: "cancel", args: [rideId] }. */
export type TxCall<abi extends Abi, functionName extends ContractFunctionName<abi, Mutability>> = {
  address: Address;
  abi: abi;
  functionName: functionName;
  args: ContractFunctionArgs<abi, Mutability, functionName>;
  chainId?: number;
};

/**
 * Sends a contract write and tracks it for the user: "Confirm in your wallet",
 * "Pending" with an explorer link, then "Confirmed", "Failed" with a sentence,
 * or "Cancelled" when the wallet popup is closed.
 *
 * The call is simulated first, so a revert shows the contract's own reason
 * without opening the wallet. After a confirmed transaction every contract
 * read on the page is refetched.
 */
export function useTx() {
  const queryClient = useQueryClient();
  const [state, setState] = useState<TxState>({ phase: "idle" });
  const busy = state.phase === "confirm" || state.phase === "pending";

  // Success and "cancelled" fade after a while; a failure stays until the next action.
  useEffect(() => {
    if (state.phase !== "confirmed" && state.phase !== "cancelled") return;
    const timer = window.setTimeout(() => setState({ phase: "idle" }), 8_000);
    return () => window.clearTimeout(timer);
  }, [state]);

  function fail(label: string, message: string) {
    setState({ phase: "failed", label, message });
  }

  /**
   * Resolves with the receipt once confirmed, or undefined if the transaction
   * did not go through (the state already says why).
   * `from` refuses to send if the wallet switched account since the action started.
   */
  async function send<const abi extends Abi, functionName extends ContractFunctionName<abi, Mutability>>(
    label: string,
    call: TxCall<abi, functionName>,
    { from }: { from?: Address } = {},
  ): Promise<TransactionReceipt | undefined> {
    const account = getAccount(config);
    if (!account.address) {
      fail(label, "Connect your wallet first.");
      return undefined;
    }
    if (account.chainId !== CHAIN.id) {
      fail(label, `Switch your wallet to ${CHAIN.name}.`);
      return undefined;
    }
    if (from && from.toLowerCase() !== account.address.toLowerCase()) {
      fail(label, "Your wallet switched account. Check it before continuing.");
      return undefined;
    }

    setState({ phase: "confirm", label });
    let hash: Hash | undefined;
    try {
      const { request } = await simulate(config, { ...call, account: account.address, chainId: CHAIN.id });
      hash = await write(config, request);
      setState({ phase: "pending", label, hash });
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: CHAIN.id });
      if (receipt.status !== "success") {
        setState({ phase: "failed", label, message: "The transaction was reverted on chain.", hash });
        return undefined;
      }
      setState({ phase: "confirmed", label, hash });
      await queryClient.invalidateQueries();
      return receipt;
    } catch (error) {
      setState(isRejection(error) ? { phase: "cancelled", label } : { phase: "failed", label, message: explain(error), hash });
      return undefined;
    }
  }

  return { state, busy, send, fail, reset: () => setState({ phase: "idle" }) };
}

export type Tx = ReturnType<typeof useTx>;
