import { CUSTOMERS, iso, today } from "./seed";
import { applyReceipt, getInvoices, getCustomer, getInvoicePayments, notifyAr, outstandingNow } from "./arStore";
import type { ArInvoice } from "./types";

// Open Items: things that did not match an invoice or PO automatically.
// Mock data, relative to today, seeded so it is stable within a day.

export type OpenTab = "Bank" | "On Account" | "Invoice" | "26AS" | "TDS";
export const OPEN_TABS: OpenTab[] = ["Bank", "On Account", "Invoice", "26AS", "TDS"];

export type RangeId = "all" | "7d" | "month" | "lastMonth";
export const RANGES: { id: RangeId; label: string }[] = [
  { id: "all", label: "All time" },
  { id: "7d", label: "Last 7 days" },
  { id: "month", label: "This month" },
  { id: "lastMonth", label: "Last month" },
];

export function inRange(dateIso: string, range: RangeId): boolean {
  if (range === "all") return true;
  const t = today();
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth();
  if (range === "7d") return dateIso >= iso(new Date(t.getTime() - 6 * 86400000)) && dateIso <= iso(t);
  if (range === "month") return dateIso >= iso(new Date(Date.UTC(y, m, 1))) && dateIso <= iso(t);
  return dateIso >= iso(new Date(Date.UTC(y, m - 1, 1))) && dateIso <= iso(new Date(Date.UTC(y, m, 0)));
}

export interface BankRow { id: string; contextId: string; customerId: string; sapDoc: string; ref: string; date: string; description: string; credit: number; accounted: boolean; applied: number }
export type ReceiptSource = "Bank statement" | "SAP journal" | "SMS alert";
export interface OnAccountRow { id: string; sapDoc: string; date: string; customer: string; customerId: string; source: ReceiptSource; gross: number; tds: number; advance: number; net: number; adjusted: number }
export interface A26Row { id: string; contextId: string; customerId: string; date: string; ref: string; deductor: string; tan: string; section: string; amount: number; certId?: string; booked: boolean; bookingDate?: string }
export interface TdsRow { id: string; contextId: string; customerId: string; certNo: string; deductor: string; tan: string; section: string; date: string; paid: number; deducted: number; deposited: number; a26Id?: string; booked: boolean }

let s = 77123;
const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const day = (ago: number) => iso(new Date(today().getTime() - ago * 86400000));
const amt = (min: number, max: number) => Math.round((min + rnd() * (max - min)) / 100) * 100;
const SECTIONS = ["194C", "194J", "194Q", "194H", "194A"];
const TANS = CUSTOMERS.map((_, i) => `CHEM${String(10000 + i * 137).slice(0, 5)}${"ABCDEFGHJKLM"[i]}`);

function build() {
  const bank: BankRow[] = [];
  const onAccount: OnAccountRow[] = [];
  const a26: A26Row[] = [];
  const tds: TdsRow[] = [];
  for (let i = 0; i < 26; i++) {
    const age = Math.floor(rnd() * rnd() * 75);
    const c = CUSTOMERS[Math.floor(rnd() * CUSTOMERS.length)];
    const ref = `UTR${String(300000000 + Math.floor(rnd() * 600000000))}`;
    const credit = amt(20000, 900000);
    // How far each receipt got: 0 untouched, 1 accounted only, 2 partly cash-applied, 3 fully done (cleared).
    const stage = i % 4 === 0 ? 3 : i % 4 === 1 ? 1 : i % 4 === 2 ? 2 : 0;
    bank.push({
      id: `BK${i + 1}`, contextId: `CTX-B${String(3000 + i)}`, customerId: c.id,
      sapDoc: stage === 0 ? "—" : `SAP-${480000 + i * 7}`, ref, date: day(age), description: `NEFT CR ${c.name.toUpperCase()}`, credit,
      accounted: stage > 0, applied: stage === 3 ? credit : stage === 2 ? Math.round((credit * (0.35 + (i % 5) * 0.1)) / 100) * 100 : 0,
    });
  }
  for (let i = 0; i < 16; i++) {
    const age = Math.floor(rnd() * rnd() * 80);
    const c = CUSTOMERS[Math.floor(rnd() * CUSTOMERS.length)];
    const gross = amt(50000, 800000);
    const t = Math.round(gross * 0.02);
    const adv = rnd() < 0.3 ? Math.round(gross * 0.1) : 0;
    const net = gross - t - adv;
    // part of some receipts is already adjusted against invoices; a few are fully adjusted
    const adjusted = adv + (i % 7 === 0 ? net : i % 5 === 0 ? Math.round((net * 0.5) / 100) * 100 : 0);
    const source: ReceiptSource = i % 3 === 0 ? "SAP journal" : i % 3 === 1 ? "Bank statement" : "SMS alert";
    onAccount.push({ id: `OA${i + 1}`, sapDoc: `SAP-${510000 + i * 11}`, date: day(age), customer: c.name, customerId: c.id, source, gross, tds: t, advance: adv, net, adjusted: Math.min(adjusted, gross - t) });
  }
  for (let i = 0; i < 22; i++) {
    const age = Math.floor(rnd() * rnd() * 90);
    const ci = Math.floor(rnd() * CUSTOMERS.length);
    const booked = rnd() < 0.45;
    a26.push({ id: `T${i + 1}`, contextId: `CTX-T${String(5000 + i)}`, customerId: CUSTOMERS[ci].id, amount: 0, date: day(age), ref: `26AS/${2026}/${7000 + i}`, deductor: CUSTOMERS[ci].name, tan: TANS[ci], section: SECTIONS[Math.floor(rnd() * SECTIONS.length)], booked, bookingDate: booked ? day(Math.max(0, age - 3)) : undefined });
  }
  for (let i = 0; i < 18; i++) {
    const age = Math.floor(rnd() * rnd() * 90);
    const ci = Math.floor(rnd() * CUSTOMERS.length);
    const paid = amt(100000, 1200000);
    const deducted = Math.round(paid * 0.02);
    tds.push({ id: `TD${i + 1}`, contextId: `CTX-D${String(6000 + i)}`, customerId: CUSTOMERS[ci].id, booked: false, certNo: `CERT-${26}${String(40000 + i * 13)}`, deductor: CUSTOMERS[ci].name, tan: TANS[ci], section: SECTIONS[Math.floor(rnd() * SECTIONS.length)], date: day(age), paid, deducted, deposited: rnd() < 0.8 ? deducted : Math.round(deducted * 0.8) });
  }
  // Link most certificates to the 26AS entry that credits them (26AS shows what the deductor actually deposited).
  tds.forEach((t, j) => {
    const a = a26[j];
    if (!a || j % 3 === 2) return; // every third certificate has no 26AS entry yet
    Object.assign(a, { deductor: t.deductor, tan: t.tan, section: t.section, customerId: t.customerId, date: t.date, amount: t.deposited, certId: t.id });
    t.a26Id = a.id;
  });
  a26.forEach((a, k) => { if (!a.certId) a.amount = 20000 + ((k * 7919) % 180) * 1000; }); // entries with no certificate yet
  return { bank, onAccount, a26, tds };
}
const data = build();
// What the user has done from the Workbench this session, on top of the seed.
const bankState = new Map<string, { accounted: boolean; applied: number; sapDoc?: string }>();
const onAccState = new Map<string, number>(); // extra amount adjusted
export const getBankRows = (): BankRow[] => data.bank.map((r) => { const o = bankState.get(r.id); return o ? { ...r, accounted: o.accounted, applied: o.applied, sapDoc: o.sapDoc ?? r.sapDoc } : r; });
export const getOnAccountRows = (): OnAccountRow[] => data.onAccount.map((r) => { const x = onAccState.get(r.id) ?? 0; return x ? { ...r, adjusted: Math.min(r.gross - r.tds, r.adjusted + x) } : r; });
export const bankUnapplied = (r: BankRow) => Math.max(0, r.credit - r.applied);
export const bankDone = (r: BankRow) => r.accounted && r.applied >= r.credit;
export const onAccUnadjusted = (r: OnAccountRow) => Math.max(0, r.gross - r.tds - r.adjusted);
export const bankByContext = (ctx: string) => getBankRows().find((r) => r.contextId === ctx);
export const onAccBySap = (doc: string) => getOnAccountRows().find((r) => r.sapDoc === doc);

export interface Allocation { invoiceId: string; amount: number }
/** Receipt accounting only: the receipt is booked in SAP and waits On Account. */
export function accountBankReceipt(id: string) {
  const r = getBankRows().find((x) => x.id === id);
  if (!r || r.accounted) return;
  bankState.set(id, { accounted: true, applied: r.applied, sapDoc: `SAP-${490000 + Number(id.slice(2)) * 13}` });
  notifyAr();
}
/** Post with clearing: receipt accounting and clearing against invoices in one step. */
export function clearBankReceipt(id: string, allocs: Allocation[]) {
  const r = getBankRows().find((x) => x.id === id);
  if (!r) return;
  const total = allocs.reduce((t, a) => t + a.amount, 0);
  allocs.forEach((a) => applyReceipt(a.invoiceId, a.amount, `Cleared from bank receipt ${r.ref}`));
  bankState.set(id, { accounted: true, applied: Math.min(r.credit, r.applied + total), sapDoc: r.sapDoc !== "—" ? r.sapDoc : `SAP-${490000 + Number(id.slice(2)) * 13}` });
  notifyAr();
}
export function adjustOnAccount(id: string, allocs: Allocation[]) {
  const r = getOnAccountRows().find((x) => x.id === id);
  if (!r) return;
  allocs.forEach((a) => applyReceipt(a.invoiceId, a.amount, `Adjusted from On Account ${r.sapDoc}`));
  onAccState.set(id, (onAccState.get(id) ?? 0) + allocs.reduce((t, a) => t + a.amount, 0));
  notifyAr();
}
// Booking TDS receivable (mock): booking either side books the credit once.
const taxBooked = new Map<string, string>(); // id -> booking date
export const get26asRows = (): A26Row[] => data.a26.map((r) => { const d = taxBooked.get(r.id) ?? (r.certId ? taxBooked.get(r.certId) : undefined); return d ? { ...r, booked: true, bookingDate: r.bookingDate ?? d } : r; });
export const getTdsRows = (): TdsRow[] => data.tds.map((r) => ({ ...r, booked: taxBooked.has(r.id) || (!!r.a26Id && (taxBooked.has(r.a26Id) || !!data.a26.find((a) => a.id === r.a26Id)?.booked)) }));
export const tdsShortfall = (r: TdsRow) => Math.max(0, r.deducted - r.deposited);
export type TdsMatch = "Matched" | "Shortfall" | "Not in 26AS";
export function tdsMatch(r: TdsRow): TdsMatch {
  if (!r.a26Id) return "Not in 26AS";
  const a = data.a26.find((x) => x.id === r.a26Id);
  return a && a.amount >= r.deducted ? "Matched" : "Shortfall";
}
export const certByA26 = (a: A26Row) => (a.certId ? data.tds.find((t) => t.id === a.certId) : undefined);
export const a26ByTds = (t: TdsRow) => (t.a26Id ? get26asRows().find((a) => a.id === t.a26Id) : undefined);
export const taxByContext = (ctx: string): { kind: "26AS"; row: A26Row } | { kind: "TDS"; row: TdsRow } | undefined => {
  const a = get26asRows().find((r) => r.contextId === ctx);
  if (a) return { kind: "26AS", row: a };
  const t = getTdsRows().find((r) => r.contextId === ctx);
  return t ? { kind: "TDS", row: t } : undefined;
};
/** Book TDS receivable for a 26AS entry or a certificate (the same credit is booked once). */
export function bookTax(id: string) {
  taxBooked.set(id, iso(today()));
  notifyAr();
}

/** Invoices without a PO link are the invoice-side open items. Deterministic mock: every third invoice has no PO until one is linked. */
const poLinks = new Map<string, string>(); // invoiceId -> PO number, or "EXCEPTION" when approved without a PO
export const isNoPo = (inv: ArInvoice) => Number(inv.id.slice(4)) % 3 === 0 && !poLinks.has(inv.id);
export const linkedPo = (inv: ArInvoice) => poLinks.get(inv.id);
export function linkPo(invoiceId: string, po: string) {
  poLinks.set(invoiceId, po);
  notifyAr();
}
export interface PoCandidate { po: string; date: string; amount: number; match: "Exact" | "Close" | "Weak"; note: string }
/** Mock PO search: the customer's POs nearest the invoice (same customer, close in value and date). */
export function poCandidates(inv: ArInvoice): PoCandidate[] {
  const n = Number(inv.id.slice(4));
  const d = (days: number) => iso(new Date(Date.parse(inv.invoiceDate) - days * 86400000));
  return [
    { po: `PO-2026-${8000 + n}`, date: d(21), amount: inv.amount, match: "Exact", note: "Same customer, same value, raised 3 weeks before the invoice" },
    { po: `PO-2026-${8300 + n}`, date: d(40), amount: Math.round(inv.amount * 1.06 / 1000) * 1000, match: "Close", note: "Same customer, value 6% higher, possibly a revised PO" },
    { po: `PO-2026-${8600 + n}`, date: d(75), amount: Math.round(inv.amount * 0.55 / 1000) * 1000, match: "Weak", note: "Same customer, covers about half the value" },
  ];
}
export type InvoiceMode = "partial" | "none";
export function getOpenInvoices(mode: InvoiceMode): ArInvoice[] {
  return getInvoices().filter((inv) => {
    if (!isNoPo(inv) || outstandingNow(inv) <= 0) return false;
    const paid = getInvoicePayments(inv.id).length > 0;
    return mode === "partial" ? paid : !paid;
  });
}
export const customerName = (inv: ArInvoice) => getCustomer(inv.customerId)?.name ?? "";

// Row actions (mock): remember which rows were posted/booked.
const done = new Set<string>();
export const isDone = (id: string) => done.has(id);
export function markDone(id: string) {
  done.add(id);
  notifyAr();
}
