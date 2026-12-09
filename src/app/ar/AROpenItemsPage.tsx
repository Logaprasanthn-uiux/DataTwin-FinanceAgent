import { useMemo, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { arVersion, fmtDate, fmtInrFull, getPosting, subscribeAr, toOpenInvoice } from "./arStore";
import { InvoiceDetail } from "./ARDrilldown";
import { ARFormHost, useArHeaderActions } from "./ARForms";
import { PostingBadge, ReconBadge, Segmented } from "./arUi";
import {
  OPEN_TABS, RANGES, customerName, get26asRows, getBankRows, getOnAccountRows, getOpenInvoices, getTdsRows, inRange, isDone, markDone,
  type InvoiceMode, type OpenTab, type RangeId,
} from "./openItems";

const th: React.CSSProperties = {
  fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", textAlign: "left", padding: "10px 14px",
  textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap", position: "sticky", top: 0, background: "var(--card)",
};
const td: React.CSSProperties = { fontSize: 13, padding: "11px 14px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const num: React.CSSProperties = { textAlign: "right" };
const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: 12 };

function ActionBtn({ id, label, doneLabel }: { id: string; label: string; doneLabel: string }) {
  if (isDone(id)) {
    return <span className="inline-flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a", fontWeight: 600 }}><Check size={13} /> {doneLabel}</span>;
  }
  return (
    <button onClick={() => markDone(id)} className="rounded-lg px-3 py-1" style={{ fontSize: 12, fontWeight: 500, border: "none", background: "var(--foreground)", color: "var(--background)", cursor: "pointer" }}>
      {label}
    </button>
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
  useSyncExternalStore(subscribeAr, arVersion, arVersion);
  useArHeaderActions();
  const [tab, setTab] = useState<OpenTab>("Bank");
  const [range, setRange] = useState<RangeId>("all");
  const [mode, setMode] = useState<InvoiceMode>("partial");
  const [invoiceId, setInvoiceId] = useState<string | null>(null);

  const bank = useMemo(() => getBankRows().filter((r) => inRange(r.date, range)), [range]);
  const onAcc = useMemo(() => getOnAccountRows().filter((r) => inRange(r.date, range)), [range]);
  const a26 = useMemo(() => get26asRows().filter((r) => inRange(r.date, range)), [range]);
  const tds = useMemo(() => getTdsRows().filter((r) => inRange(r.date, range)), [range]);
  const invoices = useMemo(() => getOpenInvoices(mode).filter((i) => inRange(i.invoiceDate, range)), [mode, range]);
  const selected = invoices.find((i) => i.id === invoiceId) ?? null;

  const counts: Record<OpenTab, number> = {
    Bank: bank.length, "On Account": onAcc.length, Invoice: getOpenInvoices("partial").filter((i) => inRange(i.invoiceDate, range)).length + getOpenInvoices("none").filter((i) => inRange(i.invoiceDate, range)).length,
    "26AS": a26.length, TDS: tds.length,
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

      {tab === "Bank" && (
        <DataTable
          rows={bank}
          cols={[
            { label: "Context ID", mono: true, cell: (r) => r.contextId },
            { label: "SAP Doc No.", mono: true, cell: (r) => r.sapDoc },
            { label: "Document Reference", mono: true, cell: (r) => r.ref },
            { label: "Transaction Date", cell: (r) => fmtDate(r.date) },
            { label: "Description", cell: (r) => r.description },
            { label: "Credit", right: true, cell: (r) => <b>{fmtInrFull(r.credit)}</b> },
            { label: "Action", cell: (r) => <ActionBtn id={r.id} label="Post to ERP" doneLabel="Posted" /> },
          ]}
        />
      )}

      {tab === "On Account" && (
        <DataTable
          rows={onAcc}
          cols={[
            { label: "SAP Doc No.", mono: true, cell: (r) => r.sapDoc },
            { label: "Document Date", cell: (r) => fmtDate(r.date) },
            { label: "Customer", cell: (r) => r.customer },
            { label: "Gross Amount", right: true, cell: (r) => fmtInrFull(r.gross) },
            { label: "TDS Amount", right: true, cell: (r) => fmtInrFull(r.tds) },
            { label: "Advance Adjusted", right: true, cell: (r) => fmtInrFull(r.advance) },
            { label: "Net/Bank Amount", right: true, cell: (r) => <b>{fmtInrFull(r.net)}</b> },
            { label: "Action", cell: (r) => <ActionBtn id={r.id} label="Post to ERP" doneLabel="Posted" /> },
          ]}
        />
      )}

      {tab === "Invoice" && (
        <>
          <div>
            <Segmented items={[{ id: "partial" as InvoiceMode, label: "Partially Received" }, { id: "none" as InvoiceMode, label: "Yet to be Received" }]} value={mode} onChange={(m) => { setMode(m); setInvoiceId(null); }} />
          </div>
          <div className="flex gap-4 items-start">
            <div className="min-w-0" style={{ flex: selected ? "1 1 0" : "1 1 100%" }}>
              <DataTable
                rows={invoices}
                selectedId={invoiceId ?? undefined}
                onRow={(r) => setInvoiceId(r.id)}
                cols={[
                  { label: "Invoice No.", cell: (r) => <span style={{ color: "#6b8cff", fontWeight: 500 }}>{r.invoiceNo}</span> },
                  { label: "Invoice Date", cell: (r) => fmtDate(r.invoiceDate) },
                  { label: "Customer", cell: (r) => customerName(r) },
                  { label: "Gross Amount", right: true, cell: (r) => fmtInrFull(r.amount) },
                  { label: "TDS Amount", right: true, cell: (r) => fmtInrFull(Math.round(r.amount * 0.02)) },
                  { label: "Advance Adjusted", right: true, cell: () => fmtInrFull(0) },
                  { label: "Net Invoice Amount", right: true, cell: (r) => <b>{fmtInrFull(r.amount - Math.round(r.amount * 0.02))}</b> },
                  { label: "Reconciliation", cell: (r) => <ReconBadge status={r.recon} /> },
                  { label: "ERP", cell: (r) => <PostingBadge status={getPosting(r).status} /> },
                ]}
              />
            </div>
            {selected && (
              <div className="rounded-xl overflow-auto min-w-0 p-4" style={{ flex: "0 0 440px", background: "var(--background)", border: "1px solid var(--border)", maxHeight: 560 }}>
                <InvoiceDetail item={toOpenInvoice(selected)} />
              </div>
            )}
          </div>
        </>
      )}

      {tab === "26AS" && (
        <DataTable
          rows={a26}
          cols={[
            { label: "Context ID", mono: true, cell: (r) => r.contextId },
            { label: "Transaction Date", cell: (r) => fmtDate(r.date) },
            { label: "Document Reference", mono: true, cell: (r) => r.ref },
            { label: "Deductor Name", cell: (r) => r.deductor },
            { label: "Deductor TAN", mono: true, cell: (r) => r.tan },
            { label: "Section", cell: (r) => r.section },
            { label: "Booking Status", cell: (r) => <span style={{ fontWeight: 600, color: r.booked ? "#16a34a" : "#f59e0b" }}>{r.booked ? "Booked" : "Not booked"}</span> },
            { label: "Booking Date", cell: (r) => (r.bookingDate ? fmtDate(r.bookingDate) : "—") },
          ]}
        />
      )}

      {tab === "TDS" && (
        <DataTable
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
            { label: "Action", cell: (r) => <ActionBtn id={r.id} label="Book TDS" doneLabel="Booked" /> },
          ]}
        />
      )}
      <ARFormHost />
    </main>
  );
}
