import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../components/ui/accordion";
import { getCatalogVendor } from "./catalog";
import { EvaluationBanner } from "./EvaluationBanner";
import { CRITERIA, type Evaluation } from "./evaluation";
import { formatMoney, quotationTotals } from "./quotes";
import { formatDate } from "./rfqStore";
import { Pill, PrimaryButton, SectionCard } from "./rfqUi";
import type { Quotation, Rfq, SpecMatch } from "./types";

export const MATCH_STYLE: Record<SpecMatch, { label: string; color: string }> = {
  match: { label: "Match", color: "#16a34a" },
  partial: { label: "Equivalent", color: "#d97706" },
  deviation: { label: "Deviation", color: "#dc2626" },
};

export function MatchTag({ match }: { match: SpecMatch }) {
  const m = MATCH_STYLE[match];
  return <span style={{ fontSize: 11, fontWeight: 600, color: m.color }}>{m.label}</span>;
}

interface Props {
  rfq: Rfq;
  quotation: Quotation;
  evaluation: Evaluation;
  onBack: () => void;
  onApprove: () => void;
  canDecide: boolean;
}

export function QuotationDetail({ rfq, quotation: q, evaluation, onBack, onApprove, canDecide }: Props) {
  const vendor = getCatalogVendor(q.vendorId);
  const totals = quotationTotals(rfq, q);
  const ev = evaluation.byQuotation[q.id];
  const cur = rfq.currency;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onBack} title="Back to responses" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}><ArrowLeft size={16} /></button>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{vendor?.name ?? q.vendorId}</span>
          <span style={{ fontSize: 11, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>{q.id}</span>
          {ev && <Pill>{ev.shortlisted ? `Shortlisted #${ev.rank}` : `Rank #${ev.rank}`}</Pill>}
          {q.approval && <span className="inline-flex items-center gap-1 rounded-full" style={{ padding: "2px 9px", fontSize: 11, fontWeight: 500, background: "rgba(74,222,128,0.15)", color: "#16a34a" }}><CheckCircle2 size={11} />Approved {formatDate(q.approval.approvedAt)}</span>}
        </div>
        {!q.approval && canDecide && <PrimaryButton onClick={onApprove}>Approve vendor</PrimaryButton>}
      </div>

      <SectionCard title="Commercial summary">
        <div className="grid grid-cols-4 gap-x-8 gap-y-4">
          {[
            ["Subtotal", formatMoney(totals.subtotal, cur)],
            ["GST / taxes", formatMoney(totals.gst, cur)],
            ["Total incl. GST", formatMoney(totals.total, cur)],
            ["Submitted", formatDate(q.submittedDate)],
            ["Delivery timeline", `${q.deliveryDays} days`],
            ["Payment terms", q.paymentTerms],
            ["Warranty", q.warranty],
            ["Vendor", `${vendor?.memberType ?? ""} · ${vendor?.state ?? ""}`],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col gap-0.5">
              <span style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.07em" }}>{k.toUpperCase()}</span>
              <span style={{ fontSize: 13, fontWeight: k === "Total incl. GST" ? 600 : 400 }}>{v}</span>
            </div>
          ))}
          <div className="col-span-4 flex flex-col gap-0.5">
            <span style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.07em" }}>GENERAL REMARKS / WARRANTY DETAILS</span>
            <span style={{ fontSize: 13 }}>{q.remarks || "—"}</span>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Item-wise pricing">
        <div className="rounded-lg overflow-x-auto" style={{ border: "1px solid var(--border)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)" }}>
                {["Item", "Qty", "Unit price", "Subtotal", "GST", "GST amount", "Total"].map((h) => (
                  <th key={h} style={{ padding: "8px 14px", textAlign: "left", fontSize: 11, fontWeight: 500, color: "var(--muted-foreground)", fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}>{h.toUpperCase()}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {totals.lines.map((l) => {
                const item = rfq.items.find((i) => i.id === l.rfqItemId);
                return (
                  <tr key={l.rfqItemId} style={{ borderBottom: "1px solid var(--border)", fontSize: 12.5 }}>
                    <td style={{ padding: "8px 14px", fontWeight: 500 }}>{item?.name}</td>
                    <td style={{ padding: "8px 14px" }}>{l.quantity} {item?.unit}</td>
                    <td style={{ padding: "8px 14px" }}>{formatMoney(l.unitPrice, cur)}</td>
                    <td style={{ padding: "8px 14px" }}>{formatMoney(l.subtotal, cur)}</td>
                    <td style={{ padding: "8px 14px" }}>{l.gstRate}%</td>
                    <td style={{ padding: "8px 14px" }}>{formatMoney(l.gst, cur)}</td>
                    <td style={{ padding: "8px 14px", fontWeight: 600 }}>{formatMoney(l.total, cur)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Specification response">
        <Accordion type="multiple" defaultValue={[rfq.items[0]?.id]} className="flex flex-col gap-2">
          {rfq.items.map((item) => {
            const line = q.lines.find((l) => l.rfqItemId === item.id);
            const all = line?.specs ?? [];
            const dev = all.filter((s) => s.match === "deviation").length;
            const par = all.filter((s) => s.match === "partial").length;
            return (
              <AccordionItem key={item.id} value={item.id} className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                <AccordionTrigger className="px-4 py-2.5 items-center hover:no-underline">
                  <span className="flex items-center gap-3">
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</span>
                    <Pill>{all.length - dev - par}/{all.length} match</Pill>
                    {par > 0 && <Pill>{par} equivalent</Pill>}
                    {dev > 0 && <Pill>{dev} deviation</Pill>}
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="px-4 pb-3 flex flex-col gap-3">
                    {item.specGroups.map((g) => (
                      <div key={g.id}>
                        <p style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>{g.name}</p>
                        <div className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                          {g.specs.map((s, i) => {
                            const qs = all.find((x) => x.specId === s.id);
                            return (
                              <div key={s.id} className="grid gap-3 px-3 py-2" style={{ gridTemplateColumns: "1.1fr 1fr 1fr 80px 1.2fr", borderTop: i ? "1px solid var(--border)" : "none", fontSize: 12.5, alignItems: "start" }}>
                                <span style={{ color: "var(--muted-foreground)" }}>{s.name}</span>
                                <span>{s.value || "—"}</span>
                                <span>{qs?.value ?? "—"}</span>
                                {qs ? <MatchTag match={qs.match} /> : <span />}
                                <span style={{ color: "var(--muted-foreground)" }}>{qs?.remark ?? ""}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    <p style={{ fontSize: 11, color: "var(--muted-foreground)" }}>Columns: specification · requested · vendor proposes · match · remark</p>
                  </div>
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      </SectionCard>

      {ev && (
        <SectionCard title="AI evaluation">
          <div className="flex flex-col gap-3">
            <EvaluationBanner evaluation={evaluation} />
            <p style={{ fontSize: 12.5, fontWeight: 600 }}>{ev.headline}</p>
            <div className="grid grid-cols-5 gap-3">
              {CRITERIA.map((c) => (
                <div key={c.key} className="flex flex-col gap-0.5">
                  <span style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.05em" }}>{c.label.toUpperCase()}</span>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{Math.round(ev.scores[c.key])}</span>
                </div>
              ))}
            </div>
            <ul className="flex flex-col gap-0.5">
              {ev.reasons.map((r) => <li key={r} style={{ fontSize: 12.5 }}>• {r}</li>)}
              {ev.concerns.map((r) => <li key={r} style={{ fontSize: 12.5, color: "#d97706" }}>⚠ {r}</li>)}
            </ul>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
