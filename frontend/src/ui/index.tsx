import type { ButtonHTMLAttributes, ReactNode } from "react";

// Shared components of every screen. Look and wording rules: docs/design.md.

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** go: the one action that moves the ride forward. danger: costs money or cannot be undone. */
  kind?: "go" | "quiet" | "danger";
  small?: boolean;
};

export function Button({ kind = "quiet", small, className, type = "button", ...props }: ButtonProps) {
  const classes = ["btn", `btn-${kind}`, small && "btn-small", className].filter(Boolean).join(" ");
  return <button type={type} className={classes} {...props} />;
}

/** What is happening, in the user's words, with one line of detail. */
export function Status({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <>
      <h2 className="status">{children}</h2>
      {sub && <p className="sub">{sub}</p>}
    </>
  );
}

/** The big number of a screen: <Amount value="14.00" label="of 20.00 USDC paid" />. */
export function Amount({ value, label }: { value: string; label: string }) {
  return (
    <p className="amount">
      {value} <small>{label}</small>
    </p>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return <dl className="rows">{children}</dl>;
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The fare as a road: one dash per tranche, yellow once signed. */
export function Road({ signed, total = 20 }: { signed: number; total?: number }) {
  return (
    <div className="road" role="img" aria-label={`${signed} of ${total} tranches of the fare signed`}>
      <div className="road-dashes">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < signed ? "signed" : undefined} />
        ))}
      </div>
      <div className="road-ends">
        <span>Pickup</span>
        <span>Destination</span>
      </div>
    </div>
  );
}

/** Time running or a cost about to start. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="note">{children}</p>;
}

export type ChipKind = "wait" | "move" | "done" | "off" | "bad";

export function Chip({ kind, children }: { kind: ChipKind; children: ReactNode }) {
  return <span className={`chip chip-${kind}`}>{children}</span>;
}

/** The buttons of a screen, pushed to the bottom, the main one first. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="actions">{children}</div>;
}
