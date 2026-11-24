import { useState } from "react";
import type { Address, Hex } from "viem";
import type { DriverConfig, DriverRideData, NoShowOutcome } from "./lib/driver";
import { NO_SHOW } from "./lib/driver";
import type { Tx } from "./lib/useTx";
import { waitFeeAt } from "./lib/fare";
import { DriverNoShowOutcome } from "./DriverNoShowOutcome";
import { DriverVoucher } from "./DriverVoucher";
import { RelayPanel } from "./RelayPanel";
import { SecretScanner } from "./SecretScanner";
import { Actions, Button, Chip, Note, Row, Rows, Status } from "./ui";
import { clock, countdown, usdc } from "./ui/format";

interface Props {
  ride: DriverRideData;
  rideAddress: Address;
  config: DriverConfig;
  now: bigint;
  canAct: boolean;
  tx: Tx;
  outcome?: NoShowOutcome;
  onMarkArrived: () => void;
  onCancel: () => void;
  onStart: (secret: string) => void;
  onClaimNoShow: () => void;
  onFinalize: () => void;
  onSettle: (amount: bigint, signature: Hex) => void;
}

export function DriverRide({
  ride,
  rideAddress,
  config,
  now,
  canAct,
  tx,
  outcome,
  onMarkArrived,
  onCancel,
  onStart,
  onClaimNoShow,
  onFinalize,
  onSettle,
}: Props) {
  const [secret, setSecret] = useState("");
  const id = ride.id.toString();
  const noShowAt = ride.arrivedAt + BigInt(config.noShowWait);
  const finalizeAt = ride.claimedAt + BigInt(config.challengeWindow);
  const locked = ride.fare + ride.maxWaitFee;
  const claimFee = config.cancelFee < locked ? config.cancelFee : locked;
  const waitingFee = waitFeeAt(now, ride.arrivedAt, config.freeWait, config.waitFeePerMinute, ride.maxWaitFee);
  const canClaim = ride.status === 3 && now >= noShowAt;
  const canFinalize = ride.status === 5 && ride.claim === NO_SHOW && now >= finalizeAt;

  return (
    <li>
      <div className="item-head">
        <span>Ride {id}, zone {ride.zone}</span>
        <Chip kind={ride.status === 7 && ride.claim === NO_SHOW ? "bad" : ride.status === 4 ? "move" : "wait"}>
          {label(ride)}
        </Chip>
      </div>

      {ride.status === 2 && (
        <>
          <Status sub={`Arrive before ${clock(ride.arriveDeadline)}.`}>On your way</Status>
          {now < ride.arriveDeadline && <Note>{countdown(ride.arriveDeadline - now)} left to reach the pickup.</Note>}
        </>
      )}
      {(ride.status === 2 || ride.status === 3 || ride.status === 4) && (
        <RelayPanel
          rideId={ride.id}
          passenger={ride.passenger}
          driver={ride.driver}
          status={ride.status}
          voucherKey={ride.voucherKey}
        />
      )}

      {ride.status === 2 && (
        <Actions>
          <Button kind="go" disabled={!canAct || tx.busy || now >= ride.arriveDeadline} onClick={onMarkArrived}>
            I'm at the pickup
          </Button>
          <Button kind="danger" disabled={!canAct || tx.busy} onClick={onCancel}>
            Cancel ride, costs your {usdc(config.driverBond)} bond
          </Button>
        </Actions>
      )}

      {ride.status === 3 && (
        <>
          <Status sub="Scan the passenger's pickup code when you are together.">Waiting at the pickup</Status>
          <Rows>
            <Row label="No-show claim available">
              {now < noShowAt ? `${clock(noShowAt)} (in ${countdown(noShowAt - now)})` : "Now"}
            </Row>
            <Row label="Waiting fee so far">{usdc(waitingFee)}</Row>
          </Rows>
          <SecretScanner
            disabled={!canAct || tx.busy}
            onSecret={(value) => {
              setSecret(value);
              onStart(value);
            }}
          />
          <label className="field">
            Or paste the pickup code
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder="0x followed by 64 characters"
              value={secret}
              onChange={(event) => setSecret(event.target.value.trim())}
            />
          </label>
          <Actions>
            <Button disabled={!canAct || tx.busy || !/^0x[0-9a-fA-F]{64}$/.test(secret)} onClick={() => onStart(secret)}>
              Start ride
            </Button>
            <Button kind="danger" disabled={!canAct || tx.busy || !canClaim} onClick={onClaimNoShow}>
              {canClaim ? `Passenger no-show, claim the ${usdc(claimFee)} fee` : `No-show claim in ${countdown(noShowAt - now)}`}
            </Button>
          </Actions>
        </>
      )}

      {ride.status === 4 && (
        <DriverVoucher
          ride={ride}
          rideAddress={rideAddress}
          config={config}
          canAct={canAct}
          tx={tx}
          onSettle={onSettle}
        />
      )}

      {ride.status === 5 && ride.claim === NO_SHOW && (
        <>
          <Status sub={`The passenger can contest until ${clock(finalizeAt)}.`}>No-show claim opened</Status>
          {now < finalizeAt && <Note>{countdown(finalizeAt - now)} left for a contest before you can finalize.</Note>}
          <Rows>
            <Row label="Fee you will receive">{usdc(claimFee)}</Row>
            <Row label="Bond returned">{usdc(config.driverBond)}</Row>
          </Rows>
          <Actions>
            <Button kind="go" disabled={!canAct || tx.busy || !canFinalize} onClick={onFinalize}>
              {canFinalize ? `Get no-show fee ${usdc(claimFee + config.driverBond)}` : "Waiting for the challenge window"}
            </Button>
          </Actions>
        </>
      )}

      {ride.status === 7 && ride.claim === NO_SHOW && (
        <DriverNoShowOutcome outcome={outcome} cancelFee={claimFee} bond={config.driverBond} />
      )}
    </li>
  );
}

function label(ride: DriverRideData): string {
  if (ride.status === 2) return "On your way";
  if (ride.status === 3) return "Waiting at the pickup";
  if (ride.status === 4) return "On the ride";
  if (ride.status === 5) return "No-show claim";
  if (ride.status === 7 && ride.claim === NO_SHOW) return "No-show closed";
  return "Active ride";
}
