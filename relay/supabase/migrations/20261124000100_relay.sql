-- Fairway relay: chain-derived ride membership and participant-only messages.
-- Memberships are written only by the service-role Edge Function, which reads
-- getRide() from the configured contract. Clients can only read their own
-- membership and messages for rides in which that membership was verified.

create table public.relay_ride_memberships (
  chain_id bigint not null check (chain_id > 0),
  contract_address text not null check (contract_address ~ '^0x[0-9a-f]{40}$'),
  ride_id bigint not null check (ride_id > 0),
  user_id uuid not null references auth.users(id) on delete cascade,
  wallet_address text not null check (wallet_address ~ '^0x[0-9a-f]{40}$'),
  participant_role text not null check (participant_role in ('passenger', 'driver')),
  first_verified_at timestamptz not null default now(),
  last_verified_at timestamptz not null default now(),
  primary key (chain_id, contract_address, ride_id, user_id)
);

create index relay_ride_memberships_user_idx
  on public.relay_ride_memberships (user_id, chain_id, contract_address, ride_id);

-- Service-role-only history of successful membership syncs. This lets an
-- operator audit which onchain block established each wallet's access.
create table public.relay_membership_syncs (
  id bigint generated always as identity primary key,
  chain_id bigint not null check (chain_id > 0),
  contract_address text not null check (contract_address ~ '^0x[0-9a-f]{40}$'),
  ride_id bigint not null check (ride_id > 0),
  user_id uuid not null references auth.users(id) on delete cascade,
  wallet_address text not null check (wallet_address ~ '^0x[0-9a-f]{40}$'),
  participant_role text not null check (participant_role in ('passenger', 'driver')),
  observed_block bigint not null check (observed_block >= 0),
  observed_at timestamptz not null default now()
);

create index relay_membership_syncs_ride_idx
  on public.relay_membership_syncs (chain_id, contract_address, ride_id, observed_at desc);

create table public.ride_messages (
  id bigint generated always as identity primary key,
  chain_id bigint not null check (chain_id > 0),
  contract_address text not null check (contract_address ~ '^0x[0-9a-f]{40}$'),
  ride_id bigint not null check (ride_id > 0),
  sender text not null check (sender ~ '^0x[0-9a-f]{40}$'),
  kind text not null check (kind in ('pickup_address', 'chat', 'voucher')),
  body text not null check (char_length(btrim(body)) between 1 and 16384),
  created_at timestamptz not null default now()
);

create index ride_messages_ride_idx
  on public.ride_messages (chain_id, contract_address, ride_id, id);

alter table public.relay_ride_memberships enable row level security;
alter table public.relay_ride_memberships force row level security;
alter table public.relay_membership_syncs enable row level security;
alter table public.relay_membership_syncs force row level security;
alter table public.ride_messages enable row level security;
alter table public.ride_messages force row level security;

create policy relay_memberships_read_own
on public.relay_ride_memberships
for select
to authenticated
using (user_id = auth.uid());

create policy relay_messages_read_participant
on public.ride_messages
for select
to authenticated
using (
  exists (
    select 1
    from public.relay_ride_memberships membership
    where membership.user_id = auth.uid()
      and membership.chain_id = ride_messages.chain_id
      and membership.contract_address = ride_messages.contract_address
      and membership.ride_id = ride_messages.ride_id
  )
);

create policy relay_messages_insert_participant
on public.ride_messages
for insert
to authenticated
with check (
  exists (
    select 1
    from public.relay_ride_memberships membership
    where membership.user_id = auth.uid()
      and membership.chain_id = ride_messages.chain_id
      and membership.contract_address = ride_messages.contract_address
      and membership.ride_id = ride_messages.ride_id
  )
);

-- The client cannot assign sender. The trigger obtains it from the authenticated
-- user's chain-verified membership for this exact chain, contract and ride.
create function public.relay_assign_message_sender()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, auth
as $$
declare
  verified_wallet text;
begin
  if auth.uid() is null then
    raise exception 'relay authentication required' using errcode = '42501';
  end if;

  select membership.wallet_address
    into verified_wallet
    from public.relay_ride_memberships membership
   where membership.user_id = auth.uid()
     and membership.chain_id = new.chain_id
     and membership.contract_address = new.contract_address
     and membership.ride_id = new.ride_id;

  if verified_wallet is null then
    raise exception 'wallet is not an onchain participant in this ride' using errcode = '42501';
  end if;

  new.sender := verified_wallet;
  return new;
end;
$$;

create trigger relay_assign_message_sender
before insert on public.ride_messages
for each row execute function public.relay_assign_message_sender();

-- One atomic service-role operation records both current access and its audit
-- evidence. It is never executable by anon or authenticated clients.
create function public.relay_record_membership(
  p_chain_id bigint,
  p_contract_address text,
  p_ride_id bigint,
  p_user_id uuid,
  p_wallet_address text,
  p_participant_role text,
  p_observed_block bigint
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recorded_role text;
begin
  insert into public.relay_ride_memberships (
    chain_id, contract_address, ride_id, user_id, wallet_address,
    participant_role, last_verified_at
  ) values (
    p_chain_id, lower(p_contract_address), p_ride_id, p_user_id,
    lower(p_wallet_address), p_participant_role, now()
  )
  on conflict (chain_id, contract_address, ride_id, user_id) do update
    set wallet_address = excluded.wallet_address,
        participant_role = excluded.participant_role,
        last_verified_at = excluded.last_verified_at
  returning participant_role into recorded_role;

  insert into public.relay_membership_syncs (
    chain_id, contract_address, ride_id, user_id, wallet_address,
    participant_role, observed_block
  ) values (
    p_chain_id, lower(p_contract_address), p_ride_id, p_user_id,
    lower(p_wallet_address), p_participant_role, p_observed_block
  );

  return recorded_role;
end;
$$;

-- Remove Supabase's broad table grants. In particular, withheld insert on
-- sender means a forged sender is rejected before RLS can see it.
revoke all on public.relay_ride_memberships from anon, authenticated;
revoke all on public.relay_membership_syncs from anon, authenticated;
revoke all on public.ride_messages from anon, authenticated;

grant select on public.relay_ride_memberships to authenticated;
grant select on public.ride_messages to authenticated;
grant insert (chain_id, contract_address, ride_id, kind, body)
  on public.ride_messages to authenticated;
grant usage, select on sequence public.ride_messages_id_seq to authenticated;

revoke all on function public.relay_assign_message_sender() from public, anon, authenticated;
revoke all on function public.relay_record_membership(bigint, text, bigint, uuid, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.relay_record_membership(bigint, text, bigint, uuid, text, text, bigint)
  to service_role;

-- Realtime delivers only rows that the subscriber can select under RLS.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'ride_messages'
     )
  then
    alter publication supabase_realtime add table public.ride_messages;
  end if;
end;
$$;
