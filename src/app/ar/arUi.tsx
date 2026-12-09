import type { PostingStatus, ReconStatus } from "./types";

export const AR_COLORS = {
  notDue: "#f59e0b",
  dueToday: "#16a34a",
  overdue: "#e54d4d",
  neutral: "#4f6ef7",
};

const RECON_COLOR: Record<ReconStatus, string> = {
  "Fully Reconciled": "#16a34a",
  "Partially Matched": "#f59e0b",
  "Needs Review": "#e54d4d",
  Unmatched: "#888896",
};
const POSTING_COLOR: Record<PostingStatus, string> = {
  "Ready to Post": "#4f6ef7",
  Posted: "#16a34a",
  "Not Eligible": "#888896",
};

export function Pill({ text, color }: { text: string; color: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 whitespace-nowrap"
      style={{ fontSize: 11, fontWeight: 600, color, background: `${color}1a` }}
    >
      <span style={{ width: 6, height: 6, borderRadius: 999, background: color }} />
      {text}
    </span>
  );
}

export const ReconBadge = ({ status }: { status: ReconStatus }) => <Pill text={status} color={RECON_COLOR[status]} />;
export const PostingBadge = ({ status }: { status: PostingStatus }) => <Pill text={status} color={POSTING_COLOR[status]} />;

export function SectionCard({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)", background: "var(--card)" }}>
      <div className="flex items-center justify-between px-4 py-2" style={{ minHeight: 40, background: "var(--muted)", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.05em" }}>{title}</span>
        {right}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Segmented<T extends string>({ items, value, onChange }: { items: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg p-0.5" style={{ background: "var(--muted)", border: "1px solid var(--border)" }} role="tablist">
      {items.map((p) => {
        const on = value === p.id;
        return (
          <button
            key={p.id}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(p.id)}
            className="rounded-md px-3 py-1 transition-colors"
            style={{ fontSize: 12, fontWeight: on ? 600 : 500, background: on ? "var(--card)" : "transparent", color: on ? "var(--foreground)" : "var(--muted-foreground)", boxShadow: on ? "0 1px 2px rgba(0,0,0,0.08)" : "none", border: "none", cursor: "pointer" }}
          >
            {p.label}
          </button>
        );
      })}
    </div>
  );
}

