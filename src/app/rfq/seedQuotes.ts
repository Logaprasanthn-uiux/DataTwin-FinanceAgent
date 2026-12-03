import { getCatalogItem } from "./catalog";
import type { Quotation, QuotedLine, QuotedSpec, Rfq, SpecMatch } from "./types";

// Deterministic pseudo-random so seed data is stable between reloads.
function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const PRICE_FACTOR = [1.0, 0.94, 1.07, 0.98, 1.12, 0.91, 1.03, 1.09];
const DELIVERY = [21, 30, 14, 45, 28, 35, 18, 25];
const PAYMENT = ["Net 30", "Net 45", "Net 15", "Net 60", "Net 30", "Advance 50%, balance on delivery", "Net 45", "Net 30"];
const WARRANTY = ["12 months", "24 months", "12 months", "6 months", "18 months", "12 months", "24 months", "12 months"];
const REMARKS = [
  "Prices valid for 60 days. Freight included.",
  "Extended warranty available on request. Installation included.",
  "Stock available ex-warehouse; fastest dispatch.",
  "Prices valid for 30 days. Freight charged extra above 500 kg.",
  "Standard manufacturer warranty with on-site support.",
  "Advance payment required to reserve stock.",
  "Bulk discount already applied. Training available.",
  "Delivery in two lots if required.",
];
const GST_RATES = [5, 12, 18, 18];

function parseRate(rate: string): number {
  return Number(rate.replace(/[^\d.]/g, "")) || 1000;
}

function quoteSpec(vendorIdx: number, vendorId: string, specId: string, requested: string): QuotedSpec {
  const roll = hash(`${vendorId}:${specId}`) % 100;
  const matchLimit = 80 + ((vendorIdx * 7) % 12) - (vendorIdx % 4 === 3 ? 20 : 0);
  const partialLimit = matchLimit + 12;
  if (roll < matchLimit) return { specId, value: requested || "As requested", match: "match" };
  if (roll < partialLimit) {
    return {
      specId,
      value: `Equivalent to ${requested || "requirement"}`,
      match: "partial" as SpecMatch,
      remark: "Equivalent specification offered; datasheet attached.",
    };
  }
  return {
    specId,
    value: "Not offered as specified",
    match: "deviation" as SpecMatch,
    remark: "Available as an option at additional cost.",
  };
}

/** Build mock vendor quotations for the first `count` vendors of a sent RFQ. */
export function buildQuotations(rfq: Rfq, count: number): Quotation[] {
  return rfq.vendorIds.slice(0, count).map((vendorId, k) => {
    const lines: QuotedLine[] = rfq.items.map((item) => {
      const base = parseRate(getCatalogItem(item.itemId)?.rate ?? "1000");
      const jitter = 1 + ((hash(`${vendorId}:${item.id}`) % 7) - 3) / 100;
      return {
        rfqItemId: item.id,
        unitPrice: Math.round(base * PRICE_FACTOR[k % 8] * jitter),
        gstRate: GST_RATES[hash(item.itemId) % GST_RATES.length],
        specs: item.specGroups.flatMap((g) => g.specs.map((s) => quoteSpec(k, vendorId, s.id, s.value))),
      };
    });
    const submitted = new Date(rfq.createdDate + "T00:00:00");
    submitted.setDate(submitted.getDate() + k + 1);
    return {
      id: `${rfq.id}-Q${String(k + 1).padStart(2, "0")}`,
      rfqId: rfq.id,
      vendorId,
      submittedDate: submitted.toISOString().slice(0, 10),
      lines,
      deliveryDays: DELIVERY[k % 8],
      paymentTerms: PAYMENT[k % 8],
      warranty: WARRANTY[k % 8],
      remarks: REMARKS[k % 8],
    };
  });
}
