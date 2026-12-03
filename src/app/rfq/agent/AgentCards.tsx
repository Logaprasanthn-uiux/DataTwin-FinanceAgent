import { useState } from "react";
import { CheckCircle2, ExternalLink } from "lucide-react";
import { getCatalogVendor } from "../catalog";
import { evaluateQuotations } from "../evaluation";
import { formatMoney, quotationTotals } from "../quotes";
import * as store from "../rfqStore";
import { StatusBadge } from "../rfqUi";
import { getSession } from "./session";
import type { AgentCard } from "./types";

interface Props {
  card: AgentCard;
  /** Sends a message through the normal assistant input (used by Confirm/Cancel). */
  onSend: (text: string) => void;
  onNavigate?: (page: string) => void;
}

const box: React.CSSProperties = { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, padding: 10, width: "100%", fontSize: 11.5 };
const mini: React.CSSProperties = { fontSize: 10, color: "var(--muted-foreground)" };
const link: React.CSSProperties = { background: "none", border: "none", cursor: "pointer", color: "#6b8cff", fontSize: 11.5, padding: 0, display: "inline-flex", alignItems: "center", gap: 4 };
const btn = (primary?: boolean): React.CSSProperties => ({
  fontSize: 11.5, fontWeight: 600, padding: "5px 10px", borderRadius: 7, cursor: "pointer",
  background: primary ? "var(--foreground)" : "var(--card)", color: primary ? "var(--background)" : "var(--foreground)",
  border: primary ? "none" : "1px solid var(--border)",
});

function open(id: string, view: "detail" | "wizard", tab?: "Vendor Responses" | "Comparative View", onNavigate?: (p: string) => void) {
  onNavigate?.("RFQ");
  store.requestNav({ rfqId: id, view, tab });
}

function Preview({ rfqId, onSend, onNavigate }: { rfqId: string; onSend: Props["onSend"]; onNavigate?: Props["onNavigate"] }) {
  const rfq = store.useRfq(rfqId);
  if (!rfq) return <div style={box}>This RFQ no longer exists.</div>;
  const issues = store.validateForSend(rfq);
  const locked = store.isLocked(rfq);
  return (
    <div style={box} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <strong style={{ fontSize: 12 }}>{rfq.id}</strong><StatusBadge status={rfq.status} />
      </div>
      <div style={{ fontSize: 12, fontWeight: 600 }}>{rfq.title || "Untitled RFQ"}</div>
      <div className="grid gap-x-3 gap-y-1" style={{ gridTemplateColumns: "auto 1fr" }}>
        {[
          ["Company", rfq.company || "—"],
          ["Closing", store.formatDate(rfq.closingDate)],
          ["Delivery", `${store.formatDate(rfq.expectedDeliveryDate)}${rfq.deliveryLocation ? ` · ${rfq.deliveryLocation}` : ""}`],
          ["Payment", `${rfq.paymentTerms} · ${rfq.currency}`],
        ].map(([k, v]) => (<><span key={k} style={mini}>{k}</span><span>{v}</span></>))}
      </div>
      <div>
        <div style={mini}>ITEMS ({rfq.items.length})</div>
        {rfq.items.length === 0 ? <span style={{ color: "var(--muted-foreground)" }}>None yet</span> : rfq.items.map((i) => {
          const p = store.specProgress(i);
          return <div key={i.id} className="flex justify-between gap-2"><span>{i.name} × {i.quantity} {i.unit}</span><span style={mini}>{p.filled}/{p.total} specs</span></div>;
        })}
      </div>
      <div>
        <div style={mini}>VENDORS ({rfq.vendorIds.length})</div>
        <span>{rfq.vendorIds.length ? rfq.vendorIds.map((v) => getCatalogVendor(v)?.name ?? v).join(", ") : "None yet"}</span>
      </div>
      {!locked && issues.length > 0 && <div style={{ color: "#d97706" }}>Missing: {issues.join(" ")}</div>}
      {locked && <div style={mini}>Locked · {rfq.quotations.length}/{rfq.vendorIds.length} quotations received</div>}
      <div className="flex gap-2 flex-wrap">
        <button style={btn()} onClick={() => open(rfq.id, locked ? "detail" : "wizard", undefined, onNavigate)}>{locked ? "Open RFQ" : "Open in editor"}</button>
        {!locked && issues.length === 0 && <button style={btn(true)} onClick={() => onSend(`Send ${rfq.id} to vendors`)}>Send to vendors…</button>}
      </div>
    </div>
  );
}

function List({ ids, onNavigate }: { ids: string[]; onNavigate?: Props["onNavigate"] }) {
  const all = store.useRfqs();
  const rows = ids.map((id) => all.find((r) => r.id === id)).filter(Boolean) as ReturnType<typeof store.getRfqs>;
  return (
    <div style={box} className="flex flex-col gap-1.5">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center justify-between gap-2">
          <button style={link} onClick={() => open(r.id, r.status === "Draft" ? "wizard" : "detail", undefined, onNavigate)}>{r.id}</button>
          <span className="truncate" style={{ flex: 1, minWidth: 0 }}>{r.title || "Untitled"}</span>
          <StatusBadge status={r.status} />
        </div>
      ))}
    </div>
  );
}

function Comparison({ rfqId, onSend, onNavigate }: { rfqId: string; onSend: Props["onSend"]; onNavigate?: Props["onNavigate"] }) {
  const rfq = store.useRfq(rfqId);
  if (!rfq) return null;
  const ev = evaluateQuotations(rfq);
  const rows = ev.shortlist.map((id) => rfq.quotations.find((q) => q.id === id)!);
  return (
    <div style={box} className="flex flex-col gap-2">
      <div style={{ ...mini, fontWeight: 700 }}>SHORTLIST · MOCK RULE-BASED EVALUATION (NOT GEMINI)</div>
      {rows.map((q) => {
        const e = ev.byQuotation[q.id];
        const t = quotationTotals(rfq, q);
        return (
          <div key={q.id} className="flex flex-col gap-0.5" style={{ borderTop: "1px solid var(--border)", paddingTop: 6 }}>
            <div className="flex items-center justify-between gap-2">
              <strong>#{e.rank} {getCatalogVendor(q.vendorId)?.name}</strong>
              <span>{Math.round(e.total)}/100{q.approval && <CheckCircle2 size={11} style={{ display: "inline", marginLeft: 4, color: "#16a34a" }} />}</span>
            </div>
            <span>{formatMoney(t.total, rfq.currency)} incl. GST · {q.deliveryDays} days · {q.warranty} · {q.paymentTerms}</span>
            <span style={mini}>{e.reasons.slice(0, 2).join(" ")}</span>
            {!q.approval && rfq.status !== "Completed" && <div><button style={link} onClick={() => onSend(`Approve ${getCatalogVendor(q.vendorId)?.name} on ${rfq.id}`)}>Approve this vendor…</button></div>}
          </div>
        );
      })}
      <div className="flex gap-2">
        <button style={btn()} onClick={() => open(rfq.id, "detail", "Comparative View", onNavigate)}>Open comparison <ExternalLink size={10} style={{ display: "inline" }} /></button>
        <button style={btn()} onClick={() => open(rfq.id, "detail", "Vendor Responses", onNavigate)}>All {rfq.quotations.length} responses</button>
      </div>
    </div>
  );
}

function Shortlist({ rfqId, quotationId }: { rfqId: string; quotationId?: string }) {
  const rfq = store.useRfq(rfqId);
  if (!rfq) return null;
  const ev = evaluateQuotations(rfq);
  const ids = quotationId ? [quotationId] : ev.shortlist;
  return (
    <div style={box} className="flex flex-col gap-2">
      <div style={{ ...mini, fontWeight: 700 }}>MOCK RULE-BASED EVALUATION · WEIGHTS: SPECS 35% · COST 30% · DELIVERY 15% · TERMS 10% · WARRANTY 10%</div>
      {ids.map((id) => {
        const q = rfq.quotations.find((x) => x.id === id)!;
        const e = ev.byQuotation[id];
        return (
          <div key={id} style={{ borderTop: "1px solid var(--border)", paddingTop: 6 }}>
            <strong>{getCatalogVendor(q.vendorId)?.name}</strong> — {e.headline}
            {e.reasons.map((r) => <div key={r}>• {r}</div>)}
            {e.concerns.map((r) => <div key={r} style={{ color: "#d97706" }}>⚠ {r}</div>)}
          </div>
        );
      })}
    </div>
  );
}

function Confirm({ card, onSend }: { card: Extract<AgentCard, { kind: "confirm" }>; onSend: Props["onSend"] }) {
  const [answered, setAnswered] = useState(false);
  const pendingNow = getSession().pending === card.pending;
  return (
    <div style={{ ...box, borderColor: "var(--foreground)" }} className="flex flex-col gap-2">
      <strong style={{ fontSize: 12 }}>{card.pending.title}</strong>
      {card.pending.lines.map((l) => <div key={l}>• {l}</div>)}
      {pendingNow && !answered ? (
        <div className="flex gap-2">
          <button style={btn(true)} onClick={() => { setAnswered(true); onSend("Yes, confirm"); }}>Confirm</button>
          <button style={btn()} onClick={() => { setAnswered(true); onSend("Cancel"); }}>Cancel</button>
        </div>
      ) : <span style={mini}>Answered</span>}
    </div>
  );
}

function Log() {
  const log = [...getSession().actionLog].reverse().slice(0, 12);
  return (
    <div style={box} className="flex flex-col gap-1">
      {log.map((l, i) => (
        <div key={i} className="flex gap-2"><span>{l.ok ? "✓" : "✗"}</span><span style={{ flex: 1 }}>{l.summary}</span><span style={mini}>{l.rfqId}</span></div>
      ))}
    </div>
  );
}

export function AgentCardView({ card, onSend, onNavigate }: Props) {
  switch (card.kind) {
    case "rfq_preview": return <Preview rfqId={card.rfqId} onSend={onSend} onNavigate={onNavigate} />;
    case "rfq_list": return <List ids={card.rfqIds} onNavigate={onNavigate} />;
    case "comparison": return <Comparison rfqId={card.rfqId} onSend={onSend} onNavigate={onNavigate} />;
    case "shortlist": return <Shortlist rfqId={card.rfqId} quotationId={card.quotationId} />;
    case "confirm": return <Confirm card={card} onSend={onSend} />;
    case "action_log": return <Log />;
  }
}
