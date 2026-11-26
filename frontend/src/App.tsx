import { parseAbi } from "viem";
import { useEffect, useState, type ReactNode } from "react";
import { useAccount, useConnect, useDisconnect, useReadContract, useSwitchChain } from "wagmi";
import { CHAIN } from "./lib/wagmi";
import { RIDE_ADDRESS, ride } from "./lib/ride";
import { supabase } from "./lib/supabase";
import { EXPLORER, short } from "./lib/tx";
import { DriverPanel } from "./DriverPanel";
import { PassengerPanel } from "./PassengerPanel";
import { HistoryPanel } from "./HistoryPanel";
import { Button, Icon, Row, Rows, Status } from "./ui";
import { usdc } from "./ui/format";

const DOMAIN_ABI = parseAbi(["function eip712Domain() view returns (bytes1 fields, string name, string version, uint256 chainId, address verifyingContract, bytes32 salt, uint256[] extensions)"]);

const SPACES = ["passenger", "driver", "history"] as const;
type Space = (typeof SPACES)[number];
const SPACE_LABEL: Record<Space, string> = { passenger: "Passenger", driver: "Driver", history: "History" };
const SPACE_KEY = "fairway:space";

function savedSpace(): Space {
  try {
    const saved = localStorage.getItem(SPACE_KEY);
    return SPACES.find((space) => space === saved) ?? "passenger";
  } catch {
    return "passenger";
  }
}

function Wallet() {
  const { address, chainId } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending } = useSwitchChain();

  if (!address) {
    return <Button kind="go" small onClick={() => connect({ connector: connectors[0] })}>Connect wallet</Button>;
  }
  return (
    <div className="wallet">
      {chainId !== CHAIN.id ? (
        <Button kind="go" small disabled={isPending} onClick={() => switchChain({ chainId: CHAIN.id })}>Switch to {CHAIN.name}</Button>
      ) : (
        <span>{short(address)}</span>
      )}
      <Button small icon aria-label="Disconnect" title="Disconnect" onClick={() => disconnect()}><Icon name="leave" /></Button>
    </div>
  );
}

function ContractInfo() {
  const config = useReadContract({ ...ride, functionName: "getConfig", query: { enabled: !!RIDE_ADDRESS } });
  const count = useReadContract({ ...ride, functionName: "rideCount", query: { enabled: !!RIDE_ADDRESS } });

  if (!RIDE_ADDRESS) return <p className="bad">Set VITE_RIDE_ADDRESS in .env.local.</p>;
  if (config.error) return <p className="bad">{config.error.message}</p>;
  if (!config.data) return <p className="hint">Reading the contract...</p>;

  return (
    <Rows>
      <Row label="Contract">
        {EXPLORER ? <a href={`${EXPLORER}/address/${RIDE_ADDRESS}`} target="_blank" rel="noreferrer">{short(RIDE_ADDRESS)}</a> : short(RIDE_ADDRESS)}
      </Row>
      <Row label="Rides so far">{count.data?.toString() ?? "..."}</Row>
      <Row label="Platform fee">{config.data.feeBps / 100}%</Row>
      <Row label="Minimum a driver earns per ride">{usdc(config.data.minDriverNet)}</Row>
      <Row label="Tranche of a fare">{config.data.trancheBps / 100}%</Row>
      <Row label="Relay for addresses and chat">{supabase ? "Configured; connect a private channel to verify access" : "Not set up"}</Row>
    </Rows>
  );
}

/**
 * Ride panels read getRide, whose layout changes with the contract. An older
 * deployment would make every read fail, so the panels wait for a compatible one.
 */
function RideFeature({ children }: { children: ReactNode }) {
  const domain = useReadContract({
    address: RIDE_ADDRESS,
    abi: DOMAIN_ABI,
    chainId: CHAIN.id,
    functionName: "eip712Domain",
    query: { enabled: !!RIDE_ADDRESS, retry: false },
  });
  const compatibility = useReadContract({
    ...ride,
    functionName: "getRide",
    args: [0n],
    query: { enabled: !!RIDE_ADDRESS, retry: false },
  });

  if (!RIDE_ADDRESS) return <Status sub="Set VITE_RIDE_ADDRESS in .env.local.">No contract address</Status>;
  if (compatibility.isPending || domain.isPending) return <p className="hint">Checking the deployed contract...</p>;
  if (compatibility.error || domain.error || domain.data?.[1] !== "Fairway" || domain.data?.[2] !== "1" || domain.data?.[3] !== BigInt(CHAIN.id) || domain.data?.[4].toLowerCase() !== RIDE_ADDRESS.toLowerCase()) {
    return (
      <Status sub="The contract at this address is an older version. Redeploy it and update VITE_RIDE_ADDRESS.">
        Contract out of date
      </Status>
    );
  }
  return children;
}

export default function App() {
  const [space, setSpace] = useState<Space>(savedSpace);

  // The driver space is dark, the others light (docs/design.md).
  useEffect(() => {
    document.documentElement.dataset.space = space === "driver" ? "driver" : "passenger";
    try {
      localStorage.setItem(SPACE_KEY, space);
    } catch {
      // Storage blocked: the choice just does not survive a reload.
    }
  }, [space]);

  return (
    <div className="app">
      <header className="bar">
        <h1 className="mark">Fairway</h1>
        <Wallet />
      </header>

      <div className="tabs" role="tablist" aria-label="Space">
        {SPACES.map((item) => (
          <button key={item} type="button" role="tab" className="tab" aria-selected={space === item} onClick={() => setSpace(item)}>
            {SPACE_LABEL[item]}
          </button>
        ))}
      </div>

      <main className="view">
        {space === "passenger" && <RideFeature><PassengerPanel /></RideFeature>}
        {space === "driver" && <RideFeature><DriverPanel /></RideFeature>}
        {space === "history" && (
          <>
            <RideFeature><HistoryPanel /></RideFeature>
            <h2 className="title">Contract</h2>
            <ContractInfo />
          </>
        )}
      </main>
    </div>
  );
}
