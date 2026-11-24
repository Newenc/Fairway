# Relay (Supabase)

The relay carries the exact pickup address, chat, and signed payment vouchers. It never holds keys or funds. If it is unavailable, funded rides still end through the contract deadlines.

## Security model

The browser signs in with Supabase's native Web3 provider using EIP-4361 (SIWE). `requestRelaySession()` builds the SIWE message and signs it with the active wagmi connector, then passes the message and signature to `supabase.auth.signInWithWeb3()`. The signed wallet is the identity; the anonymous key is only the public API key.

An existing relay session must match the active wagmi account. Reads and sends compare them using the server-returned `auth.identities` for the `web3` provider. A mismatch fails without a wallet prompt. Only `requestRelaySession()` can sign out the old local session and sign in again.

Access is scoped by `chain_id`, the configured Ride contract address, and `ride_id`. For each read or send, `relay-bootstrap`:

1. Verifies the bearer token with `auth.getUser(token)`.
2. Reads the wallet only from the Web3 identity's `identity_data.custom_claims.address`, requiring the identity subject (`web3:ethereum:<address>`) to agree. It never uses client input or user-editable `user_metadata` as identity.
3. Verifies `eth_chainId` every request, then reads `getRide(rideId)` at a pinned block from the allow-listed RPC and contract.
4. Grants access only when the wallet equals the onchain passenger or the nonzero onchain driver.
5. Records the membership and a block-numbered audit row atomically through a service-role-only SQL function.

`ride_messages.sender` is assigned by a database trigger from the authenticated user's chain-verified membership. The client has no insert privilege on that column, so a forged sender is rejected even if a caller bypasses the frontend API. Messages have no update or delete policy and are immutable.

RLS permits authenticated users to select and insert messages only for a ride in which their `auth.uid()` has a verified membership. Anonymous users have no table privileges. The membership and audit tables are protected by RLS and the service role performs their writes; clients cannot mutate them. Realtime uses the same select policy. The service-role key exists only in the Edge Function environment.

## Project status

Provisioning is **blocked in this checkout**: there are no Supabase organization credentials or an existing project ref, so no hosted project, URL, anon key, secrets, or deployment could be created. The repository contains the reviewed migration, Edge Function, tests, and exact setup below. Do not put project secrets in git.

GitHub issue #25's remaining project-creation checkbox cannot be completed without those credentials.

## Setup

1. Create a free Supabase project in the dashboard and keep its project ref, URL, and anon key private.
2. Enable **Authentication > Providers > Web3 Wallet**, with Ethereum enabled. Register the exact development and production app URLs under **Authentication > URL Configuration**, including paths used by the app. The SIWE URI must match an allowed redirect URL.
3. From `relay/`, link and apply the migration:

   ```sh
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   ```

4. Set the Edge Function secrets. Use the current voucher-capable Ride deployment and the public chain RPC:

   ```sh
   npx supabase secrets set \
     RELAY_ALLOWED_ORIGIN=https://<app-origin> \
     RELAY_CHAIN_ID=84532 \
     RELAY_CONTRACT_ADDRESS=0x<current-ride-address> \
     RELAY_RPC_URL=https://<base-sepolia-rpc>
   ```

   `RELAY_ALLOWED_ORIGIN` is one origin without a trailing slash. `RELAY_RPC_URL` must be HTTPS, except for localhost development.

5. Deploy without the gateway's legacy JWT verifier. The function still requires a bearer token and verifies it with `auth.getUser()`, which supports Supabase's asymmetric signing keys:

   ```sh
   npx supabase functions deploy relay-bootstrap --no-verify-jwt
   ```

   The same setting is in `supabase/config.toml` as `verify_jwt = false`.

6. Copy `frontend/.env.example` to `frontend/.env.local` and fill in the project URL and anon key. Use the current Ride address and its deployment block; the old pre-EIP-712 deployment is incompatible. Never add a service-role key to a Vite variable.

The migration is at [`supabase/migrations/20261124000100_relay.sql`](supabase/migrations/20261124000100_relay.sql). The function is [`supabase/functions/relay-bootstrap/index.ts`](supabase/functions/relay-bootstrap/index.ts).

## Frontend API

The ride UI imports these functions from `frontend/src/lib/relay.ts`:

```ts
requestRelaySession(): Promise<RelaySession>
getRelayMessages(rideId: bigint): Promise<RelayMessage[]>
subscribeRelayMessages(rideId: bigint, callback: (message: RelayMessage) => void): () => void
sendRelayMessage(rideId: bigint, kind: RelayMessageKind, body: string): Promise<RelayMessage>
```

`RelayMessage` contains `id`, `rideId`, `chainId`, `contractAddress`, `sender`, `kind`, `body`, and `createdAt`. Kinds are `pickup_address`, `chat`, and `voucher`. A successful explicit login dispatches the browser event `fairway:relay-session` with the `RelaySession` as `detail`.

`getRelayMessages` and `subscribeRelayMessages` silently bootstrap membership from the current JWT. They throw if there is no session or if the session wallet differs from the active wagmi account. They never open a wallet dialog. `subscribeRelayMessages` returns an unsubscribe function that is safe to call before setup finishes.

Voucher payloads are opaque to the relay. The passenger's app stores JSON such as `{"amount":"...","signature":"0x..."}` in `body`; the driver validates the EIP-712 voucher against the onchain `voucherKey`.

## Validation

Run the frontend relay tests from `frontend/`:

```sh
npm test -- test/relay.test.ts
```

Run the Edge Function protocol and full mocked-handler tests from the repository root:

```sh
deno test --frozen --allow-env \
  --config relay/supabase/functions/relay-bootstrap/deno.json \
  relay/supabase/functions/relay-bootstrap/

deno check --frozen \
  --config relay/supabase/functions/relay-bootstrap/deno.json \
  relay/supabase/functions/relay-bootstrap/index.ts \
  relay/supabase/functions/relay-bootstrap/handler_test.ts \
  relay/supabase/functions/relay-bootstrap/protocol_test.ts
```

`relay/supabase/functions/relay-bootstrap/deno.json` pins the Supabase SDK and enables a lockfile. Commit `deno.lock` with it; CI uses `--frozen` to reject dependency changes.

The embedded-Postgres harness exercises the migration's participant reads, outsider and anonymous denial, sender override, cross-ride/chain/contract isolation, immutable messages, protected membership/audit tables, and the service-role-only atomic membership RPC. It is run with `npm run test:relay` from `frontend/`.
