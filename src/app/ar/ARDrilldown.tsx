import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronRight, Mail, X } from "lucide-react";
import { useActivity } from "../contexts";
import { arVersion, getPosting, subscribeAr, getScope, fmtDate, fmtInrFull, getInvoicePayments, getScopeInvoices, rollupByCustomer, type OpenInvoice } from "./arStore";
import { ARReconciliation } from "./ARReconciliation";
import { useArPosting } from "./ARPosting";
import { AR_COLORS, PostingBadge, ReconBadge, SectionCard } from "./arUi";

const th: React.CSSProperties = {
  fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", textAlign: "left", padding: "10px 14px",
  textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap",
};
const td: React.CSSProperties = { fontSize: 13, padding: "11px 14px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const right: React.CSSProperties = { textAlign: "right" };

function Crumb({ items }: { items: { label: string; onClick?: () => void }[] }) {
  return (
    <div className="flex items-center gap-1.5" style={{ fontSize: 13 }}>
      {items.map((c, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 && <ChevronRight size={13} style={{ color: "var(--muted-foreground)" }} />}
          {c.onClick ? (
            <button onClick={c.onClick} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "#6b8cff", fontWeight: 500 }}>{c.label}</button>
          ) : (
            <span style={{ fontWeight: 600, color: "var(--foreground)" }}>{c.label}</span>
          )}
        </span>
      ))}
    </div>
  );
}

function dueText(d: number) {
  if (d === 0) return "Due today";
  return d > 0 ? `${d} day${d === 1 ? "" : "s"} overdue` : `Due in ${-d} day${d === -1 ? "" : "s"}`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p style={{ fontSize: 11, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600 }}>{label}</p>
      <div style={{ fontSize: 13, marginTop: 3, color: "var(--foreground)" }}>{children}</div>
    </div>
  );
}

export function InvoiceDetail({ item }: { item: OpenInvoice }) {
  const { invoice: inv, customer, outstanding } = item;
  const pays = getInvoicePayments(inv.id);
  const paid = inv.amount - outstanding;
  const posting = useArPosting(inv);
  const { openActivity } = useActivity();
  return (
    <div className="flex flex-col gap-3">
      <SectionCard
        title="Invoice"
        right={
          <div className="flex items-center gap-2">
            <button
              onClick={() => openActivity({ type: "AR Invoice", id: inv.invoiceNo, status: inv.recon, createdBy: "Alex Johnson", createdDate: inv.invoiceDate })}
              title="Email and activity for this invoice"
              className="flex items-center justify-center rounded-lg"
              style={{ width: 32, height: 32, border: "1px solid var(--border)", background: "none", color: "var(--muted-foreground)", cursor: "pointer" }}
            >
              <Mail size={14} />
            </button>
            {posting.action}
          </div>
        }
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p style={{ fontSize: 16, fontWeight: 700 }}>{inv.invoiceNo}</p>
            <p style={{ fontSize: 12, color: "var(--muted-foreground)", marginTop: 2 }}>{customer.name} · {customer.gstin}</p>
          </div>
          <div className="flex gap-2 flex-wrap justify-end">
            <ReconBadge status={inv.recon} />
            <PostingBadge status={getPosting(inv).status} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 mt-4">
          <Field label="Invoice date">{fmtDate(inv.invoiceDate)}</Field>
          <Field label="Due date">{fmtDate(inv.dueDate)}</Field>
          <Field label="Invoice amount">{fmtInrFull(inv.amount)}</Field>
          <Field label="Collected">{fmtInrFull(paid)}</Field>
          <Field label="Outstanding"><b>{fmtInrFull(outstanding)}</b></Field>
          <Field label="Status">{dueText(item.daysPastDue)}</Field>
        </div>
      </SectionCard>

      <SectionCard title="Payments received">
        {pays.length === 0 ? (
          <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>No payment received yet.</p>
        ) : (
          pays.map((p) => (
            <div key={p.id} className="flex justify-between" style={{ fontSize: 13, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
              <span>{fmtDate(p.date)}</span>
              <span style={{ fontWeight: 600 }}>{fmtInrFull(p.amount)}</span>
            </div>
          ))
        )}
      </SectionCard>

      <ARReconciliation inv={inv} />
      {posting.section}
      {posting.dialogs}
    </div>
  );
}

export function ARDrilldown({ scopeId, onClose }: { scopeId: string; onClose: () => void }) {
  const ver = useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const scope = getScope(scopeId) ?? { label: "", group: "Overdue" as const }; // Overview closes the panel if the bucket no longer exists
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const items = useMemo(() => getScopeInvoices(scopeId), [scopeId, ver]);
  const customers = useMemo(() => rollupByCustomer(items), [items]);
  const color = scope.group === "Overdue" ? AR_COLORS.overdue : scope.group === "Due today" ? AR_COLORS.dueToday : AR_COLORS.notDue;

  const customer = customers.find((c) => c.customer.id === customerId);
  const custInvoices = useMemo(
    () => items.filter((i) => i.customer.id === customerId).sort((a, b) => b.daysPastDue - a.daysPastDue),
    [items, customerId],
  );
  const selected = custInvoices.find((i) => i.invoice.id === invoiceId) ?? null;

  const topRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (customerId) topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [customerId, invoiceId]);

  const crumbs = [{ label: scope.label, onClick: customer ? () => { setCustomerId(null); setInvoiceId(null); } : undefined }];
  if (customer) crumbs.push({ label: customer.customer.name, onClick: undefined });
  const total = customers.reduce((s, c) => s + c.value, 0);

  return (
    <section ref={topRef} className="min-w-0 flex flex-col gap-3 rounded-xl p-4" style={{ scrollMarginTop: 8, border: `1px solid ${color}55`, background: "var(--background)" }}>
      <div className="flex items-center justify-between flex-shrink-0">
        <Crumb items={crumbs} />
        <span className="flex items-center gap-3" style={{ fontSize: 12, color: "var(--muted-foreground)" }}>
          <span><b style={{ color }}>{fmtInrFull(customer ? customer.value : total)}</b> · {customer ? customer.count : items.length} invoices</span>
          <button onClick={onClose} title="Close" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)", display: "flex" }}><X size={15} /></button>
        </span>
      </div>

      {!customer ? (
        <div className="rounded-xl overflow-auto min-h-0" style={{ background: "var(--card)", border: "1px solid var(--border)", maxHeight: 560 }}>
          <table className="w-full" style={{ borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={th}>Customer</th><th style={th}>GST No.</th>
                <th style={{ ...th, ...right }}>Invoices</th><th style={{ ...th, ...right }}>Outstanding</th><th style={th} />
              </tr>
            </thead>
            <tbody>
              {customers.length === 0 && <tr><td colSpan={5} style={{ ...td, color: "var(--muted-foreground)" }}>No invoices in this bucket.</td></tr>}
              {customers.map((c) => (
                <tr key={c.customer.id} className="cursor-pointer hover:bg-secondary/60" onClick={() => setCustomerId(c.customer.id)}>
                  <td style={{ ...td, fontWeight: 500, color: "#6b8cff" }}>{c.customer.name}</td>
                  <td style={{ ...td, fontFamily: "var(--font-mono)", fontSize: 12 }}>{c.customer.gstin}</td>
                  <td style={{ ...td, ...right }}>{c.count}</td>
                  <td style={{ ...td, ...right, fontWeight: 600 }}>{fmtInrFull(c.value)}</td>
                  <td style={{ ...td, width: 28 }}><ChevronRight size={14} style={{ color: "var(--muted-foreground)" }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-4 min-h-0" style={{ height: 560 }}>
          <div className="rounded-xl overflow-auto min-h-0 min-w-0" style={{ background: "var(--card)", border: "1px solid var(--border)", flex: selected ? "1 1 0" : "1 1 100%" }}>
            <table className="w-full" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Invoice</th><th style={th}>Due date</th><th style={th}>Aging</th>
                  <th style={th}>Reconciliation</th>{!selected && <th style={th}>ERP</th>}
                  <th style={{ ...th, ...right }}>Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {custInvoices.map((i) => {
                  const on = i.invoice.id === invoiceId;
                  return (
                    <tr key={i.invoice.id} className="cursor-pointer hover:bg-secondary/60" style={{ background: on ? "var(--accent)" : undefined }} onClick={() => setInvoiceId(i.invoice.id)}>
                      <td style={{ ...td, fontWeight: 500, color: "#6b8cff" }}>{i.invoice.invoiceNo}</td>
                      <td style={td}>{fmtDate(i.invoice.dueDate)}</td>
                      <td style={{ ...td, color: i.daysPastDue > 0 ? AR_COLORS.overdue : "var(--muted-foreground)" }}>{dueText(i.daysPastDue)}</td>
                      <td style={td}><ReconBadge status={i.invoice.recon} /></td>{!selected && <td style={td}><PostingBadge status={getPosting(i.invoice).status} /></td>}
                      <td style={{ ...td, ...right, fontWeight: 600 }}>{fmtInrFull(i.outstanding)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {selected && (
            <div className="rounded-xl overflow-auto min-h-0 min-w-0 p-5" style={{ background: "var(--card)", border: "1px solid var(--border)", flex: "0 0 420px" }}>
              <InvoiceDetail item={selected} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
