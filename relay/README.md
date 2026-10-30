# Relay (Supabase)

Carries what must not go on chain: the exact pickup address, the chat between passenger and driver until pickup, and the encrypted GPS trace used as dispute evidence. It never holds keys or funds. If it goes down, funded rides still end through the contract's deadlines.

## Draft schema

```sql
create table ride_messages (
  id bigint generated always as identity primary key,
  ride_id bigint not null,          -- Ride.sol ride id
  sender text not null,             -- wallet address
  kind text not null check (kind in ('pickup_address', 'chat', 'gps_trace')),
  body text not null,
  created_at timestamptz not null default now()
);
```

## To do

- Create the Supabase project and share the URL and anon key in `frontend/.env.local` (never commit them).
- Row level security: only the ride's passenger and driver can read its messages.
- Decide how a wallet proves who it is to Supabase (sign-in with Ethereum, or messages signed by the wallet).
