import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Address } from "viem";
import { getAddress } from "viem";
import { createSiweMessage, generateSiweNonce } from "viem/siwe";
import { getConnection, getWalletClient } from "wagmi/actions";
import { CHAIN, config } from "./wagmi";
import { RIDE_ADDRESS } from "./ride";
import { supabase } from "./supabase";

export const RELAY_MESSAGE_KINDS = ["pickup_address", "chat", "voucher"] as const;
export type RelayMessageKind = (typeof RELAY_MESSAGE_KINDS)[number];

export interface RelayMessage {
  id: number;
  rideId: bigint;
  chainId: number;
  contractAddress: Address;
  sender: Address;
  kind: RelayMessageKind;
  body: string;
  createdAt: string;
}

export interface RelaySession {
  userId: string;
  wallet: Address;
}

type MessageRow = {
  id: number | string;
  ride_id: number | string;
  chain_id: number | string;
  contract_address: string;
  sender: string;
  kind: string;
  body: string;
  created_at: string;
};

const scope = () => {
  if (!RIDE_ADDRESS) throw new Error("Set VITE_RIDE_ADDRESS before using the relay.");
  const contractAddress = getAddress(RIDE_ADDRESS);
  return { chainId: CHAIN.id, contractAddress, contractKey: contractAddress.toLowerCase() };
};

const relayClient = () => {
  if (!supabase) throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to use the relay.");
  return supabase;
};

const relayRideId = (rideId: bigint) => {
  if (rideId < 0n || rideId > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Relay ride ids must fit in a JavaScript safe integer.");
  return Number(rideId);
};

const parseMessage = (row: MessageRow): RelayMessage => {
  if (!RELAY_MESSAGE_KINDS.includes(row.kind as RelayMessageKind)) throw new Error(`Unknown relay message kind: ${row.kind}`);
  return {
    id: Number(row.id),
    rideId: BigInt(row.ride_id),
    chainId: Number(row.chain_id),
    contractAddress: getAddress(row.contract_address),
    sender: getAddress(row.sender),
    kind: row.kind as RelayMessageKind,
    body: row.body,
    createdAt: row.created_at,
  };
};

/**
 * Explicitly connects the current injected wallet to Supabase using EIP-4361.
 * This is the only relay API that asks the wallet for a signature.
 */
export async function requestRelaySession(): Promise<RelaySession> {
  const client = relayClient();
  const connection = currentConnection();
  const current = await client.auth.getSession();
  if (current.error) throw current.error;

  let session = current.data.session;
  if (session) {
    const signedInWallet = await relayWallet();
    if (signedInWallet === connection.address) return announceRelaySession({ userId: session.user.id, wallet: signedInWallet });
    const signOut = await client.auth.signOut({ scope: "local" });
    if (signOut.error) throw signOut.error;
    session = null;
  }

  if (!session) {
    const wallet = await getWalletClient(config, {
      account: connection.address,
      chainId: CHAIN.id,
      connector: connection.connector,
      assertChainId: true,
    });
    const uri = window.location.href;
    const message = createSiweMessage({
      address: connection.address,
      chainId: CHAIN.id,
      domain: new URL(uri).host,
      expirationTime: new Date(Date.now() + 5 * 60_000),
      issuedAt: new Date(),
      nonce: generateSiweNonce(),
      statement: "Sign in to Fairway to exchange ride messages with your counterparty.",
      uri,
      version: "1",
    });
    const signature = await wallet.signMessage({ account: connection.address, message });
    const result = await client.auth.signInWithWeb3({ chain: "ethereum", message, signature });
    if (result.error) throw result.error;
    session = result.data.session;
  }

  const wallet = await relayWallet();
  if (wallet !== connection.address) throw new Error("The relay signed in a different wallet from the wagmi account.");
  return announceRelaySession({ userId: session.user.id, wallet });
}

function announceRelaySession(session: RelaySession): RelaySession {
  window.dispatchEvent(new CustomEvent<RelaySession>("fairway:relay-session", { detail: session }));
  return session;
}

/** Reads relay messages for one onchain ride. Requires an existing relay session. */
export async function getRelayMessages(rideId: bigint): Promise<RelayMessage[]> {
  const client = relayClient();
  const { chainId, contractKey } = scope();
  await ensureMembership(rideId);
  const { data, error } = await client
    .from("ride_messages")
    .select("id,ride_id,chain_id,contract_address,sender,kind,body,created_at")
    .eq("chain_id", chainId)
    .eq("contract_address", contractKey)
    .eq("ride_id", relayRideId(rideId))
    .order("id", { ascending: true });
  if (error) throw error;
  return (data as MessageRow[]).map(parseMessage);
}

/**
 * Subscribes to new relay messages for one onchain ride. The returned function
 * stops the subscription synchronously, including while setup is in flight.
 */
export function subscribeRelayMessages(
  rideId: bigint,
  callback: (message: RelayMessage) => void,
): () => void {
  const client = relayClient();
  const { chainId, contractAddress, contractKey } = scope();
  const numericRideId = relayRideId(rideId);
  let closed = false;
  let channel: RealtimeChannel | undefined;

  void ensureMembership(rideId).then(() => {
    if (closed) return;
    channel = client
      .channel(`ride-messages:${chainId}:${contractKey}:${numericRideId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "ride_messages",
          filter: `ride_id=eq.${numericRideId}`,
        },
        (payload) => {
          const row = payload.new as MessageRow;
          if (Number(row.chain_id) !== chainId || getAddress(row.contract_address) !== contractAddress) return;
          callback(parseMessage(row));
        },
      )
      .subscribe();
  }).catch(() => {
    // Reads report relay errors. A subscription also retries on the next mount
    // after an explicit requestRelaySession(), without prompting from here.
  });

  return () => {
    closed = true;
    if (channel) void client.removeChannel(channel);
  };
}

/** Inserts a message as the SIWE-authenticated wallet; sender is assigned by the database. */
export async function sendRelayMessage(
  rideId: bigint,
  kind: RelayMessageKind,
  body: string,
): Promise<RelayMessage> {
  if (!RELAY_MESSAGE_KINDS.includes(kind)) throw new Error(`Unknown relay message kind: ${kind}`);
  if (!body.trim()) throw new Error("Relay message body cannot be empty.");
  const client = relayClient();
  const { chainId, contractKey } = scope();
  await ensureMembership(rideId);
  const { data, error } = await client
    .from("ride_messages")
    .insert({
      ride_id: relayRideId(rideId),
      chain_id: chainId,
      contract_address: contractKey,
      kind,
      body,
    })
    .select("id,ride_id,chain_id,contract_address,sender,kind,body,created_at")
    .single();
  if (error) throw error;
  return parseMessage(data as MessageRow);
}

async function ensureMembership(rideId: bigint): Promise<void> {
  const client = relayClient();
  const connection = currentConnection();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Sign in to the Fairway relay first.");
  const signedInWallet = await relayWallet();
  if (signedInWallet !== connection.address) {
    throw new Error("The relay session belongs to a different wallet. Sign in again from the relay panel.");
  }
  await bootstrapMembership(rideId);
}

/** Reads wagmi state only. It cannot open a wallet dialog. */
function currentConnection() {
  const connection = getConnection(config);
  if (!connection.isConnected || !connection.address) throw new Error("Connect the wallet you use for this ride before using the relay.");
  if (connection.chainId !== CHAIN.id) throw new Error(`Switch the wallet to ${CHAIN.name} before using the relay.`);
  return { address: getAddress(connection.address), connector: connection.connector };
}

/** Silent: uses the existing JWT, never opens a wallet signature dialog. */
async function bootstrapMembership(rideId?: bigint): Promise<void> {
  const client = relayClient();
  const { chainId, contractKey } = scope();
  const session = await client.auth.getSession();
  if (session.error) throw session.error;
  if (!session.data.session) throw new Error("Sign in to the Fairway relay first.");

  const { error } = await client.functions.invoke("relay-bootstrap", {
    body: {
      chainId,
      contractAddress: contractKey,
      rideId: rideId === undefined ? null : relayRideId(rideId),
    },
  });
  if (error) throw error;
}

async function relayWallet(): Promise<Address> {
  const client = relayClient();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  const identity = data.user.identities?.find((item) => item.provider === "web3");
  const raw = identity?.identity_data?.custom_claims?.address ?? identity?.identity_data?.address;
  if (typeof raw !== "string") throw new Error("The relay session does not contain a verified wallet identity.");
  return getAddress(raw);
}
