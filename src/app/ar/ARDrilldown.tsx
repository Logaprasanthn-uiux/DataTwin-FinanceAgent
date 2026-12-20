import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronRight, X } from "lucide-react";
import { arVersion, getPosting, subscribeAr, getScope, fmtDate, fmtInrFull, getInvoicePayments, getScopeInvoices, rollupByCustomer, type OpenInvoice } from "./arStore";
import { ARReconciliation } from "./ARReconciliation";
import { GoToWorkbenchButton, PostingSection } from "./ARPosting";
import { AR_COLORS, PostingBadge, ReconBadge, SectionCard } from "./arUi";

const th: React.CSSProperties = {
  fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", textAlign: "left", padding: "10px 14px",
  textTransform: "uppercase", letterSpacing: "0.04em", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap",
};
const td: React.CSSProperties = { fontSize: 13, padding: "11px 14px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const right: React.CSSProperties = { textAlign: "right" };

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
  return (
    <div className="flex flex-col gap-3">
      <SectionCard
        title="Invoice"
        right={
          <div className="flex items-center gap-2">
            <GoToWorkbenchButton inv={inv} />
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
      <PostingSection inv={inv} />
    </div>
  );
}

export function ARDrilldown({ scopeId, onClose }: { scopeId: string; onClose: () => void }) {
  const ver = useSyncExternalStore(subscribeAr, arVersion, arVersion);
  const scope = getScope(scopeId) ?? { label: "", group: "Overdue" as const }; // Overview closes the panel if the bucket no longer exists
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState<string | null>(null); // "Show all invoices" opens this customer on its own page
  const items = useMemo(() => getScopeInvoices(scopeId), [scopeId, ver]);
  const customers = useMemo(() => rollupByCustomer(items), [items]);
  const color = scope.group === "Overdue" ? AR_COLORS.overdue : scope.group === "Due today" ? AR_COLORS.dueToday : AR_COLORS.notDue;

  const [expanded, setExpanded] = useState<string[]>([]);
  const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  // invoices per customer, most overdue first; the accordion shows the top 5, "Show all" reveals the rest in place
  const byCustomer = useMemo(() => {
    const m = new Map<string, OpenInvoice[]>();
    for (const c of customers) {
      m.set(c.customer.id, items.filter((i) => i.customer.id === c.customer.id).sort((a, b) => b.daysPastDue - a.daysPastDue || b.outstanding - a.outstanding));
    }
    return m;
  }, [items, customers]);
  const customer = customers.find((c) => c.customer.id === customerId);
  const selected = items.find((i) => i.invoice.id === invoiceId) ?? null;
  const topRef = useRef<HTMLElement>(null);
  useEffect(() => { if (customerId) topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [customerId]);
  const cols = selected ? 2 : 4; // with the detail pane open, only Customer and Outstanding stay
  const total = customers.reduce((s, c) => s + c.value, 0);

  return (
    <section ref={topRef} className="min-w-0 flex flex-col gap-3 rounded-xl p-4" style={{ scrollMarginTop: 8, border: `1px solid ${color}55`, background: "var(--background)" }}>
      <div className="flex items-center justify-between flex-shrink-0">
        <span className="flex items-center gap-1.5" style={{ fontSize: 13 }}>
          {customer ? (
            <>
              <button onClick={() => { setCustomerId(null); setInvoiceId(null); }} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "#6b8cff", fontWeight: 500 }}>{scope.label}</button>
              <ChevronRight size={13} style={{ color: "var(--muted-foreground)" }} />
              <span style={{ fontWeight: 600 }}>{customer.customer.name}</span>
            </>
          ) : (
            <span style={{ fontWeight: 600 }}>{scope.label}</span>
          )}
        </span>
        <span className="flex items-center gap-3" style={{ fontSize: 12, color: "var(--muted-foreground)" }}>
          <span><b style={{ color }}>{fmtInrFull(customer ? customer.value : total)}</b> · {customer ? customer.count : items.length} invoices</span>
          <button onClick={onClose} title="Close" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)", display: "flex" }}><X size={15} /></button>
        </span>
      </div>

      {!customer ? (
        <div className="flex gap-4 min-h-0" style={selected ? { height: 560 } : undefined}>
          <div className="rounded-xl overflow-auto min-h-0 min-w-0" style={{ background: "var(--card)", border: "1px solid var(--border)", maxHeight: 560, flex: selected ? "1 1 0" : "1 1 100%", minWidth: selected ? 250 : undefined }}>
            <table className="w-full" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...th, padding: selected ? "10px 8px" : th.padding }}>Customer</th>{!selected && <th style={th}>GST No.</th>}
                  {!selected && <th style={{ ...th, ...right }}>Invoices</th>}<th style={{ ...th, ...right, padding: selected ? "10px 8px" : th.padding }}>Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {customers.length === 0 && <tr><td colSpan={cols} style={{ ...td, color: "var(--muted-foreground)" }}>No invoices in this bucket.</td></tr>}
                {customers.map((c) => {
                  const open = expanded.includes(c.customer.id);
                  const list = byCustomer.get(c.customer.id) ?? [];
                                  return [
                    <tr key={c.customer.id} className="cursor-pointer hover:bg-secondary/60" onClick={() => setExpanded((e) => flip(e, c.customer.id))} aria-expanded={open}>
                      <td style={{ ...td, fontWeight: 500, whiteSpace: selected ? "normal" : "nowrap", padding: selected ? "11px 8px" : td.padding }}>
                        <span className="flex items-center gap-2">
                          <ChevronRight size={14} style={{ color: "var(--muted-foreground)", transform: open ? "rotate(90deg)" : "none", transition: "transform 150ms", flexShrink: 0 }} />
                          <span style={{ color: "#6b8cff" }}>{c.customer.name}</span>
                        </span>
                      </td>
                      {!selected && <td style={{ ...td, fontFamily: "var(--font-mono)", fontSize: 12 }}>{c.customer.gstin}</td>}
                      {!selected && <td style={{ ...td, ...right }}>{c.count}</td>}
                      <td style={{ ...td, ...right, fontWeight: 600, padding: selected ? "11px 8px" : td.padding }}>{fmtInrFull(c.value)}</td>
                    </tr>,
                    open && (
                      <tr key={`${c.customer.id}-top`}>
                        <td colSpan={cols} style={{ padding: 0, borderBottom: "1px solid var(--border)", background: "var(--muted)" }}>
                          <div style={{ padding: selected ? "6px 6px 10px 20px" : "6px 14px 10px 36px" }}>
                            <table className="w-full" style={{ borderCollapse: "collapse" }}>
                              <thead>
                                <tr>
                                  <th style={{ ...th, padding: "6px 10px" }}>Invoice</th>{!selected && <th style={{ ...th, padding: "6px 10px" }}>Due date</th>}
                                  {!selected && <th style={{ ...th, padding: "6px 10px" }}>Aging</th>}{!selected && <th style={{ ...th, padding: "6px 10px" }}>Reconciliation</th>}
                                  <th style={{ ...th, ...right, padding: "6px 10px" }}>Outstanding</th>
                                </tr>
                              </thead>
                              <tbody>
                                {list.slice(0, 5).map((i) => {
                                  const on = i.invoice.id === invoiceId;
                                  return (
                                    <tr key={i.invoice.id} className="cursor-pointer hover:bg-secondary/60" style={{ background: on ? "var(--accent)" : undefined }} onClick={() => setInvoiceId(i.invoice.id)}>
                                      <td style={{ ...td, padding: "8px 10px", fontWeight: 500, color: "#6b8cff" }}>{i.invoice.invoiceNo}</td>
                                      {!selected && <td style={{ ...td, padding: "8px 10px" }}>{fmtDate(i.invoice.dueDate)}</td>}
                                      {!selected && <td style={{ ...td, padding: "8px 10px", color: i.daysPastDue > 0 ? AR_COLORS.overdue : "var(--muted-foreground)" }}>{dueText(i.daysPastDue)}</td>}
                                      {!selected && <td style={{ ...td, padding: "8px 10px" }}><ReconBadge status={i.invoice.recon} /></td>}
                                      <td style={{ ...td, padding: "8px 10px", ...right, fontWeight: 600 }}>{fmtInrFull(i.outstanding)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                            {list.length > 5 && (
                              <button
                                onClick={() => { setCustomerId(c.customer.id); setInvoiceId(null); }}
                                className="flex items-center gap-1 mt-2"
                                style={{ background: "none", border: "none", padding: "2px 10px", cursor: "pointer", fontSize: 12, fontWeight: 500, color: "#6b8cff" }}
                              >
                                Show all {list.length} invoices <ChevronRight size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          </div>
          {selected && (
            <div className="rounded-xl overflow-auto min-h-0 min-w-0 p-5" style={{ background: "var(--card)", border: "1px solid var(--border)", flex: "0 1 400px", minWidth: 330 }}>
              <InvoiceDetail item={selected} />
            </div>
          )}
        </div>
      ) : (
        <div className="flex gap-4 min-h-0" style={{ height: 560 }}>
          <div className="rounded-xl overflow-auto min-h-0 min-w-0" style={{ background: "var(--card)", border: "1px solid var(--border)", flex: selected ? "1 1 0" : "1 1 100%", minWidth: selected ? 250 : undefined }}>
            <table className="w-full" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Invoice</th>{!selected && <th style={th}>Due date</th>}{!selected && <th style={th}>Aging</th>}
                  {!selected && <th style={th}>Reconciliation</th>}{!selected && <th style={th}>ERP</th>}
                  <th style={{ ...th, ...right }}>Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {(byCustomer.get(customer.customer.id) ?? []).map((i) => {
                  const on = i.invoice.id === invoiceId;
                  return (
                    <tr key={i.invoice.id} className="cursor-pointer hover:bg-secondary/60" style={{ background: on ? "var(--accent)" : undefined }} onClick={() => setInvoiceId(i.invoice.id)}>
                      <td style={{ ...td, fontWeight: 500, color: "#6b8cff" }}>{i.invoice.invoiceNo}</td>
                      {!selected && <td style={td}>{fmtDate(i.invoice.dueDate)}</td>}
                      {!selected && <td style={{ ...td, color: i.daysPastDue > 0 ? AR_COLORS.overdue : "var(--muted-foreground)" }}>{dueText(i.daysPastDue)}</td>}
                      {!selected && <td style={td}><ReconBadge status={i.invoice.recon} /></td>}
                      {!selected && <td style={td}><PostingBadge status={getPosting(i.invoice).status} /></td>}
                      <td style={{ ...td, ...right, fontWeight: 600 }}>{fmtInrFull(i.outstanding)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {selected && (
            <div className="rounded-xl overflow-auto min-h-0 min-w-0 p-5" style={{ background: "var(--card)", border: "1px solid var(--border)", flex: "0 1 400px", minWidth: 330 }}>
              <InvoiceDetail item={selected} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
