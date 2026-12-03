import type { Quotation, Rfq } from "./types";

export interface LineTotals {
  rfqItemId: string;
  quantity: number;
  unitPrice: number;
  gstRate: number;
  subtotal: number;
  gst: number;
  total: number;
}

export interface QuotationTotals {
  lines: LineTotals[];
  subtotal: number;
  gst: number;
  total: number;
}

/** Item-wise and overall figures for a quotation, derived from RFQ quantities. */
export function quotationTotals(rfq: Rfq, q: Quotation): QuotationTotals {
  const lines: LineTotals[] = q.lines.map((l) => {
    const qty = rfq.items.find((i) => i.id === l.rfqItemId)?.quantity ?? 0;
    const subtotal = l.unitPrice * qty;
    const gst = (subtotal * l.gstRate) / 100;
    return { rfqItemId: l.rfqItemId, quantity: qty, unitPrice: l.unitPrice, gstRate: l.gstRate, subtotal, gst, total: subtotal + gst };
  });
  const subtotal = lines.reduce((a, l) => a + l.subtotal, 0);
  const gst = lines.reduce((a, l) => a + l.gst, 0);
  return { lines, subtotal, gst, total: subtotal + gst };
}

export function formatMoney(n: number, currency = "INR"): string {
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency", currency, maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${currency} ${Math.round(n).toLocaleString()}`;
  }
}

export function warrantyMonths(w: string): number {
  const m = w.match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}
