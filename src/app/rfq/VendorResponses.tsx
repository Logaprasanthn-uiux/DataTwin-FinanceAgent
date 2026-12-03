import { Check, CheckCircle2 } from "lucide-react";
import { getCatalogVendor } from "./catalog";
import { EvaluationBanner } from "./EvaluationBanner";
import type { Evaluation, QuoteEvaluation } from "./evaluation";
import { formatMoney, quotationTotals } from "./quotes";
import { formatDate } from "./rfqStore";
import { AI_COLOR, aiTint, Pill, PrimaryButton, SecondaryButton } from "./rfqUi";
import type { Quotation, Rfq } from "./types";

interface Props {
  rfq: Rfq;
  evaluation: Evaluation;
  onOpen: (quotationId: string) => void;
  onApprove: (quotationId: string) => void;
  canDecide: boolean;
}

function QuoteCard({
  rfq, q, ev, onOpen, onApprove, canDecide,
}: { rfq: Rfq; q: Quotation; ev: QuoteEvaluation; onOpen: () => void; onApprove: () => void; canDecide: boolean }) {
  const vendor = getCatalogVendor(q.vendorId);
  const totals = quotationTotals(rfq, q);
  return (
    <div className="rounded-xl p-4 flex flex-col gap-3" style={{ background: "var(--card)", border: `1px solid ${q.approval ? "#4ade80" : "var(--border)"}` }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p style={{ fontSize: 14, fontWeight: 600 }} className="truncate">{vendor?.name ?? q.vendorId}</p>
          <p style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{q.vendorId} · submitted {formatDate(q.submittedDate)}</p>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {q.approval && <span className="inline-flex items-center gap-1 rounded-full" style={{ padding: "2px 9px", fontSize: 11, fontWeight: 500, background: "rgba(74,222,128,0.15)", color: "#16a34a" }}><CheckCircle2 size={11} />Approved</span>}
          <span className="rounded-full" style={{ padding: "2px 9px", fontSize: 11, fontWeight: 600, background: ev.shortlisted ? aiTint("26") : "var(--muted)", color: ev.shortlisted ? AI_COLOR : "var(--muted-foreground)", border: ev.shortlisted ? `1px solid ${aiTint("66")}` : "none" }}>
            {ev.shortlisted ? `Shortlisted #${ev.rank}` : `Rank #${ev.rank}`}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3">
        {[
          ["Total incl. GST", formatMoney(totals.total, rfq.currency)],
          ["Delivery", `${q.deliveryDays} days`],
          ["Warranty", q.warranty],
          ["AI score", `${Math.round(ev.total)}/100`],
        ].map(([k, v]) => (
          <div key={k} className="flex flex-col gap-0.5">
            <span style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.07em" }}>{k.toUpperCase()}</span>
            <span style={{ fontSize: 13, fontWeight: 500, color: k === "AI score" ? AI_COLOR : undefined }}>{v}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <p style={{ fontSize: 12, fontWeight: 600 }}>{ev.headline}</p>
        <ul className="flex flex-col gap-0.5">
          {(ev.shortlisted ? ev.reasons : ev.concerns.length ? ev.concerns : ev.reasons).slice(0, 4).map((r) => (
            <li key={r} style={{ fontSize: 12, color: "var(--muted-foreground)" }}>• {r}</li>
          ))}
        </ul>
      </div>

      <div className="flex items-center justify-between">
        <Pill>{q.paymentTerms}</Pill>
        <div className="flex items-center gap-2">
          <SecondaryButton onClick={onOpen}>View quotation</SecondaryButton>
          {q.approval ? (
            <span className="inline-flex items-center gap-1" style={{ fontSize: 12, color: "#16a34a" }}><Check size={13} />Approved</span>
          ) : (
            canDecide && <PrimaryButton onClick={onApprove}>Approve vendor</PrimaryButton>
          )}
        </div>
      </div>
    </div>
  );
}

export function VendorResponses({ rfq, evaluation, onOpen, onApprove, canDecide }: Props) {
  const ranked = evaluation.ranking.map((id) => rfq.quotations.find((q) => q.id === id)!).filter(Boolean);
  const shortlisted = ranked.filter((q) => evaluation.byQuotation[q.id].shortlisted);
  const others = ranked.filter((q) => !evaluation.byQuotation[q.id].shortlisted);
  const responded = new Set(rfq.quotations.map((q) => q.vendorId));
  const pending = rfq.vendorIds.filter((v) => !responded.has(v));

  if (rfq.quotations.length === 0) {
    return (
      <div className="rounded-xl p-6" style={{ background: "var(--card)", border: "1px solid var(--border)", fontSize: 13, color: "var(--muted-foreground)" }}>
        No quotations received yet. {rfq.vendorIds.length} vendor(s) have been invited.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <EvaluationBanner evaluation={evaluation} />
      <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>
        {rfq.quotations.length} of {rfq.vendorIds.length} vendors responded. All responses stay available below.
      </p>

      <p style={{ fontSize: 12, fontWeight: 600 }}>Shortlisted ({shortlisted.length})</p>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))" }}>
        {shortlisted.map((q) => (
          <QuoteCard key={q.id} rfq={rfq} q={q} ev={evaluation.byQuotation[q.id]} canDecide={canDecide} onOpen={() => onOpen(q.id)} onApprove={() => onApprove(q.id)} />
        ))}
      </div>

      {others.length > 0 && (
        <>
          <p style={{ fontSize: 12, fontWeight: 600, marginTop: 8 }}>Other responses ({others.length}) — not shortlisted</p>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))" }}>
            {others.map((q) => (
              <QuoteCard key={q.id} rfq={rfq} q={q} ev={evaluation.byQuotation[q.id]} canDecide={canDecide} onOpen={() => onOpen(q.id)} onApprove={() => onApprove(q.id)} />
            ))}
          </div>
        </>
      )}

      {pending.length > 0 && (
        <p style={{ fontSize: 12.5, color: "var(--muted-foreground)" }}>
          Awaiting response from: {pending.map((v) => getCatalogVendor(v)?.name ?? v).join(", ")}
        </p>
      )}
    </div>
  );
}
