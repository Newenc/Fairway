import type { ButtonHTMLAttributes, ReactNode } from "react";

// Shared components of every screen. Look and wording rules: docs/design.md.

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** go: the one action that moves the ride forward. danger: costs money or cannot be undone. */
  kind?: "go" | "quiet" | "danger";
  small?: boolean;
  /** A square button showing only an icon; give it an aria-label. */
  icon?: boolean;
};

export function Button({ kind = "quiet", small, icon, className, type = "button", ...props }: ButtonProps) {
  const classes = ["btn", `btn-${kind}`, small && "btn-small", icon && "btn-icon", className].filter(Boolean).join(" ");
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

const ICONS = {
  send: <><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" /></>,
  pin: <><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></>,
  leave: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  refresh: <><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 4v5h-5" /></>,
  locate: <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>,
  scan: <><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" /></>,
} as const;

/** Decorative: the button's text or aria-label carries the meaning. */
export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
