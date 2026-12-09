import { CUSTOMERS, iso, today } from "./seed";
import { getInvoices, getCustomer, getInvoicePayments, notifyAr, outstandingNow } from "./arStore";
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

export interface BankRow { id: string; contextId: string; sapDoc: string; ref: string; date: string; description: string; credit: number }
export interface OnAccountRow { id: string; sapDoc: string; date: string; customer: string; gross: number; tds: number; advance: number; net: number }
export interface A26Row { id: string; contextId: string; date: string; ref: string; deductor: string; tan: string; section: string; booked: boolean; bookingDate?: string }
export interface TdsRow { id: string; contextId: string; certNo: string; deductor: string; tan: string; section: string; date: string; paid: number; deducted: number; deposited: number }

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
    bank.push({ id: `BK${i + 1}`, contextId: `CTX-B${String(3000 + i)}`, sapDoc: i % 3 === 0 ? "—" : `SAP-${480000 + i * 7}`, ref: `UTR${String(300000000 + Math.floor(rnd() * 600000000))}`, date: day(age), description: `NEFT CR ${c.name.toUpperCase()}`, credit: amt(20000, 900000) });
  }
  for (let i = 0; i < 16; i++) {
    const age = Math.floor(rnd() * rnd() * 80);
    const c = CUSTOMERS[Math.floor(rnd() * CUSTOMERS.length)];
    const gross = amt(50000, 800000);
    const t = Math.round(gross * 0.02);
    const adv = rnd() < 0.3 ? Math.round(gross * 0.1) : 0;
    onAccount.push({ id: `OA${i + 1}`, sapDoc: `SAP-${510000 + i * 11}`, date: day(age), customer: c.name, gross, tds: t, advance: adv, net: gross - t - adv });
  }
  for (let i = 0; i < 22; i++) {
    const age = Math.floor(rnd() * rnd() * 90);
    const ci = Math.floor(rnd() * CUSTOMERS.length);
    const booked = rnd() < 0.45;
    a26.push({ id: `T${i + 1}`, contextId: `CTX-T${String(5000 + i)}`, date: day(age), ref: `26AS/${2026}/${7000 + i}`, deductor: CUSTOMERS[ci].name, tan: TANS[ci], section: SECTIONS[Math.floor(rnd() * SECTIONS.length)], booked, bookingDate: booked ? day(Math.max(0, age - 3)) : undefined });
  }
  for (let i = 0; i < 18; i++) {
    const age = Math.floor(rnd() * rnd() * 90);
    const ci = Math.floor(rnd() * CUSTOMERS.length);
    const paid = amt(100000, 1200000);
    const deducted = Math.round(paid * 0.02);
    tds.push({ id: `TD${i + 1}`, contextId: `CTX-D${String(6000 + i)}`, certNo: `CERT-${26}${String(40000 + i * 13)}`, deductor: CUSTOMERS[ci].name, tan: TANS[ci], section: SECTIONS[Math.floor(rnd() * SECTIONS.length)], date: day(age), paid, deducted, deposited: rnd() < 0.8 ? deducted : Math.round(deducted * 0.8) });
  }
  return { bank, onAccount, a26, tds };
}
const data = build();
export const getBankRows = () => data.bank;
export const getOnAccountRows = () => data.onAccount;
export const get26asRows = () => data.a26;
export const getTdsRows = () => data.tds;

/** Invoices without a PO link are the invoice-side open items. Deterministic mock: every third invoice has no PO. */
const noPo = (inv: ArInvoice) => Number(inv.id.slice(4)) % 3 === 0;
export type InvoiceMode = "partial" | "none";
export function getOpenInvoices(mode: InvoiceMode): ArInvoice[] {
  return getInvoices().filter((inv) => {
    if (!noPo(inv) || outstandingNow(inv) <= 0) return false;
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
