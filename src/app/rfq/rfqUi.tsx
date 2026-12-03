import { Check, Lock } from "lucide-react";
import type { RfqStatus } from "./types";

export const STATUS_COLOR: Record<RfqStatus, string> = {
  Draft: "#888896",
  Active: "#6b8cff",
  "Awaiting Quotes": "#fbbf24",
  "Quotes Received": "#4ade80",
  Completed: "#22b8b0",
};

export function StatusBadge({ status }: { status: RfqStatus }) {
  const color = STATUS_COLOR[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full"
      style={{ padding: "2px 10px", fontSize: 11, fontWeight: 500, background: "var(--muted)", color: "var(--foreground)", whiteSpace: "nowrap" }}
    >
      <span className="rounded-full" style={{ width: 6, height: 6, background: color }} />
      {status}
    </span>
  );
}

export function LockedBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full"
      style={{ padding: "2px 10px", fontSize: 11, fontWeight: 500, background: "var(--muted)", color: "var(--muted-foreground)" }}
    >
      <Lock size={11} />
      Locked · read-only
    </span>
  );
}

export function SectionCard({
  title, action, children,
}: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-xl overflow-hidden w-full" style={{ background: "var(--card)", border: "1px solid var(--border)", flexShrink: 0 }}>
      <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
        <p style={{ fontSize: 12, fontWeight: 600, color: "var(--foreground)" }}>{title}</p>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  fontSize: 10, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.07em",
};

const controlStyle: React.CSSProperties = {
  height: 34, background: "var(--secondary)", border: "1px solid var(--border)", borderRadius: 8,
  outline: "none", fontSize: 13, color: "var(--foreground)", padding: "0 10px", width: "100%",
};

export function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span style={labelStyle}>
        {label.toUpperCase()} {required && <span style={{ color: "#ef4444" }}>*</span>}
      </span>
      {children}
    </div>
  );
}

export function TextInput({
  value, onChange, placeholder, type = "text", min, disabled,
}: { value: string; onChange: (v: string) => void; placeholder?: string; type?: string; min?: string; disabled?: boolean }) {
  return (
    <input
      type={type} value={value} min={min} disabled={disabled} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      style={{ ...controlStyle, opacity: disabled ? 0.7 : 1 }}
    />
  );
}

export function SelectInput({
  value, onChange, options, placeholder,
}: { value: string; onChange: (v: string) => void; options: string[]; placeholder?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{ ...controlStyle, cursor: "pointer" }}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

export function TextArea({
  value, onChange, placeholder, rows = 3,
}: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <textarea
      value={value} rows={rows} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      style={{ ...controlStyle, height: "auto", padding: "8px 10px", resize: "vertical", fontFamily: "inherit" }}
    />
  );
}

export function PrimaryButton({
  children, onClick, disabled, icon,
}: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; icon?: React.ReactNode }) {
  return (
    <button
      onClick={onClick} disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5"
      style={{
        fontSize: 12, fontWeight: 500, background: "var(--foreground)", color: "var(--background)",
        border: "none", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.45 : 1, whiteSpace: "nowrap",
      }}
    >
      {icon}{children}
    </button>
  );
}

export function SecondaryButton({
  children, onClick, disabled, icon,
}: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; icon?: React.ReactNode }) {
  return (
    <button
      onClick={onClick} disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5"
      style={{
        fontSize: 12, fontWeight: 500, background: "var(--card)", color: "var(--foreground)",
        border: "1px solid var(--border)", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.45 : 1, whiteSpace: "nowrap",
      }}
    >
      {icon}{children}
    </button>
  );
}

export function Stepper({
  steps, current, onSelect, maxReached,
}: { steps: string[]; current: number; onSelect: (i: number) => void; maxReached: number }) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        const reachable = i <= maxReached;
        return (
          <div key={label} className="flex items-center gap-1">
            <button
              onClick={() => reachable && onSelect(i)}
              disabled={!reachable}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5"
              style={{
                background: active ? "var(--accent)" : "transparent", border: "none",
                cursor: reachable ? "pointer" : "not-allowed", opacity: reachable ? 1 : 0.5, whiteSpace: "nowrap",
              }}
            >
              <span
                className="flex items-center justify-center rounded-full"
                style={{
                  width: 20, height: 20, fontSize: 10, fontWeight: 600,
                  background: active || done ? "var(--foreground)" : "var(--muted)",
                  color: active || done ? "var(--background)" : "var(--muted-foreground)",
                }}
              >
                {done ? <Check size={11} /> : i + 1}
              </span>
              <span style={{ fontSize: 12, fontWeight: active ? 600 : 500, color: active ? "var(--foreground)" : "var(--muted-foreground)" }}>
                {label}
              </span>
            </button>
            {i < steps.length - 1 && <span style={{ width: 16, height: 1, background: "var(--border)" }} />}
          </div>
        );
      })}
    </div>
  );
}

export function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full" style={{ padding: "1px 8px", fontSize: 11, background: "var(--muted)", color: "var(--muted-foreground)", whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

/** One soft violet used for everything the (mock) AI produces, so it reads as "AI" at a glance. */
export const AI_COLOR = "#9b87f5";
export const aiTint = (alpha: string) => `${AI_COLOR}${alpha}`;
