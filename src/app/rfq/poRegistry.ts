import { useSyncExternalStore } from "react";
import { getCatalogVendor } from "./catalog";
import { quotationTotals } from "./quotes";
import type { Quotation, Rfq } from "./types";

/**
 * Purchase orders raised from an approved RFQ quotation. Kept in memory (resets on
 * refresh) and read by the Purchase Order menu, so the PO appears there and links back to the RFQ.
 */
export interface RfqPoLine {
  sno: number;
  itemId: string;
  name: string;
  description: string; // the specifications the vendor quoted against
  unit: string;
  qty: number;
  rate: number;
  gstRate: number;
  baseValue: number;
  taxValue: number;
  totalValue: number;
}

export interface RfqPo {
  id: string;
  date: string; // "Jun 01, 2026"
  vendorId: string;
  vendorName: string;
  status: "Draft";
  rfqId: string;
  rfqTitle: string;
  company: string;
  deliveryLocation: string;
  paymentTerms: string;
  currency: string;
  deliveryDays: number;
  warranty: string;
  terms: string;
  lines: RfqPoLine[];
  subtotal: number;
  tax: number;
  total: number;
}

let pos: RfqPo[] = [];
let counter = 12; // seeded demo POs run up to PO-2026-012
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const emit = () => listeners.forEach((l) => l());

export function getRfqPos(): RfqPo[] {
  return pos;
}
export function useRfqPos(): RfqPo[] {
  return useSyncExternalStore(subscribe, getRfqPos, getRfqPos);
}
export function getRfqPo(id: string): RfqPo | undefined {
  return pos.find((p) => p.id === id);
}

export function createPoFromQuotation(rfq: Rfq, q: Quotation): RfqPo {
  const totals = quotationTotals(rfq, q);
  const vendor = getCatalogVendor(q.vendorId);
  const lines: RfqPoLine[] = rfq.items.map((item, i) => {
    const ql = q.lines.find((l) => l.rfqItemId === item.id);
    const t = totals.lines.find((l) => l.rfqItemId === item.id);
    const names = new Map(item.specGroups.flatMap((g) => g.specs.map((s) => [s.id, s] as const)));
    const description = (ql?.specs ?? [])
      .map((qs) => {
        const spec = names.get(qs.specId);
        const v = qs.value || spec?.value;
        return spec && v ? `${spec.name}: ${v}` : "";
      })
      .filter(Boolean)
      .join("; ");
    return {
      sno: i + 1,
      itemId: item.itemId,
      name: item.name,
      description,
      unit: item.unit,
      qty: item.quantity,
      rate: ql?.unitPrice ?? 0,
      gstRate: ql?.gstRate ?? 0,
      baseValue: t?.subtotal ?? 0,
      taxValue: t?.gst ?? 0,
      totalValue: t?.total ?? 0,
    };
  });
  counter += 1;
  const po: RfqPo = {
    id: `PO-2026-${String(counter).padStart(3, "0")}`,
    date: new Date().toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }),
    vendorId: q.vendorId,
    vendorName: vendor?.name ?? q.vendorId,
    status: "Draft",
    rfqId: rfq.id,
    rfqTitle: rfq.title,
    company: rfq.company,
    deliveryLocation: rfq.deliveryLocation,
    paymentTerms: q.paymentTerms || rfq.paymentTerms,
    currency: rfq.currency,
    deliveryDays: q.deliveryDays,
    warranty: q.warranty,
    terms: rfq.terms,
    lines,
    subtotal: totals.subtotal,
    tax: totals.gst,
    total: totals.total,
  };
  pos = [po, ...pos];
  emit();
  return po;
}
