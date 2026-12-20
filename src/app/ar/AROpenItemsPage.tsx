import { useMemo, useState, useSyncExternalStore } from "react";
import { Check, Sparkles } from "lucide-react";
import { useActivity } from "../contexts";
import { arVersion, fmtDate, fmtInrFull, getInvoicePayments, outstandingNow, subscribeAr, toOpenInvoice } from "./arStore";
import { tdsFor } from "./inbox";
import type { ArInvoice } from "./types";
import { InvoiceDetail } from "./ARDrilldown";
import { ARFormHost, useArHeaderActions } from "./ARForms";
import { AR_COLORS, ReconBadge, Segmented } from "./arUi";
import {
  OPEN_TABS, RANGES, bankDone, certByA26, customerName, get26asRows, getBankRows, getOnAccountRows, getOpenInvoices, getTdsRows, inRange, onAccUnadjusted, tdsMatch, tdsShortfall,
  type A26Row, type BankRow, type InvoiceMode, type OnAccountRow, type OpenTab, type RangeId, type TdsRow,
} from "./openItems";

const th: React.CSSProperties = {
  fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", textAlign: "left", padding: "10px 14px",
  textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap", position: "sticky", top: 0, background: "var(--card)",
};
const td: React.CSSProperties = { fontSize: 13, padding: "11px 14px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const num: React.CSSProperties = { textAlign: "right" };
const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: 12 };

// Opens the AI panel (the Workbench) with this receipt as its context. Posting happens there, not in the table.
function WorkbenchBtn({ type, id, status }: { type: "AR Receipt" | "AR Tax" | "AR Invoice"; id: string; status: string }) {
  const { openActivity, setActivePanel } = useActivity();
  return (
    <button
      onClick={() => { openActivity({ type, id, status, createdBy: "Alex Johnson", createdDate: new Date().toISOString().slice(0, 10) }); setActivePanel("ai"); }}
      title={type === "AR Tax" ? "Review this tax record and book it in the Workbench" : type === "AR Invoice" ? "Find and link the purchase order in the Workbench" : "Review this receipt and clear it against invoices in the Workbench"}
      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1"
      style={{ fontSize: 12, fontWeight: 500, border: "1px solid var(--border)", background: "none", color: "var(--foreground)", cursor: "pointer" }}
    >
      <Sparkles size={12} /> Workbench
    </button>
  );
}

function Flag({ on, partial, label, pending }: { on: boolean; partial?: boolean; label: string; pending: string }) {
  const c = on ? "#16a34a" : partial ? "#f59e0b" : "#888896";
  return (
    <span className="inline-flex items-center gap-1.5" style={{ fontSize: 12, fontWeight: 600, color: c }}>
      {on ? <Check size={13} /> : <span style={{ width: 7, height: 7, borderRadius: 999, background: c, margin: "0 3px" }} />}
      {on || partial ? label : pending}
    </span>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <span className="inline-flex flex-col gap-1" style={{ minWidth: 120 }}>
      <span style={{ fontSize: 12, fontWeight: 600 }}>{fmtInrFull(done)} <span style={{ color: "var(--muted-foreground)", fontWeight: 400 }}>· {pct}%</span></span>
      <span className="rounded-full overflow-hidden" style={{ height: 4, background: "var(--muted)" }}><span style={{ display: "block", width: `${pct}%`, height: "100%", background: pct >= 100 ? "#16a34a" : "#f59e0b" }} /></span>
    </span>
  );
}

type Col<R> = { label: string; right?: boolean; mono?: boolean; cell: (r: R) => React.ReactNode };

function DataTable<R extends { id: string }>({ cols, rows, onRow, selectedId }: { cols: Col<R>[]; rows: R[]; onRow?: (r: R) => void; selectedId?: string }) {
  return (
    <div className="rounded-xl overflow-auto min-w-0" style={{ background: "var(--card)", border: "1px solid var(--border)", maxHeight: 560 }}>
      <table className="w-full" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr>{cols.map((c) => <th key={c.label} style={{ ...th, ...(c.right ? num : {}) }}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={cols.length} style={{ ...td, color: "var(--muted-foreground)" }}>No items in this period.</td></tr>}
          {rows.map((r) => (
            <tr key={r.id} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? "cursor-pointer hover:bg-secondary/60" : undefined} style={{ background: selectedId === r.id ? "var(--accent)" : undefined }}>
              {cols.map((c) => <td key={c.label} style={{ ...td, ...(c.right ? num : {}), ...(c.mono ? mono : {}) }}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AROpenItemsPage() {
  useArHeaderActions();
  const [tab, setTab] = useState<OpenTab>("Bank");
  const [range, setRange] = useState<RangeId>("all");
  const [mode, setMode] = useState<InvoiceMode>("partial");
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false); // fully cash-applied / adjusted items leave Open Items unless asked for

  const ver = useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const bankAll = useMemo(() => getBankRows().filter((r) => inRange(r.date, range)), [range, ver]);
  const onAccAll = useMemo(() => getOnAccountRows().filter((r) => inRange(r.date, range)), [range, ver]);
  const bank = showDone ? bankAll : bankAll.filter((r) => !bankDone(r));
  const onAcc = showDone ? onAccAll : onAccAll.filter((r) => onAccUnadjusted(r) > 0);
  const a26All = useMemo(() => get26asRows().filter((r) => inRange(r.date, range)), [range, ver]);
  const tdsAll = useMemo(() => getTdsRows().filter((r) => inRange(r.date, range)), [range, ver]);
  const a26 = showDone ? a26All : a26All.filter((r) => !r.booked);
  const tds = showDone ? tdsAll : tdsAll.filter((r) => !r.booked);
  const invoices = useMemo(() => getOpenInvoices(mode).filter((i) => inRange(i.invoiceDate, range)), [mode, range, ver]);
  const selected = invoices.find((i) => i.id === invoiceId) ?? null;
  const partialN = useMemo(() => getOpenInvoices("partial").filter((i) => inRange(i.invoiceDate, range)).length, [range, ver]);
  const noneN = useMemo(() => getOpenInvoices("none").filter((i) => inRange(i.invoiceDate, range)).length, [range, ver]);

  const counts: Record<OpenTab, number> = {
    Bank: bankAll.filter((r) => !bankDone(r)).length, "On Account": onAccAll.filter((r) => onAccUnadjusted(r) > 0).length, Invoice: partialN + noneN,
    "26AS": a26All.filter((r) => !r.booked).length, TDS: tdsAll.filter((r) => !r.booked).length,
  };

  return (
    <main className="flex-1 overflow-y-auto px-8 py-6 flex flex-col gap-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Segmented
          items={OPEN_TABS.map((t) => ({ id: t, label: `${t} · ${counts[t]}` }))}
          value={tab}
          onChange={(t) => { setTab(t); setInvoiceId(null); }}
        />
        <Segmented items={RANGES} value={range} onChange={(r) => { setRange(r); setInvoiceId(null); }} />
      </div>

      {(tab === "Bank" || tab === "On Account" || tab === "26AS" || tab === "TDS") && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <Segmented<"open" | "all"> items={[{ id: "open", label: tab === "Bank" ? "Open receipts" : tab === "On Account" ? "Unadjusted" : "Not booked" }, { id: "all", label: tab === "Bank" || tab === "On Account" ? "All receipts" : "All entries" }]} value={showDone ? "all" : "open"} onChange={(v) => setShowDone(v === "all")} />
          <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>
            {tab === "Bank"
              ? "Accounted = booked in SAP. Cash applied = cleared against invoices. A receipt leaves Open Items once both are done."
              : tab === "On Account"
                ? "Received − TDS − Adjusted = Unadjusted. A receipt leaves Open Items once it is fully adjusted."
                : tab === "26AS"
                  ? "26AS is the tax department's record of TDS credited to you. Book each credit as TDS receivable; certificates are matched to it."
                  : "A certificate is checked against 26AS. Book the TDS receivable once it is credited; any shortfall is for the deductor to fix."}
          </p>
        </div>
      )}

      {tab === "Bank" && (
        <DataTable<BankRow>
          rows={bank}
          cols={[
            { label: "Context ID", mono: true, cell: (r) => r.contextId },
            { label: "SAP Doc No.", mono: true, cell: (r) => r.sapDoc },
            { label: "Document Reference", mono: true, cell: (r) => r.ref },
            { label: "Transaction Date", cell: (r) => fmtDate(r.date) },
            { label: "Description", cell: (r) => r.description },
            { label: "Credit", right: true, cell: (r) => <b>{fmtInrFull(r.credit)}</b> },
            { label: "Processed", cell: (r) => <Progress done={r.applied} total={r.credit} /> },
            { label: "Accounted", cell: (r) => <Flag on={r.accounted} label="Accounted" pending="Not accounted" /> },
            { label: "Cash applied", cell: (r) => <Flag on={r.applied >= r.credit} partial={r.applied > 0} label={r.applied >= r.credit ? "Applied" : "Partly applied"} pending="Not applied" /> },
            { label: "Action", cell: (r) => bankDone(r) ? <span className="inline-flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a", fontWeight: 600 }}><Check size={13} /> Done</span> : <WorkbenchBtn type="AR Receipt" id={r.contextId} status={r.accounted ? "Accounted" : "Not accounted"} /> },
          ]}
        />
      )}

      {tab === "On Account" && (
        <DataTable<OnAccountRow>
          rows={onAcc}
          cols={[
            { label: "SAP Doc No.", mono: true, cell: (r) => r.sapDoc },
            { label: "Document Date", cell: (r) => fmtDate(r.date) },
            { label: "Customer", cell: (r) => r.customer },
            { label: "Source", cell: (r) => r.source },
            { label: "Received", right: true, cell: (r) => fmtInrFull(r.gross) },
            { label: "TDS", right: true, cell: (r) => fmtInrFull(r.tds) },
            { label: "Adjusted", right: true, cell: (r) => fmtInrFull(r.adjusted) },
            { label: "Unadjusted", right: true, cell: (r) => <b style={{ color: onAccUnadjusted(r) > 0 ? "#f59e0b" : "#16a34a" }}>{fmtInrFull(onAccUnadjusted(r))}</b> },
            { label: "Action", cell: (r) => onAccUnadjusted(r) === 0 ? <span className="inline-flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a", fontWeight: 600 }}><Check size={13} /> Adjusted</span> : <WorkbenchBtn type="AR Receipt" id={r.sapDoc} status="On Account" /> },
          ]}
        />
      )}

      {tab === "Invoice" && (
        <>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Segmented items={[{ id: "partial" as InvoiceMode, label: `Partially received · ${partialN}` }, { id: "none" as InvoiceMode, label: `Yet to be received · ${noneN}` }]} value={mode} onChange={(m) => { setMode(m); setInvoiceId(null); }} />
            <p style={{ fontSize: 12, color: "var(--muted-foreground)" }}>These invoices have no purchase order linked. An invoice leaves this list once a PO is linked in the Workbench.</p>
          </div>
          <div className="flex gap-4 items-start">
            <div className="min-w-0" style={{ flex: selected ? "1 1 0" : "1 1 100%", minWidth: selected ? 280 : undefined }}>
              <DataTable<ArInvoice>
                rows={invoices}
                selectedId={invoiceId ?? undefined}
                onRow={(r) => setInvoiceId(r.id)}
                cols={[
                  { label: "Invoice No.", cell: (r) => <span style={{ color: "#6b8cff", fontWeight: 500 }}>{r.invoiceNo}</span> },
                  ...(selected ? [] : [{ label: "Invoice Date", cell: (r: ArInvoice) => fmtDate(r.invoiceDate) }]),
                  { label: "Customer", cell: (r) => customerName(r) },
                  ...(selected ? [] : [
                    { label: "Gross Amount", right: true, cell: (r: ArInvoice) => fmtInrFull(r.amount) },
                    { label: "TDS", right: true, cell: (r: ArInvoice) => { const t = tdsFor(r, r.amount - outstandingNow(r)); return t ? fmtInrFull(t) : "—"; } },
                    { label: "Received", cell: (r: ArInvoice) => <Progress done={r.amount - outstandingNow(r)} total={r.amount} /> },
                    { label: "Due", cell: (r: ArInvoice) => { const d = toOpenInvoice(r).daysPastDue; return <span style={{ color: d > 0 ? AR_COLORS.overdue : "var(--muted-foreground)" }}>{d === 0 ? "Due today" : d > 0 ? `${d} days overdue` : `Due in ${-d} days`}</span>; } },
                  ]),
                  { label: "Balance", right: true, cell: (r) => <b>{fmtInrFull(Math.max(0, outstandingNow(r) - tdsFor(r, r.amount - outstandingNow(r))))}</b> },
                  ...(selected ? [] : [
                    { label: "Reconciliation", cell: (r: ArInvoice) => <ReconBadge status={r.recon} /> },
                    { label: "Action", cell: (r: ArInvoice) => <span onClick={(e) => e.stopPropagation()}><WorkbenchBtn type="AR Invoice" id={r.invoiceNo} status={r.recon} /></span> },
                  ]),
                ]}
              />
            </div>
            {selected && (
              <div className="rounded-xl overflow-auto min-w-0 p-4" style={{ flex: "0 1 440px", minWidth: 330, background: "var(--background)", border: "1px solid var(--border)", maxHeight: 560 }}>
                <InvoiceDetail item={toOpenInvoice(selected)} />
              </div>
            )}
          </div>
        </>
      )}

      {tab === "26AS" && (
        <DataTable<A26Row>
          rows={a26}
          cols={[
            { label: "Context ID", mono: true, cell: (r) => r.contextId },
            { label: "Transaction Date", cell: (r) => fmtDate(r.date) },
            { label: "Document Reference", mono: true, cell: (r) => r.ref },
            { label: "Deductor Name", cell: (r) => r.deductor },
            { label: "Deductor TAN", mono: true, cell: (r) => r.tan },
            { label: "Section", cell: (r) => r.section },
            { label: "Tax credited", right: true, cell: (r) => <b>{fmtInrFull(r.amount)}</b> },
            { label: "Certificate", mono: true, cell: (r) => { const c = certByA26(r); return c ? c.certNo : <span style={{ color: "#f59e0b", fontFamily: "var(--font-sans)" }}>None yet</span>; } },
            { label: "Booking Status", cell: (r) => <Flag on={r.booked} label="Booked" pending="Not booked" /> },
            { label: "Booking Date", cell: (r) => (r.bookingDate ? fmtDate(r.bookingDate) : "—") },
            { label: "Action", cell: (r) => r.booked ? <span className="inline-flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a", fontWeight: 600 }}><Check size={13} /> Done</span> : <WorkbenchBtn type="AR Tax" id={r.contextId} status="26AS" /> },
          ]}
        />
      )}

      {tab === "TDS" && (
        <DataTable<TdsRow>
          rows={tds}
          cols={[
            { label: "Context ID", mono: true, cell: (r) => r.contextId },
            { label: "Certificate No.", mono: true, cell: (r) => r.certNo },
            { label: "Deductor Name", cell: (r) => r.deductor },
            { label: "TAN", mono: true, cell: (r) => r.tan },
            { label: "Section", cell: (r) => r.section },
            { label: "Transaction Date", cell: (r) => fmtDate(r.date) },
            { label: "Amount Paid/Credited", right: true, cell: (r) => fmtInrFull(r.paid) },
            { label: "Tax Deducted", right: true, cell: (r) => fmtInrFull(r.deducted) },
            { label: "TDS Deposited", right: true, cell: (r) => <span style={{ color: r.deposited < r.deducted ? "#e54d4d" : undefined }}>{fmtInrFull(r.deposited)}</span> },
            { label: "Shortfall", right: true, cell: (r) => (tdsShortfall(r) > 0 ? <b style={{ color: "#e54d4d" }}>{fmtInrFull(tdsShortfall(r))}</b> : "—") },
            { label: "26AS", cell: (r) => { const m = tdsMatch(r); const c = m === "Matched" ? "#16a34a" : m === "Shortfall" ? "#e54d4d" : "#f59e0b"; return <span style={{ fontSize: 12, fontWeight: 600, color: c }}>{m === "Matched" ? "Matched" : m === "Shortfall" ? "Amount differs" : "Not in 26AS"}</span>; } },
            { label: "Status", cell: (r) => <Flag on={r.booked} label="Booked" pending="Not booked" /> },
            { label: "Action", cell: (r) => r.booked ? <span className="inline-flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a", fontWeight: 600 }}><Check size={13} /> Done</span> : <WorkbenchBtn type="AR Tax" id={r.contextId} status={tdsMatch(r)} /> },
          ]}
        />
      )}
      <ARFormHost />
    </main>
  );
}
