import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AlarmClock, BookOpen, CalendarClock, Check, ChevronRight, Copy, Eye, FileText, Inbox, Landmark, Layers, Paperclip, Percent, Search, ShoppingCart, SlidersHorizontal, Sparkles, TriangleAlert, X } from "lucide-react";
import { useActivity } from "../contexts";
import { arVersion, canPost, fmtDate, fmtInr, fmtInrFull, getPosting, subscribeAr } from "./arStore";
import { ARFormHost, useArHeaderActions } from "./ARForms";
import { fmtReceived, getInboxPayments, type InboxBucket, type InboxLine, type InboxPayment, type LinkedRecord } from "./inbox";
import { AR_COLORS, Pill, PostingBadge, ReconBadge, SectionCard, Segmented } from "./arUi";
import { iso, today } from "./seed";
import type { ReconStatus } from "./types";

type DatePreset = "all" | "today" | "7d" | "month" | "lastmonth" | "custom";
type Sort = "newest" | "oldest" | "amount" | "action";
interface Filters { received: DatePreset; from: string; to: string; statuses: ReconStatus[]; posting: ("open" | "posted")[]; modes: string[]; min: string; max: string }
const NO_FILTERS: Filters = { received: "all", from: "", to: "", statuses: [], posting: [], modes: [], min: "", max: "" };
type View = "all" | "action" | "done";

const BUCKETS: { id: InboxBucket; title: string; hint: string; color: string; icon: typeof AlarmClock }[] = [
  { id: "overdue", title: "Overdue", hint: "received after the due date", color: AR_COLORS.overdue, icon: AlarmClock },
  { id: "today", title: "Due", hint: "received on the due date", color: AR_COLORS.dueToday, icon: AlarmClock },
  { id: "notdue", title: "Not Due", hint: "received before the due date", color: AR_COLORS.notDue, icon: CalendarClock },
];
const PRESETS: { id: DatePreset; label: string }[] = [
  { id: "all", label: "Any time" }, { id: "today", label: "Today" }, { id: "7d", label: "Last 7 days" }, { id: "month", label: "This month" }, { id: "lastmonth", label: "Last month" }, { id: "custom", label: "Custom" },
];
const STATUS_OPTIONS: { id: ReconStatus; label: string }[] = [
  { id: "Needs Review", label: "Needs Review" }, { id: "Partially Matched", label: "Partially Matched" }, { id: "Unmatched", label: "Unmatched" }, { id: "Fully Reconciled", label: "Reconciled" },
];
const MODES = ["RTGS", "NEFT", "UPI", "Cheque"];
const SORTS: { id: Sort; label: string }[] = [
  { id: "newest", label: "Newest first" }, { id: "oldest", label: "Oldest first" }, { id: "amount", label: "Amount: high to low" }, { id: "action", label: "Needs action first" },
];
const STATUS_COLOR: Record<ReconStatus, string> = { "Fully Reconciled": "#16a34a", "Partially Matched": "#f59e0b", "Needs Review": "#e54d4d", Unmatched: "#888896" };
const TONE = { ok: "#16a34a", warn: "#f59e0b", bad: "#e54d4d", muted: "#888896" } as const;
const needsAction = (s: ReconStatus) => s !== "Fully Reconciled";

function dateRange(p: DatePreset, from = "", to = ""): { start?: string; end?: string } {
  const t = today();
  if (p === "today") return { start: iso(t), end: iso(t) };
  if (p === "custom") return { start: from || undefined, end: to || undefined };
  const y = t.getUTCFullYear(), m = t.getUTCMonth();
  if (p === "7d") return { start: iso(new Date(t.getTime() - 7 * 86400000)), end: iso(t) };
  if (p === "month") return { start: iso(new Date(Date.UTC(y, m, 1))), end: iso(t) };
  if (p === "lastmonth") return { start: iso(new Date(Date.UTC(y, m - 1, 1))), end: iso(new Date(Date.UTC(y, m, 0))) };
  return {};
}

function dayGroup(isoDt: string): string {
  const d = isoDt.slice(0, 10);
  const days = Math.round((Date.parse(iso(today())) - Date.parse(d)) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return "Earlier this week";
  return new Date(d).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.04em" };
const th: React.CSSProperties = { ...lbl, textAlign: "left", padding: "9px 12px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const td: React.CSSProperties = { fontSize: 13, padding: "11px 12px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const outlineBtn: React.CSSProperties = { fontSize: 12, fontWeight: 500, borderRadius: 8, padding: "7px 12px", cursor: "pointer", border: "1px solid var(--border)", background: "none", color: "var(--foreground)" };
const solidBtn: React.CSSProperties = { fontSize: 12, fontWeight: 500, borderRadius: 8, padding: "7px 14px", cursor: "pointer", border: "none", background: "var(--foreground)", color: "var(--background)" };

function Badge({ name, size = 36 }: { name: string; size?: number }) {
  return <span className="flex items-center justify-center rounded-full flex-shrink-0" style={{ width: size, height: size, background: "rgba(107,140,255,0.12)", color: "#6b8cff", fontSize: size * 0.34, fontWeight: 700 }}>{initials(name)}</span>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p style={lbl}>{label}</p>
      <div style={{ fontSize: 13, marginTop: 3, color: "var(--foreground)" }}>{children}</div>
    </div>
  );
}

function useWorkbench() {
  const { openActivity, setActivePanel } = useActivity();
  return (type: "AR Payment" | "AR Invoice", id: string, status: string) => {
    openActivity({ type, id, status, createdBy: "Alex Johnson", createdDate: new Date().toISOString().slice(0, 10) });
    setActivePanel("ai"); // the Workbench is the AI panel with this record as its context
  };
}

// ---------- left: the inbox ----------

function PaymentRow({ p, on, onClick }: { p: InboxPayment; on: boolean; onClick: () => void }) {
  const { time } = fmtReceived(p.receivedAt);
  const c = STATUS_COLOR[p.status];
  return (
    <button
      onClick={onClick}
      aria-current={on}
      title="Open this payment"
      className="group w-full text-left flex items-start gap-3 hover:bg-secondary/60"
      style={{ padding: "11px 14px 11px 12px", border: "none", borderBottom: "1px solid var(--border)", borderLeft: `3px solid ${on ? "#6b8cff" : "transparent"}`, background: on ? "var(--accent)" : undefined, cursor: "pointer", color: "var(--foreground)" }}
    >
      <Badge name={p.customer.name} size={32} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate" style={{ fontSize: 13, fontWeight: needsAction(p.status) && !p.posted ? 700 : 500 }}>{p.customer.name}</span>
          <span style={{ fontSize: 11, color: "var(--muted-foreground)", whiteSpace: "nowrap" }}>{time}</span>
        </span>
        <span className="flex items-center justify-between gap-2" style={{ marginTop: 2 }}>
          <span className="flex items-center gap-1.5 truncate" style={{ fontSize: 12, color: "var(--muted-foreground)" }}>
            <Paperclip size={11} /> {p.lines.length ? `${p.lines.length} invoice${p.lines.length === 1 ? "" : "s"}` : "No invoice"} · {p.mode}
          </span>
          <span style={{ fontSize: 13, fontWeight: 700 }}>{fmtInr(p.total)}</span>
        </span>
        <span className="flex items-center justify-between gap-2" style={{ marginTop: 5 }}>
          <span className="flex items-center gap-1.5" style={{ fontSize: 11.5, fontWeight: 600, color: c }}>
            <span style={{ width: 6, height: 6, borderRadius: 999, background: c }} /> {p.status === "Fully Reconciled" ? "Reconciled" : p.status}
          </span>
          {p.posted ? <PostingBadge status="Posted" /> : <ChevronRight size={14} className="opacity-0 group-hover:opacity-100" style={{ color: "var(--muted-foreground)" }} />}
        </span>
      </span>
    </button>
  );
}

// ---------- right: payment detail ----------

const NODE_ICON = { "Purchase Order": ShoppingCart, "Bank Statement Line": Landmark, "TDS Certificate": Percent, "Customer Ledger": BookOpen } as const;
type TraceNode = { key: string; label: string; icon: typeof Layers; rec: Pick<LinkedRecord, "ref" | "status" | "tone" | "amount" | "note" | "date"> };

function chainFor(l: InboxLine): TraceNode[] {
  const inv: TraceNode = {
    key: "inv", label: "Invoice (SAP)", icon: Layers,
    rec: { ref: `SAP-${l.inv.invoiceNo}`, status: l.posting === "Posted" ? `Posted ${l.erpDoc}` : "Open", tone: l.posting === "Posted" ? "ok" : "muted", amount: l.gross, note: `Issued ${fmtDate(l.inv.invoiceDate)}, due ${fmtDate(l.inv.dueDate)}`, date: l.inv.invoiceDate },
  };
  return [inv, ...l.linked.map((r) => ({ key: r.label, label: r.label.replace(" Statement Line", " line"), icon: NODE_ICON[r.label], rec: r }))];
}

function TraceChain({ l }: { l: InboxLine }) {
  const nodes = chainFor(l);
  const firstIssue = nodes.findIndex((n) => n.rec.tone === "warn" || n.rec.tone === "bad");
  const [sel, setSel] = useState(firstIssue >= 0 ? firstIssue : nodes.length - 1);
  const n = nodes[sel];
  const c = TONE[n.rec.tone];
  return (
    <div className="flex flex-col gap-3">
      <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>Trace: follow this invoice through the records it was matched against. Select a step to see its record.</p>
      <div className="flex items-stretch flex-wrap gap-y-2" role="tablist" aria-label="Linked records">
        {nodes.map((x, i) => {
          const Icon = x.icon;
          const tc = TONE[x.rec.tone];
          const on = i === sel;
          return (
            <div key={x.key} className="flex items-center" style={{ flex: "1 1 120px", minWidth: 120 }}>
              <button
                role="tab"
                aria-selected={on}
                onClick={() => setSel(i)}
                className="flex-1 text-left rounded-lg px-3 py-2 hover:bg-secondary/60"
                style={{ border: `1px solid ${on ? tc : "var(--border)"}`, background: on ? `${tc}12` : "var(--card)", cursor: "pointer", color: "var(--foreground)" }}
              >
                <span className="flex items-center justify-between gap-1.5">
                  <Icon size={14} style={{ color: "var(--muted-foreground)" }} />
                  {x.rec.tone === "ok" ? <Check size={14} style={{ color: tc }} /> : x.rec.tone === "muted" ? <span style={{ width: 14, textAlign: "center", color: tc }}>–</span> : <TriangleAlert size={14} style={{ color: tc }} />}
                </span>
                <span className="block truncate" style={{ fontSize: 12, fontWeight: 600, marginTop: 4 }}>{x.label}</span>
                <span className="block truncate" style={{ fontSize: 11, color: tc }}>{x.rec.status}</span>
              </button>
              {i < nodes.length - 1 && <ChevronRight size={14} style={{ color: "var(--muted-foreground)", flexShrink: 0, margin: "0 2px" }} />}
            </div>
          );
        })}
      </div>
      <div className="rounded-lg px-4 py-3" style={{ background: "var(--background)", border: "1px solid var(--border)" }}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span style={{ fontSize: 13, fontWeight: 600 }}>{n.label}</span>
          <Pill text={n.rec.status} color={c} />
        </div>
        <div className="grid gap-4 mt-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
          <Field label="Reference"><span style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}>{n.rec.ref}</span></Field>
          {n.rec.amount !== undefined && <Field label="Amount"><b>{fmtInrFull(n.rec.amount)}</b></Field>}
          {n.rec.date && <Field label="Date">{fmtDate(n.rec.date)}</Field>}
        </div>
        <p style={{ fontSize: 12.5, color: "var(--muted-foreground)", marginTop: 8 }}>{n.rec.note}</p>
      </div>
    </div>
  );
}

function InvoiceRows({ l, open, onToggle, onWorkbench }: { l: InboxLine; open: boolean; onToggle: () => void; onWorkbench: () => void }) {
  return (
    <>
      <tr className="cursor-pointer hover:bg-secondary/60" style={{ background: open ? "var(--accent)" : undefined }} onClick={onToggle} aria-expanded={open} title={open ? "Hide the trace" : "Show the trace of linked records"}>
        <td style={td}>
          <span className="flex items-center gap-2">
            <ChevronRight size={14} style={{ color: "var(--muted-foreground)", transform: open ? "rotate(90deg)" : "none", transition: "transform 150ms" }} />
            <span style={{ fontWeight: 500, color: "#6b8cff" }}>{l.inv.invoiceNo}</span>
          </span>
        </td>
        <td style={td}>{fmtDate(l.inv.dueDate)}</td>
        <td style={{ ...td, textAlign: "right" }}>{fmtInrFull(l.gross)}</td>
        <td style={{ ...td, textAlign: "right", fontWeight: 600 }}>{fmtInrFull(l.net)}</td>
        <td style={{ ...td, textAlign: "right", color: l.balance > 0 ? "#f59e0b" : "var(--muted-foreground)" }}>{l.balance > 0 ? fmtInrFull(l.balance) : "—"}</td>
        <td style={td}><span className="flex items-center gap-1.5"><ReconBadge status={l.inv.recon} />{l.posting === "Posted" && <PostingBadge status="Posted" />}</span></td>
      </tr>
      {open && (
        <tr>
          <td colSpan={6} style={{ padding: 0, borderBottom: "1px solid var(--border)", background: "var(--muted)" }}>
            <div className="flex flex-col gap-3" style={{ padding: "14px 16px 16px 36px", whiteSpace: "normal" }}>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <p style={{ fontSize: 12.5, maxWidth: 520 }}><b>Match result:</b> {l.rule}{l.tds > 0 && <> · TDS {fmtInrFull(l.tds)} deducted by the customer</>}</p>
                <button onClick={(e) => { e.stopPropagation(); onWorkbench(); }} className="flex items-center gap-1.5" style={outlineBtn}><Sparkles size={13} /> Open invoice in Workbench</button>
              </div>
              <TraceChain l={l} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function AdviceViewer({ p, onClose }: { p: InboxPayment; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 flex justify-end" style={{ background: "rgba(0,0,0,0.3)", zIndex: 1050 }} onClick={onClose}>
      <div className="h-full flex flex-col" style={{ width: 520, maxWidth: "100%", background: "var(--card)", borderLeft: "1px solid var(--border)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5" style={{ height: 56, borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
          <div className="min-w-0">
            <p style={{ fontSize: 13.5, fontWeight: 600, wordBreak: "break-all" }}>{p.attachment.name}</p>
            <p style={{ fontSize: 11, color: "var(--muted-foreground)" }}>Remittance advice · {p.attachment.kb} KB</p>
          </div>
          <button onClick={onClose} title="Close (Esc)" className="flex items-center gap-1" style={{ ...outlineBtn, flexShrink: 0 }}><X size={14} /> Close</button>
        </div>
        <div className="flex-1 overflow-auto p-6" style={{ background: "var(--muted)" }}>
          <div className="rounded-lg p-6 flex flex-col gap-3" style={{ background: "#fff", color: "#111", minHeight: 480, boxShadow: "0 2px 12px rgba(0,0,0,0.08)", fontSize: 12.5 }}>
            <p style={{ fontSize: 15, fontWeight: 700 }}>PAYMENT ADVICE</p>
            <hr />
            <p>From: <b>{p.customer.name}</b> · GSTIN {p.customer.gstin}</p>
            <p>Mode: {p.mode} · Reference {p.reference}</p>
            <p>Amount paid: <b>{fmtInrFull(p.total)}</b></p>
            <p style={{ marginTop: 6, fontWeight: 600 }}>Invoices this advice lists</p>
            {p.lines.length === 0 && <p style={{ color: "#888" }}>None. The customer did not say what the payment is for.</p>}
            {p.lines.map((l) => {
              const listed = !(l.inv.recon === "Needs Review" && l.rec.reason?.includes("does not include"));
              return <p key={l.inv.id} style={{ color: listed ? "#111" : "#b91c1c" }}>{l.inv.invoiceNo} · {fmtInrFull(l.net)}{listed ? "" : " · not listed in this advice"}</p>;
            })}
            <p style={{ color: "#888", marginTop: 12 }}>Mock preview. The real remittance file renders here once documents are wired to storage.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PaymentDetail({ p }: { p: InboxPayment }) {
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const openWb = useWorkbench();
  const { date, time } = fmtReceived(p.receivedAt);
  const [open, setOpen] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [viewing, setViewing] = useState(false);
  useEffect(() => { setOpen(p.lines.length ? [p.lines[0].inv.id] : []); setViewing(false); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = p.lines.filter((l) => canPost(l.inv).ok);
  const stuck = p.lines.filter((l) => l.posting !== "Posted" && !canPost(l.inv).ok);
  const held = stuck.reduce((s, l) => s + l.net, 0);
  const matched = p.lines.filter((l) => l.inv.recon !== "Needs Review").reduce((s, l) => s + l.net, 0);
  const unallocated = Math.max(0, p.total - p.lines.reduce((s, l) => s + l.net, 0));
  const allPosted = p.lines.length > 0 && p.lines.every((l) => l.posting === "Posted");

  const next = (() => {
    if (p.lines.length === 0) return { text: `No open invoice matches this receipt, so it is held On Account. Ask ${p.customer.name} which invoices it covers.`, tone: "bad" as const };
    if (allPosted) return { text: "Everything on this payment is posted to the ERP. Nothing left to do.", tone: "ok" as const };
    if (stuck.length === 0) return { text: `${ready.length} invoice${ready.length === 1 ? " is" : "s are"} ready to post (${fmtInrFull(ready.reduce((s, l) => s + l.net, 0))}). Review ${ready.length === 1 ? "it" : "them"} in the Workbench, then post.`, tone: "ok" as const };
    const first = stuck[0];
    return { text: `${first.inv.invoiceNo}: ${first.rule}${first.rec.suggestion ? ` ${first.rec.suggestion}` : ""}${ready.length ? ` The other ${ready.length} can be posted meanwhile.` : ""}`, tone: "warn" as const };
  })();
  const nextColor = TONE[next.tone];

  const segs = [
    ...p.lines.map((l) => ({ id: l.inv.id, w: l.net, color: STATUS_COLOR[l.inv.recon], title: `${l.inv.invoiceNo} · ${fmtInrFull(l.net)} · ${l.inv.recon}` })),
    ...(unallocated > 0 ? [{ id: "un", w: unallocated, color: "#c4c4cc", title: `Unallocated · ${fmtInrFull(unallocated)}` }] : []),
  ];
  const events: { at: string; text: string }[] = [
    { at: p.receivedAt, text: `Payment notice received with ${p.attachment.name}` },
    { at: p.receivedAt, text: p.note },
    ...p.lines.flatMap((l) => getPosting(l.inv).events.map((e) => ({ at: e.at, text: `${l.inv.invoiceNo}: ${e.text}` }))),
  ];

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-xl p-5" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <Badge name={p.customer.name} size={44} />
            <div className="min-w-0">
              <p style={{ fontSize: 16, fontWeight: 700 }}>{p.customer.name}</p>
              <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 2 }}>Payment received · {p.mode} · {p.account}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <ReconBadge status={p.status} />
            {p.posted && <PostingBadge status="Posted" />}
          </div>
        </div>
        <p style={{ fontSize: 28, fontWeight: 800, marginTop: 14, lineHeight: 1.1 }}>{fmtInrFull(p.total)}</p>
        <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <Field label="Received">{date} · {time}</Field>
          <Field label="Reference">
            <span className="flex items-center gap-1.5">
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}>{p.reference}</span>
              <button onClick={() => { void navigator.clipboard?.writeText(p.reference); setCopied(true); setTimeout(() => setCopied(false), 1200); }} title="Copy reference" aria-label="Copy reference" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)", display: "flex" }}>{copied ? <Check size={13} /> : <Copy size={13} />}</button>
            </span>
          </Field>
          <Field label="SAP document">{p.sapDoc ?? "—"}</Field>
        </div>
        <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
          <button onClick={() => openWb("AR Payment", p.id, p.status)} className="flex items-center gap-1.5" style={solidBtn}><Sparkles size={13} /> Go to Workbench</button>
          <button onClick={() => setViewing(true)} className="flex items-center gap-1.5" style={outlineBtn} title="Open the remittance advice"><Eye size={13} /> View remittance advice</button>
          <span className="flex items-center gap-1.5" style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}><FileText size={12} /> {p.attachment.name} · {p.attachment.kb} KB</span>
        </div>
      </section>

      <div className="rounded-lg px-4 py-3" style={{ background: "#4f6ef714", border: "1px solid #4f6ef744" }}>
        <p className="flex items-center gap-1.5" style={{ fontSize: 11, fontWeight: 600, color: "#4f6ef7", textTransform: "uppercase", letterSpacing: "0.04em" }}><Sparkles size={13} /> Suggested next step</p>
        <p className="flex items-start gap-2" style={{ fontSize: 12.5, marginTop: 5 }}>
          <span style={{ width: 8, height: 8, borderRadius: 999, background: nextColor, flexShrink: 0, marginTop: 5 }} />
          <span>{next.text}</span>
        </p>
      </div>

      <SectionCard title="Allocation" right={<span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>{fmtInrFull(matched)} matched of {fmtInrFull(p.total)}</span>}>
        <div className="flex rounded-full overflow-hidden" style={{ height: 8, background: "var(--muted)", gap: 2 }} role="img" aria-label="How the payment is split across invoices">
          {segs.map((s) => <div key={s.id} title={s.title} style={{ width: `${(s.w / Math.max(p.total, 1)) * 100}%`, background: s.color, minWidth: 3 }} />)}
        </div>
        <div className="flex items-center gap-x-5 gap-y-1 flex-wrap mt-3" style={{ fontSize: 12, color: "var(--muted-foreground)" }}>
          <span className="flex items-center gap-1.5"><span style={{ width: 8, height: 8, borderRadius: 999, background: "#16a34a" }} />Ready · {fmtInrFull(ready.reduce((s, l) => s + l.net, 0))}</span>
          {held > 0 && <span className="flex items-center gap-1.5"><span style={{ width: 8, height: 8, borderRadius: 999, background: "#e54d4d" }} />Held for review · {fmtInrFull(held)}</span>}
          {unallocated > 0 && <span className="flex items-center gap-1.5"><span style={{ width: 8, height: 8, borderRadius: 999, background: "#c4c4cc" }} />Unallocated · {fmtInrFull(unallocated)}</span>}
          {allPosted && <span className="flex items-center gap-1.5"><Check size={12} style={{ color: "#16a34a" }} />All posted</span>}
        </div>
      </SectionCard>

      <SectionCard title="Invoices settled" right={<span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>{p.lines.length} invoice{p.lines.length === 1 ? "" : "s"} · select a row to trace it</span>}>
        {p.lines.length === 0 ? (
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>No invoice is matched yet. Open Items → On Account lists this receipt, and the Workbench can search for a likely invoice.</p>
        ) : (
          <div className="overflow-x-auto" style={{ margin: -16 }}>
            <table className="w-full" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Invoice</th><th style={th}>Due</th>
                  <th style={{ ...th, textAlign: "right" }}>Gross</th><th style={{ ...th, textAlign: "right" }}>Settled</th><th style={{ ...th, textAlign: "right" }}>Balance</th>
                  <th style={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l) => (
                  <InvoiceRows key={l.inv.id} l={l} open={open.includes(l.inv.id)} onToggle={() => setOpen((o) => (o.includes(l.inv.id) ? o.filter((x) => x !== l.inv.id) : [...o, l.inv.id]))} onWorkbench={() => openWb("AR Invoice", l.inv.invoiceNo, l.inv.recon)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Activity">
        <div className="flex flex-col">
          {events.map((e, i) => {
            const t = fmtReceived(e.at.length > 10 ? e.at : `${e.at}T00:00:00`);
            return (
              <div key={i} className="flex gap-3" style={{ fontSize: 12.5, padding: "7px 0", borderBottom: i < events.length - 1 ? "1px solid var(--border)" : "none" }}>
                <span style={{ width: 118, flexShrink: 0, color: "var(--muted-foreground)", fontSize: 11.5 }}>{t.date}{e.at.length > 10 ? ` · ${t.time}` : ""}</span>
                <span>{e.text}</span>
              </div>
            );
          })}
        </div>
      </SectionCard>

      {viewing && <AdviceViewer p={p} onClose={() => setViewing(false)} />}
    </div>
  );
}

// ---------- filters ----------

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const fchip = (on: boolean): React.CSSProperties => ({
  fontSize: 12, fontWeight: on ? 600 : 500, borderRadius: 999, padding: "5px 11px", cursor: "pointer", whiteSpace: "nowrap",
  border: `1px solid ${on ? "var(--foreground)" : "var(--border)"}`, background: on ? "var(--foreground)" : "none", color: on ? "var(--background)" : "var(--foreground)",
});
const dateInput: React.CSSProperties = { fontSize: 12, height: 30, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)", borderRadius: 8, padding: "0 8px", minWidth: 0, width: "100%" };

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-2"><p style={lbl}>{title}</p>{children}</div>;
}

function FilterPanel({ f, set, count, onClose }: { f: Filters; set: (n: Filters) => void; count: number; onClose: () => void }) {
  return (
    <div role="dialog" aria-label="Filter payment notices" className="rounded-xl flex flex-col" style={{ position: "absolute", top: "calc(100% + 8px)", left: 0, right: 0, zIndex: 30, background: "var(--card)", border: "1px solid var(--border)", boxShadow: "0 12px 32px rgba(0,0,0,0.14)", maxHeight: 460 }}>
      <div className="overflow-y-auto flex flex-col gap-4 p-4">
        <Group title="Received">
          <div className="flex flex-wrap gap-1.5">{PRESETS.map((x) => <button key={x.id} onClick={() => set({ ...f, received: x.id })} style={fchip(f.received === x.id)}>{x.label}</button>)}</div>
          {f.received === "custom" && (
            <div className="flex items-center gap-2">
              <input type="date" value={f.from} onChange={(e) => set({ ...f, from: e.target.value })} aria-label="From date" style={dateInput} />
              <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>to</span>
              <input type="date" value={f.to} onChange={(e) => set({ ...f, to: e.target.value })} aria-label="To date" style={dateInput} />
            </div>
          )}
        </Group>
        <Group title="Status">
          <div className="flex flex-wrap gap-1.5">{STATUS_OPTIONS.map((x) => <button key={x.id} onClick={() => set({ ...f, statuses: toggle(f.statuses, x.id) })} style={fchip(f.statuses.includes(x.id))}>{x.label}</button>)}</div>
        </Group>
        <Group title="ERP posting">
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => set({ ...f, posting: toggle(f.posting, "open") })} style={fchip(f.posting.includes("open"))}>Not posted</button>
            <button onClick={() => set({ ...f, posting: toggle(f.posting, "posted") })} style={fchip(f.posting.includes("posted"))}>Posted</button>
          </div>
        </Group>
        <Group title="Payment mode">
          <div className="flex flex-wrap gap-1.5">{MODES.map((x) => <button key={x} onClick={() => set({ ...f, modes: toggle(f.modes, x) })} style={fchip(f.modes.includes(x))}>{x}</button>)}</div>
        </Group>
        <Group title="Amount (₹)">
          <div className="flex items-center gap-2">
            <input inputMode="numeric" placeholder="Min" value={f.min} onChange={(e) => set({ ...f, min: e.target.value.replace(/[^\d]/g, "") })} aria-label="Minimum amount" style={dateInput} />
            <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>to</span>
            <input inputMode="numeric" placeholder="Max" value={f.max} onChange={(e) => set({ ...f, max: e.target.value.replace(/[^\d]/g, "") })} aria-label="Maximum amount" style={dateInput} />
          </div>
        </Group>
      </div>
      <div className="flex items-center justify-between gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
        <button onClick={() => set(NO_FILTERS)} style={{ ...outlineBtn, border: "none", padding: "7px 0", color: "var(--muted-foreground)" }}>Clear all</button>
        <button onClick={onClose} style={solidBtn}>Show {count} payment{count === 1 ? "" : "s"}</button>
      </div>
    </div>
  );
}

function activeChips(f: Filters): { key: string; label: string; clear: (n: Filters) => Filters }[] {
  const out: { key: string; label: string; clear: (n: Filters) => Filters }[] = [];
  if (f.received !== "all") {
    const l = f.received === "custom" ? `${f.from || "…"} → ${f.to || "…"}` : PRESETS.find((p) => p.id === f.received)?.label ?? "";
    out.push({ key: "rec", label: `Received: ${l}`, clear: (n) => ({ ...n, received: "all", from: "", to: "" }) });
  }
  f.statuses.forEach((s) => out.push({ key: `s-${s}`, label: STATUS_OPTIONS.find((x) => x.id === s)?.label ?? s, clear: (n) => ({ ...n, statuses: n.statuses.filter((x) => x !== s) }) }));
  f.posting.forEach((s) => out.push({ key: `p-${s}`, label: s === "posted" ? "Posted" : "Not posted", clear: (n) => ({ ...n, posting: n.posting.filter((x) => x !== s) }) }));
  f.modes.forEach((m) => out.push({ key: `m-${m}`, label: m, clear: (n) => ({ ...n, modes: n.modes.filter((x) => x !== m) }) }));
  if (f.min || f.max) out.push({ key: "amt", label: `₹${f.min || "0"} – ${f.max ? `₹${f.max}` : "any"}`, clear: (n) => ({ ...n, min: "", max: "" }) });
  return out;
}

// ---------- page ----------

export function ARInboxPage() {
  const ver = useSyncExternalStore(subscribeAr, arVersion, arVersion);
  useArHeaderActions();
  const [bucket, setBucket] = useState<InboxBucket | null>(null);
  const [view, setView] = useState<View>("all");
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>("newest");
  const [panel, setPanel] = useState(false);
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const setFilters = (n: Filters) => { setF(n); setSelectedId(null); };

  useEffect(() => {
    if (!panel) return;
    const onDown = (e: MouseEvent) => { if (filterRef.current && !filterRef.current.contains(e.target as Node)) setPanel(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPanel(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [panel]);

  const all = useMemo(() => getInboxPayments(), [ver]);
  const base = useMemo(() => {
    const { start, end } = dateRange(f.received, f.from, f.to);
    const needle = q.trim().toLowerCase();
    const min = f.min ? Number(f.min) : undefined;
    const max = f.max ? Number(f.max) : undefined;
    return all.filter((p) => {
      const d = p.receivedAt.slice(0, 10);
      if (start && d < start) return false;
      if (end && d > end) return false;
      if (f.statuses.length && !f.statuses.includes(p.status)) return false;
      if (f.posting.length && !f.posting.includes(p.posted ? "posted" : "open")) return false;
      if (f.modes.length && !f.modes.includes(p.mode)) return false;
      if (min !== undefined && p.total < min) return false;
      if (max !== undefined && p.total > max) return false;
      if (needle && !p.customer.name.toLowerCase().includes(needle) && !p.reference.toLowerCase().includes(needle) && !p.lines.some((l) => l.inv.invoiceNo.toLowerCase().includes(needle))) return false;
      return true;
    });
  }, [all, f, q]);

  const totals = useMemo(() => {
    const t: Record<InboxBucket, { count: number; value: number }> = { overdue: { count: 0, value: 0 }, today: { count: 0, value: 0 }, notdue: { count: 0, value: 0 } };
    for (const p of base) { t[p.bucket].count++; t[p.bucket].value += p.total; }
    return t;
  }, [base]);
  const inBucket = useMemo(() => (bucket ? base.filter((p) => p.bucket === bucket) : base), [base, bucket]);
  const nAction = inBucket.filter((p) => needsAction(p.status) && !p.posted).length;
  const filtered = useMemo(() => inBucket.filter((p) => (view === "all" ? true : view === "action" ? needsAction(p.status) && !p.posted : !needsAction(p.status))), [inBucket, view]);
  const rows = useMemo(() => {
    const r = [...filtered];
    if (sort === "oldest") r.sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    else if (sort === "amount") r.sort((a, b) => b.total - a.total);
    else if (sort === "action") r.sort((a, b) => Number(needsAction(b.status) && !b.posted) - Number(needsAction(a.status) && !a.posted) || b.receivedAt.localeCompare(a.receivedAt));
    return r;
  }, [filtered, sort]);
  const selected = rows.find((p) => p.id === selectedId) ?? rows[0] ?? null; // first payment opens by default
  const grouped = useMemo(() => {
    const out: { label: string; items: InboxPayment[] }[] = [];
    const byDay = sort === "newest" || sort === "oldest";
    for (const p of rows) {
      const g = byDay ? dayGroup(p.receivedAt) : "";
      const last = out[out.length - 1];
      if (last && last.label === g) last.items.push(p); else out.push({ label: g, items: [p] });
    }
    return out;
  }, [rows, sort]);

  const chips = activeChips(f);
  const nFilters = chips.length;

  return (
    <main className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden px-8 py-6 flex flex-col gap-4">
      <div className="grid gap-4 flex-shrink-0" style={{ gridTemplateColumns: "repeat(3, minmax(190px, 1fr))", minWidth: 760 }}>
        {BUCKETS.map((b) => {
          const on = bucket === b.id;
          const Icon = b.icon;
          return (
            <button key={b.id} onClick={() => { setBucket(on ? null : b.id); setSelectedId(null); }} aria-pressed={on} title={on ? "Clear this filter" : `Show only payments ${b.hint}`} className="rounded-xl px-5 py-4 flex flex-col text-left hover:bg-secondary/40" style={{ background: on ? `${b.color}10` : "var(--card)", border: `1px solid ${on ? b.color : "var(--border)"}`, cursor: "pointer", color: "var(--foreground)" }}>
              <span className="flex items-center gap-1.5" style={{ fontSize: 11, fontWeight: 600, color: b.color, textTransform: "uppercase", letterSpacing: "0.05em" }}><Icon size={15} />{b.title}</span>
              <span title={fmtInrFull(totals[b.id].value)} className="text-3xl font-extrabold" style={{ color: b.color, marginTop: 4 }}>{fmtInr(totals[b.id].value)}</span>
              <span style={{ fontSize: 11, color: "var(--muted-foreground)", marginTop: 2 }}>{totals[b.id].count} payment{totals[b.id].count === 1 ? "" : "s"} · {b.hint}</span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-4 flex-1 min-h-0" style={{ minWidth: 760 }}>
        <div className="flex flex-col min-h-0 rounded-xl flex-shrink-0" style={{ width: 380, maxWidth: "42%", background: "var(--card)", border: "1px solid var(--border)" }}>
          <div className="px-4 pt-4 pb-3 flex flex-col gap-3 flex-shrink-0" style={{ borderBottom: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2" style={{ fontSize: 14, fontWeight: 600 }}><Inbox size={16} style={{ color: "#6b8cff" }} /> Payment notices</span>
              <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>{rows.length} of {all.length}</span>
            </div>

            <div ref={filterRef} className="relative flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 rounded-lg px-3 flex-1 min-w-0" style={{ border: "1px solid var(--border)", background: "var(--input-background)", height: 34 }}>
                  <Search size={14} style={{ color: "var(--muted-foreground)", flexShrink: 0 }} />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sender, reference or invoice" style={{ fontSize: 12.5, background: "none", border: "none", outline: "none", color: "var(--foreground)", width: "100%" }} />
                  {q && <button onClick={() => setQ("")} aria-label="Clear search" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)", display: "flex" }}><X size={13} /></button>}
                </div>
                <button onClick={() => setPanel((o) => !o)} aria-expanded={panel} className="flex items-center gap-1.5 flex-shrink-0" style={{ ...outlineBtn, height: 34, padding: "0 12px", background: panel || nFilters ? "var(--accent)" : "none" }}>
                  <SlidersHorizontal size={14} /> Filters
                  {nFilters > 0 && <span className="flex items-center justify-center rounded-full" style={{ minWidth: 18, height: 18, fontSize: 10.5, fontWeight: 700, background: "var(--foreground)", color: "var(--background)", padding: "0 5px" }}>{nFilters}</span>}
                </button>
              </div>
              {panel && <FilterPanel f={f} set={setFilters} count={filtered.length} onClose={() => setPanel(false)} />}

              {chips.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {chips.map((c) => (
                    <span key={c.key} className="inline-flex items-center gap-1 rounded-full" style={{ fontSize: 11.5, fontWeight: 500, padding: "3px 4px 3px 10px", background: "var(--secondary)", border: "1px solid var(--border)" }}>
                      {c.label}
                      <button onClick={() => setFilters(c.clear(f))} aria-label={`Remove filter ${c.label}`} className="flex items-center justify-center rounded-full hover:bg-secondary" style={{ width: 18, height: 18, background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}><X size={11} /></button>
                    </span>
                  ))}
                  <button onClick={() => setFilters(NO_FILTERS)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 11.5, color: "#6b8cff", padding: "0 4px" }}>Clear all</button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Segmented<View> items={[{ id: "all", label: "All" }, { id: "action", label: `Needs action ${nAction}` }, { id: "done", label: "Reconciled" }]} value={view} onChange={(v) => { setView(v); setSelectedId(null); }} />
              <label className="flex items-center gap-1.5" style={{ fontSize: 11.5, color: "var(--muted-foreground)" }}>
                Sort
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort payments" className="rounded-lg px-1.5" style={{ fontSize: 12, height: 28, border: "1px solid var(--border)", background: "var(--input-background)", color: "var(--foreground)" }}>
                  {SORTS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </label>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto min-h-0 rounded-b-xl">
            {rows.length === 0 && (
              <div className="flex flex-col items-start gap-2" style={{ padding: 16 }}>
                <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>No payment notices match these filters.</p>
                {(nFilters > 0 || q || view !== "all" || bucket) && <button onClick={() => { setFilters(NO_FILTERS); setQ(""); setView("all"); setBucket(null); }} style={outlineBtn}>Reset everything</button>}
              </div>
            )}
            {grouped.map((g, gi) => (
              <div key={`${g.label}-${gi}`}>
                {g.label && <p style={{ ...lbl, padding: "8px 14px", background: "var(--muted)", borderBottom: "1px solid var(--border)", position: "sticky", top: 0, zIndex: 1 }}>{g.label}</p>}
                {g.items.map((p) => <PaymentRow key={p.id} p={p} on={selected?.id === p.id} onClick={() => setSelectedId(p.id)} />)}
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto pr-1">
          {selected ? <PaymentDetail key={selected.id} p={selected} /> : (
            <div className="h-full flex items-center justify-center rounded-xl" style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--muted-foreground)", fontSize: 13 }}>Select a payment notice to see how it reconciles.</div>
          )}
        </div>
      </div>
      <ARFormHost />
    </main>
  );
}
