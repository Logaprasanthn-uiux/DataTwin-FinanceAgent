import { useState } from "react";
import { X } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../components/ui/accordion";
import { getCatalogVendor } from "./catalog";
import { EvaluationBanner } from "./EvaluationBanner";
import type { Evaluation } from "./evaluation";
import { MatchTag } from "./QuotationDetail";
import { formatMoney, quotationTotals } from "./quotes";
import { Pill, PrimaryButton, SectionCard } from "./rfqUi";
import type { Quotation, Rfq } from "./types";

interface Props {
  rfq: Rfq;
  evaluation: Evaluation;
  onOpen: (quotationId: string) => void;
  onApprove: (quotationId: string) => void;
  canDecide: boolean;
}

const LABEL_W = 200;

export function ComparativeView({ rfq, evaluation, onOpen, onApprove, canDecide }: Props) {
  const [ids, setIds] = useState<string[]>(evaluation.shortlist);
  if (rfq.quotations.length === 0) {
    return <div className="rounded-xl p-6" style={{ background: "var(--card)", border: "1px solid var(--border)", fontSize: 13, color: "var(--muted-foreground)" }}>Nothing to compare yet — no quotations received.</div>;
  }

  const cols: Quotation[] = ids.map((id) => rfq.quotations.find((q) => q.id === id)!).filter(Boolean);
  const totals = Object.fromEntries(cols.map((q) => [q.id, quotationTotals(rfq, q)]));
  const others = evaluation.ranking.filter((id) => !ids.includes(id));
  const cur = rfq.currency;
  const grid = { display: "grid", gridTemplateColumns: `${LABEL_W}px repeat(${cols.length}, minmax(180px, 1fr))` } as const;
  const lowest = Math.min(...cols.map((q) => totals[q.id].total));
  const fastest = Math.min(...cols.map((q) => q.deliveryDays));

  const Row = ({ label, cells, strong }: { label: string; cells: React.ReactNode[]; strong?: boolean }) => (
    <div style={{ ...grid, borderTop: "1px solid var(--border)", fontSize: 12.5 }}>
      <div style={{ padding: "8px 14px", color: "var(--muted-foreground)" }}>{label}</div>
      {cells.map((c, i) => <div key={i} style={{ padding: "8px 14px", fontWeight: strong ? 600 : 400 }}>{c}</div>)}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <EvaluationBanner evaluation={evaluation} />

      <div className="flex items-center gap-2 flex-wrap">
        <span style={{ fontSize: 12, color: "var(--muted-foreground)" }}>Comparing:</span>
        {cols.map((q) => (
          <span key={q.id} className="inline-flex items-center gap-1 rounded-full" style={{ padding: "2px 10px", fontSize: 11.5, background: "var(--muted)" }}>
            {getCatalogVendor(q.vendorId)?.name}
            {cols.length > 2 && <button onClick={() => setIds(ids.filter((x) => x !== q.id))} title="Remove from comparison" style={{ background: "none", border: "none", cursor: "pointer", display: "flex" }}><X size={11} /></button>}
          </span>
        ))}
        {others.length > 0 && cols.length < 4 && (
          <select
            value="" onChange={(e) => e.target.value && setIds([...ids, e.target.value])}
            style={{ height: 28, fontSize: 12, background: "var(--secondary)", border: "1px solid var(--border)", borderRadius: 6, padding: "0 8px", color: "var(--foreground)" }}
          >
            <option value="">+ Add another vendor ({others.length})</option>
            {others.map((id) => {
              const q = rfq.quotations.find((x) => x.id === id)!;
              return <option key={id} value={id}>#{evaluation.byQuotation[id].rank} · {getCatalogVendor(q.vendorId)?.name}</option>;
            })}
          </select>
        )}
      </div>

      <div className="rounded-xl overflow-x-auto" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
        <div style={{ minWidth: LABEL_W + cols.length * 180 }}>
          {/* Vendor headers */}
          <div style={{ ...grid }}>
            <div style={{ padding: "12px 14px", fontSize: 11, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.07em" }}>VENDOR</div>
            {cols.map((q) => {
              const ev = evaluation.byQuotation[q.id];
              return (
                <div key={q.id} style={{ padding: "12px 14px" }} className="flex flex-col gap-1.5">
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>{getCatalogVendor(q.vendorId)?.name}</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Pill>{ev.shortlisted ? `Shortlisted #${ev.rank}` : `Rank #${ev.rank}`}</Pill>
                    <Pill>{Math.round(ev.total)}/100</Pill>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => onOpen(q.id)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 12, color: "#6b8cff", padding: 0 }}>View quotation</button>
                    {q.approval ? <span style={{ fontSize: 12, color: "#16a34a", fontWeight: 600 }}>Approved</span> : canDecide ? <PrimaryButton onClick={() => onApprove(q.id)}>Approve</PrimaryButton> : null}
                  </div>
                </div>
              );
            })}
          </div>

          <Row label="Total incl. GST" strong cells={cols.map((q) => <span style={{ color: totals[q.id].total === lowest ? "#16a34a" : undefined }}>{formatMoney(totals[q.id].total, cur)}{totals[q.id].total === lowest ? " · lowest" : ""}</span>)} />
          <Row label="Subtotal" cells={cols.map((q) => formatMoney(totals[q.id].subtotal, cur))} />
          <Row label="GST / taxes" cells={cols.map((q) => formatMoney(totals[q.id].gst, cur))} />
          <Row label="Delivery timeline" cells={cols.map((q) => <span style={{ color: q.deliveryDays === fastest ? "#16a34a" : undefined }}>{q.deliveryDays} days{q.deliveryDays === fastest ? " · fastest" : ""}</span>)} />
          <Row label="Payment terms" cells={cols.map((q) => q.paymentTerms)} />
          <Row label="Warranty" cells={cols.map((q) => q.warranty)} />
          <Row label="Remarks" cells={cols.map((q) => <span style={{ color: "var(--muted-foreground)" }}>{q.remarks}</span>)} />
        </div>
      </div>

      <SectionCard title="Item-wise pricing">
        <div className="rounded-lg overflow-x-auto" style={{ border: "1px solid var(--border)" }}>
          <div style={{ minWidth: LABEL_W + cols.length * 180 }}>
            {rfq.items.map((item, idx) => (
              <div key={item.id} style={{ ...grid, borderTop: idx ? "1px solid var(--border)" : "none", fontSize: 12.5 }}>
                <div style={{ padding: "8px 14px" }}>
                  <span style={{ fontWeight: 500 }}>{item.name}</span>
                  <span style={{ display: "block", fontSize: 11, color: "var(--muted-foreground)" }}>{item.quantity} {item.unit}</span>
                </div>
                {cols.map((q) => {
                  const l = totals[q.id].lines.find((x) => x.rfqItemId === item.id)!;
                  return (
                    <div key={q.id} style={{ padding: "8px 14px" }}>
                      <span>{formatMoney(l.unitPrice, cur)} / {item.unit}</span>
                      <span style={{ display: "block", fontSize: 11, color: "var(--muted-foreground)" }}>GST {l.gstRate}% · line total {formatMoney(l.total, cur)}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Specification comparison">
        <Accordion type="multiple" defaultValue={[rfq.items[0]?.id]} className="flex flex-col gap-2">
          {rfq.items.map((item) => (
            <AccordionItem key={item.id} value={item.id} className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)" }}>
              <AccordionTrigger className="px-4 py-2.5 items-center hover:no-underline">
                <span className="flex items-center gap-3 flex-wrap">
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</span>
                  {cols.map((q) => {
                    const sp = q.lines.find((l) => l.rfqItemId === item.id)?.specs ?? [];
                    const m = sp.filter((s) => s.match === "match").length;
                    return <Pill key={q.id}>{getCatalogVendor(q.vendorId)?.name?.split(" ")[0]} {m}/{sp.length}</Pill>;
                  })}
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <div className="px-3 pb-3 overflow-x-auto">
                  <div style={{ minWidth: LABEL_W + 140 + cols.length * 180 }}>
                    {item.specGroups.map((g) => (
                      <div key={g.id} className="mb-3">
                        <p style={{ fontSize: 11.5, fontWeight: 600, margin: "6px 0 4px" }}>{g.name}</p>
                        <div className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                          {g.specs.map((s, i) => (
                            <div key={s.id} style={{ display: "grid", gridTemplateColumns: `${LABEL_W}px 140px repeat(${cols.length}, minmax(180px, 1fr))`, borderTop: i ? "1px solid var(--border)" : "none", fontSize: 12.5 }}>
                              <div style={{ padding: "7px 12px", color: "var(--muted-foreground)" }}>{s.name}</div>
                              <div style={{ padding: "7px 12px" }}>{s.value || "—"}</div>
                              {cols.map((q) => {
                                const qs = q.lines.find((l) => l.rfqItemId === item.id)?.specs.find((x) => x.specId === s.id);
                                return (
                                  <div key={q.id} style={{ padding: "7px 12px" }}>
                                    {qs ? <><span>{qs.value}</span> <MatchTag match={qs.match} />{qs.remark && <span style={{ display: "block", fontSize: 11, color: "var(--muted-foreground)" }}>{qs.remark}</span>}</> : "—"}
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                    <p style={{ fontSize: 11, color: "var(--muted-foreground)" }}>Columns: specification · requested · each vendor's proposal</p>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </SectionCard>
    </div>
  );
}
