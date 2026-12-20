import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AlarmClock, CalendarClock, ChevronRight, CircleDollarSign, HandCoins, Landmark, Settings2, TrendingUp } from "lucide-react";
import { arVersion, fmtInr, fmtInrFull, getDashboard, getScope, subscribeAr } from "./arStore";
import { ARBucketSettings, type BucketList } from "./ARBucketSettings";
import { ARFormHost, useArHeaderActions } from "./ARForms";
import type { BucketSummary, Period } from "./types";
import { AR_COLORS, Segmented } from "./arUi";
import { ARFlashReport } from "./ARFlashReport";
import { ARDrilldown } from "./ARDrilldown";


const PERIODS: { id: Period; label: string }[] = [
  { id: "month", label: "For the Month" },
  { id: "year", label: "For the Year" },
];

function PeriodSwitch({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="inline-flex rounded-lg p-0.5" style={{ background: "var(--muted)", border: "1px solid var(--border)" }} role="tablist">
      {PERIODS.map((p) => {
        const on = value === p.id;
        return (
          <button
            key={p.id}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(p.id)}
            className="rounded-md px-3 py-1 transition-colors"
            style={{
              fontSize: 12,
              fontWeight: on ? 600 : 500,
              background: on ? "var(--card)" : "transparent",
              color: on ? "var(--foreground)" : "var(--muted-foreground)",
              boxShadow: on ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
              border: "none",
              cursor: "pointer",
            }}
          >
            {p.label}
          </button>
        );
      })}
    </div>
  );
}

function Indicator({ label, value, sign, icon: Icon, color, strong }: { label: string; value: number; sign?: "+" | "−" | "="; icon: typeof Landmark; color: string; strong?: boolean }) {
  return (
    <div className="rounded-lg px-4 py-3 flex flex-col gap-2" style={{ background: strong ? `${color}0f` : "var(--background)", border: `1px solid ${strong ? `${color}55` : "var(--border)"}` }}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2" style={{ fontSize: 11, fontWeight: 600, color: strong ? color : "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          <span className="flex items-center justify-center rounded-md" style={{ width: 24, height: 24, background: `${color}1a`, color }}><Icon size={14} /></span>
          {label}
        </span>
        {sign && <span className="flex items-center justify-center rounded-full" style={{ width: 20, height: 20, fontSize: 13, fontWeight: 600, background: "var(--muted)", color: "var(--muted-foreground)" }}>{sign}</span>}
      </div>
      <p title={fmtInrFull(value)} style={{ fontSize: 24, fontWeight: 700, color: strong ? color : "var(--foreground)", lineHeight: 1.1 }}>{fmtInr(value)}</p>
    </div>
  );
}

function BucketRow({ b, max, color, onOpen, selected }: { b: BucketSummary; max: number; color: string; onOpen: () => void; selected: boolean }) {
  const pct = max > 0 ? (b.value / max) * 100 : 0;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      className="ar-bucket grid items-center gap-3 cursor-pointer rounded hover:bg-secondary/60"
      style={{ padding: "6px 4px", margin: "0 -4px", background: selected ? `${color}14` : undefined, outline: selected ? `1px solid ${color}55` : "none" }}
    >
      <span className="truncate" title={b.label} style={{ fontSize: 12, color: "var(--foreground)" }}>{b.label}</span>
      <div className="ar-bar rounded-full overflow-hidden" style={{ height: 6, background: "var(--muted)" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 999, minWidth: b.value > 0 ? 4 : 0 }} />
      </div>
      <span title={fmtInrFull(b.value)} style={{ fontSize: 12, fontWeight: 600, textAlign: "right", color: "var(--foreground)", whiteSpace: "nowrap" }}>{fmtInr(b.value)}</span>
      <span style={{ fontSize: 11, color: "var(--muted-foreground)", textAlign: "right", minWidth: 18 }}>{b.count}</span>
      <ChevronRight size={14} style={{ color: selected ? color : "var(--muted-foreground)" }} />
    </div>
  );
}

function CategoryCard({
  title,
  hint,
  color,
  icon: Icon,
  value,
  count,
  buckets,
  onOpen,
  scopeAll,
  scope,
  onConfigure,
}: {
  onOpen: (scopeId: string) => void;
  title: string;
  hint: string;
  color: string;
  icon: typeof AlarmClock;
  value: number;
  count: number;
  buckets?: BucketSummary[];
  scopeAll: string;
  scope: string | null;
  onConfigure?: () => void;
}) {
  const max = buckets ? Math.max(...buckets.map((b) => b.value), 1) : 1;
  return (
    <div className="ar-card rounded-xl px-5 py-4 flex flex-col min-w-0" style={{ background: "var(--card)", border: "1px solid var(--border)", containerType: "inline-size" }}>
      <div className="flex items-center justify-between cursor-pointer" onClick={() => onOpen(scopeAll)} title="View all customers in this group">
        <span className="flex items-center gap-1.5" style={{ fontSize: 11, fontWeight: 600, color, textTransform: "uppercase", letterSpacing: "0.05em" }}><Icon size={15} />{title}</span>
        <span className="flex items-center gap-2" style={{ fontSize: 11, color: scope === scopeAll ? color : "var(--muted-foreground)", fontWeight: 500 }}>
          {onConfigure && (
            <button
              onClick={(e) => { e.stopPropagation(); onConfigure(); }}
              title={`Configure ${title} buckets`}
              aria-label={`Configure ${title} buckets`}
              className="flex items-center justify-center rounded hover:bg-secondary/60"
              style={{ width: 22, height: 22, border: "none", background: "none", cursor: "pointer", color: "var(--muted-foreground)" }}
            >
              <Settings2 size={13} />
            </button>
          )}
          <span className="flex items-center gap-1">View all <ChevronRight size={13} /></span>
        </span>
      </div>
      <p title={fmtInrFull(value)} className="text-3xl font-extrabold" style={{ color, marginTop: 4 }}>{fmtInr(value)}</p>
      <p style={{ fontSize: 11, color: "var(--muted-foreground)", marginTop: 2 }}>
        {count} invoice{count === 1 ? "" : "s"} · {hint}
      </p>
      {buckets && (
        <div className="mt-3" style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
          {buckets.map((b) => (
            <BucketRow key={b.id} b={b} max={max} color={color} onOpen={() => onOpen(b.id)} selected={scope === b.id} />
          ))}
        </div>
      )}
    </div>
  );
}

export function AROverviewPage() {
  const [period, setPeriod] = useState<Period>("month");
  const [scope, setScope] = useState<string | null>(null);
  const [view, setView] = useState<"dashboard" | "flash">("dashboard");
  const ver = useSyncExternalStore(subscribeAr, arVersion, arVersion);
  useArHeaderActions();
  const d = useMemo(() => getDashboard(period), [period, ver]);
  const [configOpen, setConfigOpen] = useState<BucketList | null>(null);
  // Close the drill-down if its bucket no longer exists after a settings change.
  useEffect(() => { if (scope && !getScope(scope)) setScope(null); }, [ver, scope]);
  const drillRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scope) drillRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [scope]);

  // Overdue first: it is the urgent one, then Due today, then Not Due.
  const parts = [
    { label: "Overdue", value: d.overdue.value, color: AR_COLORS.overdue },
    { label: "Due today", value: d.dueToday.value, color: AR_COLORS.dueToday },
    { label: "Not Due", value: d.notDue.value, color: AR_COLORS.notDue },
  ];
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;

  return (
    <main className="flex-1 overflow-y-auto px-8 py-6 flex flex-col gap-5">
      <style>{`
        .ar-bucket { grid-template-columns: minmax(0, 1fr) minmax(16px, 64px) auto auto 14px; }
        @container (max-width: 270px) {
          .ar-bucket { grid-template-columns: minmax(0, 1fr) auto auto 14px; gap: 8px; }
          .ar-bar { display: none; }
        }
      `}</style>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-4">
          <Segmented<"dashboard" | "flash"> items={[{ id: "dashboard" as const, label: "Dashboard" }, { id: "flash" as const, label: "Flash Report" }]} value={view} onChange={setView} />
          {view === "dashboard" && (
            <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>
              {d.periodLabel} · as on {new Date(d.asOn).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
            </p>
          )}
        </div>
        {view === "dashboard" && <PeriodSwitch value={period} onChange={setPeriod} />}
      </div>

      {view === "flash" ? <ARFlashReport /> : (<>

      {/* Total outstanding */}
      <div className="rounded-xl px-6 py-5" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
        <div className="flex items-center gap-2 mb-4">
          <CircleDollarSign size={16} style={{ color: AR_COLORS.neutral }} />
          <span style={{ fontSize: 11, fontWeight: 600, color: AR_COLORS.neutral, textTransform: "uppercase", letterSpacing: "0.05em" }}>Total Outstanding</span>
          <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>· {d.outstandingCount} open invoices</span>
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <Indicator label="Opening" value={d.opening} icon={Landmark} color="#6b7280" />
          <Indicator label="Sales" value={d.sales} sign="+" icon={TrendingUp} color="#4f6ef7" />
          <Indicator label="Collected" value={d.collected} sign="−" icon={HandCoins} color="#16a34a" />
          <Indicator label="Outstanding" value={d.totalOutstanding} sign="=" icon={CircleDollarSign} color={AR_COLORS.neutral} strong />
        </div>

        <div className="flex rounded-full overflow-hidden mt-5" style={{ height: 6, background: "var(--muted)" }}>
          {parts.map((p) => (
            <div key={p.label} title={`${p.label}: ${fmtInrFull(p.value)}`} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
          ))}
        </div>
        <div className="flex items-center gap-5 mt-2">
          {parts.map((p) => (
            <span key={p.label} className="flex items-center gap-1.5" style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>
              <span style={{ width: 8, height: 8, borderRadius: 999, background: p.color }} />
              {p.label} · {Math.round((p.value / total) * 100)}%
            </span>
          ))}
        </div>
      </div>

      {/* Split */}
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(3, minmax(190px, 1fr))", alignItems: "start" }}>
        <CategoryCard title="Overdue" hint="past due date" color={AR_COLORS.overdue} icon={AlarmClock} value={d.overdue.value} count={d.overdue.count} buckets={d.overdue.buckets} scope={scope} onOpen={setScope} scopeAll="od-all" onConfigure={() => setConfigOpen("overdue")} />
        <CategoryCard title="Due today" hint="falls due today" color={AR_COLORS.dueToday} icon={AlarmClock} value={d.dueToday.value} count={d.dueToday.count} scope={scope} onOpen={setScope} scopeAll="due-today" />
        <CategoryCard title="Not Due" hint="due date ahead" color={AR_COLORS.notDue} icon={CalendarClock} value={d.notDue.value} count={d.notDue.count} buckets={d.notDue.buckets} scope={scope} onOpen={setScope} scopeAll="nd-all" onConfigure={() => setConfigOpen("notDue")} />
      </div>

      {scope && (
        <div ref={drillRef}>
          <ARDrilldown key={scope} scopeId={scope} onClose={() => setScope(null)} />
        </div>
      )}
      </>)}
      <ARFormHost />
      {configOpen && <ARBucketSettings which={configOpen} onClose={() => setConfigOpen(null)} />}
    </main>
  );
}
