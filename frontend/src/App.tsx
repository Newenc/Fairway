import { useAccount, useConnect, useDisconnect, useReadContract } from "wagmi";
import { formatUnits } from "viem";
import { CHAIN } from "./lib/wagmi";
import { RIDE_ADDRESS, ride } from "./lib/ride";
import { supabase } from "./lib/supabase";
import { EXPLORER, short } from "./lib/tx";
import { DriverPanel } from "./DriverPanel";

function Wallet() {
  const { address, chainId } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();

  if (!address) {
    return <button onClick={() => connect({ connector: connectors[0] })}>Connect wallet</button>;
  }
  return (
    <div className="wallet">
      <span>{short(address)}</span>
      {chainId !== CHAIN.id && <span className="bad">Switch to {CHAIN.name}</span>}
      <button onClick={() => disconnect()}>Disconnect</button>
    </div>
  );
}

function ContractInfo() {
  const config = useReadContract({ ...ride, functionName: "getConfig", query: { enabled: !!RIDE_ADDRESS } });
  const count = useReadContract({ ...ride, functionName: "rideCount", query: { enabled: !!RIDE_ADDRESS } });

  if (!RIDE_ADDRESS) return <p className="bad">Set VITE_RIDE_ADDRESS in .env.local.</p>;
  if (config.error) return <p className="bad">{config.error.message}</p>;
  if (!config.data) return <p>Loading...</p>;

  return (
    <dl>
      <dt>Contract</dt>
      <dd>{EXPLORER ? <a href={`${EXPLORER}/address/${RIDE_ADDRESS}`}>{RIDE_ADDRESS}</a> : RIDE_ADDRESS}</dd>
      <dt>Rides</dt>
      <dd>{count.data?.toString() ?? "..."}</dd>
      <dt>Fee</dt>
      <dd>{config.data.feeBps / 100}%</dd>
      <dt>Minimum driver net</dt>
      <dd>{formatUnits(config.data.minDriverNet, 6)} USDC</dd>
    </dl>
  );
}

function DriverFeature() {
  const compatibility = useReadContract({
    ...ride,
    functionName: "getRide",
    args: [0n],
    query: { enabled: !!RIDE_ADDRESS, retry: false },
  });

  if (!RIDE_ADDRESS) return <section><h2>Driver</h2><p>Set VITE_RIDE_ADDRESS to use driver pickup.</p></section>;
  if (compatibility.isPending) return <section><h2>Driver</h2><p>Checking the deployed contract...</p></section>;
  if (compatibility.error) return <section><h2>Driver</h2><p className="bad">Driver pickup is unavailable at this address. Verify that the deployed Ride contract includes the updated ride data and startRide before trying again.</p></section>;
  return <DriverPanel />;
}

export default function App() {
  return (
    <main>
      <header>
        <h1>Fairway</h1>
        <Wallet />
      </header>

      <section>
        <h2>Contract</h2>
        <ContractInfo />
        <p>Relay: {supabase ? "configured" : "not configured"}</p>
      </section>

      <section>
        <h2>Passenger</h2>
        <p>TODO: request a ride, cancel, confirm dropoff, dispute.</p>
      </section>

      <DriverFeature />
    </main>
  );
}
