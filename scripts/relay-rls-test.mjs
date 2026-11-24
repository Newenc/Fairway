// Executes the real migration in embedded PostgreSQL. Auth supplies only auth.uid;
// onchain wallet verification remains the Edge Function's responsibility.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(new URL("../frontend/package.json", import.meta.url));
const { PGlite } = require("@electric-sql/pglite");
const db = new PGlite();
const users = [1, 2, 3, 4].map((n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`);
const [passenger, driver, outsider, otherPassenger] = users;
const contract = `0x${"11".repeat(20)}`;
const otherContract = `0x${"22".repeat(20)}`;
const wallets = users.map((_, n) => `0x${String(n + 1).repeat(40)}`);
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create publication supabase_realtime;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  await db.exec(await readFile(new URL("../relay/supabase/migrations/20261124000100_relay.sql", import.meta.url), "utf8"));
  assert.equal((await db.query("select tablename from pg_publication_tables where pubname='supabase_realtime' and tablename='ride_messages'")).rows.length, 1, "messages are published for Realtime");
  for (const user of users) await db.query("insert into auth.users values ($1)", [user]);
  const seed = async (user, wallet, role, rideId = 1, chainId = 31337, address = contract) => db.query(
    "insert into public.relay_ride_memberships(chain_id,contract_address,ride_id,user_id,wallet_address,participant_role) values ($1,$2,$3,$4,$5,$6)",
    [chainId, address, rideId, user, wallet, role],
  );
  await seed(passenger, wallets[0], "passenger");
  await seed(driver, wallets[1], "driver");
  await seed(otherPassenger, wallets[3], "passenger", 2);
  const as = async (user, role = "authenticated") => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
    await db.exec(`set role ${role}`);
  };
  const insert = (rideId = 1, chainId = 31337, address = contract) => db.query(
    "insert into public.ride_messages(chain_id,contract_address,ride_id,kind,body) values ($1,$2,$3,'chat','At gate B') returning sender",
    [chainId, address, rideId],
  );
  await as(passenger);
  await assert.rejects(() => db.query("select public.relay_record_membership($1,$2,$3,$4,$5,$6,$7)", [31337, contract, 1, outsider, wallets[2], "driver", 10]));
  await as(undefined, "service_role");
  assert.equal((await db.query("select public.relay_record_membership($1,$2,$3,$4,$5,$6,$7) as role", [31337, contract, 1, driver, wallets[1], "driver", 10])).rows[0].role, "driver");
  await assert.rejects(() => db.query("select public.relay_record_membership($1,$2,$3,$4,$5,$6,$7)", [31337, contract, 1, outsider, wallets[2], "driver", -1]));
  await as(outsider);
  assert.equal((await db.query("select * from public.relay_ride_memberships")).rows.length, 0, "failed audit insert rolls back membership creation atomically");
  await as(passenger);
  assert.equal((await insert()).rows[0].sender, wallets[0], "sender is assigned from verified membership");
  assert.equal((await db.query("select * from public.relay_ride_memberships")).rows.length, 1);
  await assert.rejects(() => db.query("insert into public.ride_messages(chain_id,contract_address,ride_id,sender,kind,body) values (31337,$1,1,$2,'chat','spoof')", [contract, wallets[1]]));
  await assert.rejects(() => insert(2));
  await assert.rejects(() => insert(1, 84532));
  await assert.rejects(() => insert(1, 31337, otherContract));
  await assert.rejects(() => seed(passenger, wallets[0], "driver", 3));
  await assert.rejects(() => db.exec("update public.ride_messages set body='changed'"));
  await assert.rejects(() => db.exec("delete from public.ride_messages"));
  await assert.rejects(() => db.exec("select * from public.relay_membership_syncs"));
  await as(driver);
  assert.equal((await db.query("select body from public.ride_messages")).rows.length, 1, "ride driver can read passenger messages");
  assert.equal((await insert()).rows[0].sender, wallets[1]);
  await as(outsider);
  assert.equal((await db.query("select * from public.ride_messages")).rows.length, 0, "outsider cannot read messages");
  await assert.rejects(() => insert());
  await as(otherPassenger);
  assert.equal((await db.query("select * from public.ride_messages")).rows.length, 0, "another ride does not grant access");
  await insert(2);
  await as(passenger);
  assert.equal((await db.query("select * from public.ride_messages")).rows.length, 2, "original passenger sees only their ride");
  await as(undefined, "anon");
  await assert.rejects(() => db.exec("select * from public.ride_messages"));
  await assert.rejects(() => insert());
  console.log("Relay PostgreSQL RLS passed: participants, sender binding, outsider/anonymous denial, ride/chain/contract isolation, immutable messages, protected memberships and audit log");
} finally { await db.close(); }
