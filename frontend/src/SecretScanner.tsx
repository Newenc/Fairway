import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";

interface Props { onSecret: (secret: string) => void; disabled?: boolean }

export function SecretScanner({ onSecret, disabled = false }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const controls = useRef<IScannerControls | null>(null);
  const mounted = useRef(true);
  const scanId = useRef(0);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string>();

  function stop() {
    scanId.current += 1;
    controls.current?.stop();
    controls.current = null;
    setScanning(false);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      scanId.current += 1;
      controls.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (disabled) stop();
  }, [disabled]);

  async function start() {
    if (!video.current) return;
    setError(undefined);
    setScanning(true);
    const currentScan = ++scanId.current;
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (!mounted.current || currentScan !== scanId.current) return;
      const reader = new BrowserQRCodeReader();
      const active = await reader.decodeFromVideoDevice(undefined, video.current, (result, _error, scannerControls) => {
        if (!result || currentScan !== scanId.current) return;
        const value = result.getText().trim();
        if (!/^0x[0-9a-fA-F]{64}$/.test(value)) {
          setError("This QR code is not a 32-byte pickup secret.");
          return;
        }
        onSecret(value);
        scannerControls.stop();
        scanId.current += 1;
        controls.current = null;
        setScanning(false);
      });
      if (mounted.current && currentScan === scanId.current) controls.current = active;
      else active.stop();
    } catch (cause) {
      if (currentScan !== scanId.current || !mounted.current) return;
      setError(cause instanceof Error ? cause.message : "Camera unavailable. Paste the secret below.");
      setScanning(false);
    }
  }

  return <div className="scanner">
    <button type="button" onClick={() => void start()} disabled={scanning || disabled}>Scan pickup QR</button>
    {scanning && <button type="button" onClick={stop}>Stop camera</button>}
    <video ref={video} muted playsInline className={scanning ? "scanner-video" : "scanner-video hidden"} />
    {error && <p className="bad" role="alert">{error}</p>}
  </div>;
}
