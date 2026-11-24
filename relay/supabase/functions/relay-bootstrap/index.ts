import { createClient } from "@supabase/supabase-js";
import {
  decodeRideParticipants,
  encodeGetRide,
  parseHexQuantity,
  participantRole,
  verifiedEthereumWallet,
  type AuthIdentityUser,
} from "./protocol.ts";

const ADDRESS = /^0x[0-9a-f]{40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;
const MAX_RPC_BYTES = 1_000_000;

class PublicError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type RequestBody = {
  chainId?: unknown;
  contractAddress?: unknown;
  rideId?: unknown;
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const allowedOrigin = (Deno.env.get("RELAY_ALLOWED_ORIGIN") ?? "").replace(/\/$/, "");
const configuredChain = Number(Deno.env.get("RELAY_CHAIN_ID") ?? "0");
const configuredContract = (Deno.env.get("RELAY_CONTRACT_ADDRESS") ?? "").toLowerCase();
const rpcUrl = Deno.env.get("RELAY_RPC_URL") ?? "";

const configIsValid = Boolean(
  supabaseUrl && anonKey && serviceRoleKey && validOrigin(allowedOrigin) &&
  Number.isSafeInteger(configuredChain) && configuredChain > 0 &&
  ADDRESS.test(configuredContract) && validRpcUrl(rpcUrl),
);

function validOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return url.origin === value && (url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

const authClient = configIsValid
  ? createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;
const serviceClient = configIsValid
  ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

function validRpcUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
  } catch {
    return false;
  }
}

function responseHeaders(origin: string | null): HeadersInit {
  return {
    "Access-Control-Allow-Origin": origin === allowedOrigin ? allowedOrigin : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    Vary: "Origin",
  };
}

function json(status: number, body: Record<string, unknown>, origin: string | null): Response {
  return new Response(JSON.stringify(body), { status, headers: responseHeaders(origin) });
}

function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) throw new PublicError(401, "A Supabase relay session is required.");
  return match[1];
}

async function readBody(request: Request): Promise<RequestBody> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) throw new PublicError(413, "Relay request is too large.");
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) throw new PublicError(413, "Relay request is too large.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new PublicError(400, "Relay request must be JSON.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new PublicError(400, "Relay request must be an object.");
  }
  return parsed as RequestBody;
}

async function rpc(method: string, params: unknown[]): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new PublicError(502, "The configured chain RPC is unavailable.");
  }
  if (!response.ok) throw new PublicError(502, "The configured chain RPC rejected the request.");
  const raw = await response.text();
  if (raw.length > MAX_RPC_BYTES) throw new PublicError(502, "The chain RPC response was too large.");

  let payload: { result?: unknown; error?: unknown };
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new PublicError(502, "The chain RPC returned invalid JSON.");
  }
  if (payload.error || payload.result === undefined) throw new PublicError(502, "The chain RPC could not read the ride.");
  return payload.result;
}

async function verifyOnchainParticipant(userId: string, wallet: string, rideId: number) {
  const network = parseHexQuantity(await rpc("eth_chainId", []));
  if (network !== BigInt(configuredChain)) throw new PublicError(502, "The configured RPC serves a different chain.");

  const blockValue = await rpc("eth_blockNumber", []);
  const block = parseHexQuantity(blockValue);
  if (block > BigInt(Number.MAX_SAFE_INTEGER)) throw new PublicError(502, "The chain returned an unusable block number.");

  const result = await rpc("eth_call", [
    { to: configuredContract, data: encodeGetRide(rideId) },
    `0x${block.toString(16)}`,
  ]);
  const participants = decodeRideParticipants(result);
  const role = participantRole(wallet, participants);
  if (!role) throw new PublicError(403, "This wallet is not a participant in that ride.");

  const { error } = await serviceClient!.rpc("relay_record_membership", {
    p_chain_id: configuredChain,
    p_contract_address: configuredContract,
    p_ride_id: rideId,
    p_user_id: userId,
    p_wallet_address: wallet,
    p_participant_role: role,
    p_observed_block: Number(block),
  });
  if (error) throw new Error(`membership recording failed: ${error.message}`);
  return { role, wallet, block: Number(block) };
}

export async function handler(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  const requestId = crypto.randomUUID();
  if (!configIsValid) return json(500, { error: "Relay bootstrap is not configured.", requestId }, origin);
  if (origin && origin !== allowedOrigin) return json(403, { error: "Origin is not allowed.", requestId }, origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: responseHeaders(origin) });
  if (request.method !== "POST") return json(405, { error: "Use POST.", requestId }, origin);

  try {
    const token = bearerToken(request);
    const { data: authData, error: authError } = await authClient!.auth.getUser(token);
    const user = authData.user as (AuthIdentityUser & { id: string }) | null;
    if (authError || !user || !UUID.test(user.id)) throw new PublicError(401, "The Supabase session is invalid.");

    let wallet: string;
    try {
      wallet = verifiedEthereumWallet(user);
    } catch {
      throw new PublicError(403, "The Supabase session has no verified Ethereum wallet identity.");
    }
    const body = await readBody(request);
    const requestedContract = typeof body.contractAddress === "string" ? body.contractAddress.toLowerCase() : "";
    if (body.chainId !== configuredChain || requestedContract !== configuredContract) {
      throw new PublicError(400, "Relay chain or contract does not match this deployment.");
    }
    if (typeof body.rideId !== "number" || !Number.isSafeInteger(body.rideId) || body.rideId <= 0) {
      throw new PublicError(400, "rideId must be a positive safe integer.");
    }

    const access = await verifyOnchainParticipant(user.id, wallet, body.rideId as number);
    return json(200, { ...access, requestId }, origin);
  } catch (error) {
    if (error instanceof PublicError) return json(error.status, { error: error.message, requestId }, origin);
    console.error("relay-bootstrap", requestId, error instanceof Error ? error.message : "unknown error");
    return json(500, { error: "Relay bootstrap failed.", requestId }, origin);
  }
}

if (import.meta.main) Deno.serve(handler);
