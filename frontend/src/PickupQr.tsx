import { useEffect, useState } from "react";
import { toDataURL } from "qrcode";
import type { Hex } from "viem";
import { loadSecret } from "./lib/pickupSecret";
import { Button, Icon } from "./ui";

/** The passenger's pickup secret as a QR code for the driver to scan, and as text for the two-window demo. */
export function PickupQr({ commit }: { commit: Hex }) {
  const secret = loadSecret(commit);
  const [image, setImage] = useState<string>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!secret) return;
    let stopped = false;
    toDataURL(secret, { errorCorrectionLevel: "M", margin: 2, width: 256 })
      .then((url) => { if (!stopped) setImage(url); })
      .catch(() => { if (!stopped) setImage(undefined); });
    return () => {
      stopped = true;
    };
  }, [secret]);

  if (!secret) {
    return (
      <p className="hint bad" role="alert">
        This browser does not have the pickup code for this ride. Open Fairway in the browser you ordered from:
        without the code the driver cannot start the ride.
      </p>
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret ?? "");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      // Clipboard blocked: the text below stays selectable.
    }
  }

  return (
    <div className="qr">
      {image ? <img src={image} width={256} height={256} alt="Pickup code for your driver" /> : <p className="hint">Drawing the code...</p>}
      <p className="hint">Only someone next to you can scan it. Do not send it to anyone.</p>
      <p className="secret-row">
        <code className="secret">{secret}</code>
        <Button small icon aria-label={copied ? "Copied" : "Copy"} title={copied ? "Copied" : "Copy"} onClick={() => void copy()}><Icon name={copied ? "check" : "copy"} /></Button>
      </p>
    </div>
  );
}
