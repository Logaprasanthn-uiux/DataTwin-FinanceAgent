import { getCatalogVendor } from "./catalog";
import { formatMoney, quotationTotals, warrantyMonths } from "./quotes";
import type { Quotation, Rfq } from "./types";

/**
 * MOCK evaluation: transparent, rule-based scoring with fixed weights.
 * It is NOT a Gemini result. A real model can replace `evaluateQuotations`
 * by returning the same `Evaluation` shape (with source: "gemini").
 */
export type CriterionKey = "spec" | "cost" | "delivery" | "terms" | "warranty";

export const CRITERIA: { key: CriterionKey; label: string; weight: number; hint: string }[] = [
  { key: "spec", label: "Technical specification compatibility", weight: 0.35, hint: "Full match = 1, partial = 0.6, deviation = 0" },
  { key: "cost", label: "Overall quoted cost", weight: 0.3, hint: "Lowest total incl. GST scores 100" },
  { key: "delivery", label: "Delivery timeline", weight: 0.15, hint: "Fastest delivery scores 100" },
  { key: "terms", label: "Payment & commercial terms", weight: 0.1, hint: "Longer credit scores higher than advance payment" },
  { key: "warranty", label: "Warranty & other requirements", weight: 0.1, hint: "Longest warranty scores 100" },
];

export interface QuoteEvaluation {
  quotationId: string;
  scores: Record<CriterionKey, number>;
  total: number;
  rank: number;
  shortlisted: boolean;
  reasons: string[]; // why it ranks where it does
  concerns: string[];
  headline: string;
}

export interface Evaluation {
  source: "mock-rules";
  rfqId: string;
  byQuotation: Record<string, QuoteEvaluation>;
  ranking: string[]; // quotation ids, best first
  shortlist: string[]; // top 3
  recommendation: string;
}

const TERMS_SCORE = (t: string): number => {
  if (/advance/i.test(t)) return 35;
  const days = Number(t.match(/(\d+)/)?.[1] ?? 30);
  if (days >= 60) return 100;
  if (days >= 45) return 90;
  if (days >= 30) return 75;
  return 55;
};

export const SHORTLIST_SIZE = 3;

export function evaluateQuotations(rfq: Rfq): Evaluation {
  const qs = rfq.quotations;
  const empty: Evaluation = { source: "mock-rules", rfqId: rfq.id, byQuotation: {}, ranking: [], shortlist: [], recommendation: "No quotations received yet." };
  if (qs.length === 0) return empty;

  const totals = Object.fromEntries(qs.map((q) => [q.id, quotationTotals(rfq, q)]));
  const minTotal = Math.min(...qs.map((q) => totals[q.id].total));
  const minDays = Math.min(...qs.map((q) => q.deliveryDays));
  const maxWarranty = Math.max(...qs.map((q) => warrantyMonths(q.warranty)), 1);

  const specCounts = (q: Quotation) => {
    const all = q.lines.flatMap((l) => l.specs);
    return {
      all: all.length,
      match: all.filter((s) => s.match === "match").length,
      partial: all.filter((s) => s.match === "partial").length,
      deviation: all.filter((s) => s.match === "deviation").length,
    };
  };

  const scored = qs.map((q) => {
    const c = specCounts(q);
    const scores: Record<CriterionKey, number> = {
      spec: c.all ? ((c.match + c.partial * 0.6) / c.all) * 100 : 0,
      cost: (minTotal / totals[q.id].total) * 100,
      delivery: (minDays / q.deliveryDays) * 100,
      terms: TERMS_SCORE(q.paymentTerms),
      warranty: (warrantyMonths(q.warranty) / maxWarranty) * 100,
    };
    const total = CRITERIA.reduce((a, cr) => a + scores[cr.key] * cr.weight, 0);
    return { q, scores, total, c };
  });

  scored.sort((a, b) => b.total - a.total);
  const byQuotation: Record<string, QuoteEvaluation> = {};
  const costRank = [...qs].sort((a, b) => totals[a.id].total - totals[b.id].total).map((q) => q.id);

  scored.forEach(({ q, scores, total, c }, idx) => {
    const t = totals[q.id];
    const reasons: string[] = [];
    const concerns: string[] = [];

    reasons.push(`Meets ${c.match} of ${c.all} specifications (${c.partial} equivalent, ${c.deviation} deviations).`);
    const cr = costRank.indexOf(q.id);
    if (cr === 0) reasons.push(`Lowest overall cost at ${formatMoney(t.total, rfq.currency)} incl. GST.`);
    else {
      const pct = Math.round(((t.total - minTotal) / minTotal) * 100);
      (pct > 10 ? concerns : reasons).push(`Cost ranks ${cr + 1} of ${qs.length} — ${pct}% above the lowest quote.`);
    }
    if (q.deliveryDays === minDays) reasons.push(`Fastest delivery at ${q.deliveryDays} days.`);
    else (q.deliveryDays - minDays > 14 ? concerns : reasons).push(`Delivers in ${q.deliveryDays} days (${q.deliveryDays - minDays} more than the fastest).`);
    (scores.terms < 60 ? concerns : reasons).push(`Payment terms: ${q.paymentTerms}.`);
    (warrantyMonths(q.warranty) === maxWarranty ? reasons : warrantyMonths(q.warranty) < maxWarranty / 2 ? concerns : reasons).push(`Warranty: ${q.warranty}.`);
    if (c.deviation > 0) concerns.push(`${c.deviation} specification deviation(s) need buyer review.`);

    const best = (Object.entries(scores) as [CriterionKey, number][]).sort((a, b) => b[1] - a[1])[0][0];
    const bestLabel = CRITERIA.find((x) => x.key === best)!.label.toLowerCase();
    byQuotation[q.id] = {
      quotationId: q.id,
      scores,
      total,
      rank: idx + 1,
      shortlisted: idx < SHORTLIST_SIZE,
      reasons,
      concerns,
      headline: idx < SHORTLIST_SIZE
        ? `Shortlisted #${idx + 1} — scores ${Math.round(total)}/100, strongest on ${bestLabel}.`
        : `Ranked #${idx + 1} of ${qs.length} — scores ${Math.round(total)}/100, not shortlisted.`,
    };
  });

  const ranking = scored.map((s) => s.q.id);
  const shortlist = ranking.slice(0, SHORTLIST_SIZE);
  const topName = getCatalogVendor(qs.find((q) => q.id === ranking[0])!.vendorId)?.name ?? "the top vendor";
  return {
    source: "mock-rules",
    rfqId: rfq.id,
    byQuotation,
    ranking,
    shortlist,
    recommendation: `${topName} is the highest-scoring response (${Math.round(byQuotation[ranking[0]].total)}/100). ${qs.length} response(s) were evaluated; the top ${Math.min(SHORTLIST_SIZE, qs.length)} are shortlisted and all others remain available for review.`,
  };
}
