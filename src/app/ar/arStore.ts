import { CUSTOMERS, SEED_INVOICES, SEED_PAYMENTS, iso, today } from "./seed";
import { getNotDueBuckets, getOverdueBuckets, onBucketsChanged } from "./bucketConfig";
import type { ArCustomer, ArInvoice, ArPayment, BucketSummary, DashboardSummary, Period, PostingStatus } from "./types";

// The UI only talks to these functions. Swap their bodies for DB / SAP calls later.

const addedInvoices: ArInvoice[] = [];
const addedPayments: ArPayment[] = [];
const addedCustomers: ArCustomer[] = [];
let allInvoices: ArInvoice[] = SEED_INVOICES;
let allPayments: ArPayment[] = SEED_PAYMENTS;
let allCustomers: ArCustomer[] = CUSTOMERS;
export const getInvoices = (): ArInvoice[] => allInvoices;
export const getPayments = (): ArPayment[] => allPayments;
export const getCustomers = (): ArCustomer[] => allCustomers;
export const getCustomer = (id: string) => allCustomers.find((c) => c.id === id);

const DAY = 86400000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Indian financial year: April to March. */
export function periodRange(period: Period): { start: string; end: string; label: string } {
  const t = today();
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth();
  if (period === "month") {
    const start = new Date(Date.UTC(y, m, 1));
    const end = new Date(Date.UTC(y, m + 1, 0));
    return {
      start: iso(start),
      end: iso(end),
      label: start.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }),
    };
  }
  const fyStart = m >= 3 ? y : y - 1;
  return { start: `${fyStart}-04-01`, end: `${fyStart + 1}-03-31`, label: `FY ${fyStart}-${String(fyStart + 1).slice(2)}` };
}

/** Amount of an invoice still unpaid on a given date (payments on or before it). */
export function outstandingOn(inv: ArInvoice, date: string): number {
  if (inv.invoiceDate > date) return 0;
  const paid = getPayments()
    .filter((p) => p.invoiceId === inv.id && p.date <= date)
    .reduce((s, p) => s + p.amount, 0);
  return Math.max(0, inv.amount - paid);
}

export const outstandingNow = (inv: ArInvoice) => outstandingOn(inv, iso(today()));

export function getDashboard(period: Period): DashboardSummary {
  const asOn = iso(today());
  const { start, label } = periodRange(period);
  const invoices = getInvoices();
  const payments = getPayments();

  const dayBeforeStart = iso(new Date(Date.parse(start) - DAY));
  const opening = invoices.reduce((s, i) => s + outstandingOn(i, dayBeforeStart), 0);
  const sales = invoices.filter((i) => i.invoiceDate >= start && i.invoiceDate <= asOn).reduce((s, i) => s + i.amount, 0);
  const collected = payments.filter((p) => p.date >= start && p.date <= asOn).reduce((s, p) => s + p.amount, 0);

  const mk = (defs: readonly { id: string; label: string }[]): BucketSummary[] =>
    defs.map((d) => ({ id: d.id, label: d.label, count: 0, value: 0 }));
  const notDueB = mk(getNotDueBuckets());
  const overdueB = mk(getOverdueBuckets());
  let dueToday = { value: 0, count: 0 };
  let outstandingCount = 0;

  for (const inv of invoices) {
    const out = outstandingOn(inv, asOn);
    if (out <= 0) continue;
    outstandingCount++;
    const diff = daysBetween(asOn, inv.dueDate); // >0 not due, 0 today, <0 overdue
    if (diff === 0) {
      dueToday = { value: dueToday.value + out, count: dueToday.count + 1 };
    } else if (diff > 0) {
      const idx = getNotDueBuckets().findIndex((b) => diff >= b.min && diff <= b.max);
      notDueB[idx].value += out;
      notDueB[idx].count++;
    } else {
      const late = -diff;
      const idx = getOverdueBuckets().findIndex((b) => late >= b.min && late <= b.max);
      overdueB[idx].value += out;
      overdueB[idx].count++;
    }
  }

  const sum = (b: BucketSummary[], k: "value" | "count") => b.reduce((s, x) => s + x[k], 0);
  return {
    period,
    periodLabel: label,
    asOn,
    opening,
    sales,
    collected,
    totalOutstanding: opening + sales - collected,
    outstandingCount,
    notDue: { value: sum(notDueB, "value"), count: sum(notDueB, "count"), buckets: notDueB },
    dueToday,
    overdue: { value: sum(overdueB, "value"), count: sum(overdueB, "count"), buckets: overdueB },
  };
}

/** Indian compact currency: 1,23,45,678 -> ₹1.23 Cr */
export function fmtInr(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  return `${sign}₹${abs.toLocaleString("en-IN")}`;
}

export const fmtInrFull = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// ---------- Drill-down (phase 2) ----------

export interface DrillScope {
  id: string; // bucket id, or "nd-all" | "due-today" | "od-all"
  label: string;
  color: string;
}

export function getScope(id: string): { label: string; group: "Not Due" | "Due today" | "Overdue" } | undefined {
  if (id === "nd-all") return { label: "Not Due · all", group: "Not Due" };
  if (id === "due-today") return { label: "Due today", group: "Due today" };
  if (id === "od-all") return { label: "Overdue · all", group: "Overdue" };
  const nd = getNotDueBuckets().find((b) => b.id === id);
  if (nd) return { label: `Not Due · ${nd.label}`, group: "Not Due" };
  const od = getOverdueBuckets().find((b) => b.id === id);
  if (od) return { label: `Overdue · ${od.label}`, group: "Overdue" };
  return undefined;
}

export interface OpenInvoice {
  invoice: ArInvoice;
  customer: ArCustomer;
  outstanding: number;
  /** positive = days overdue, negative = days until due, 0 = due today */
  daysPastDue: number;
}

export const ALL_OPEN_SCOPES = ["od-all", "due-today", "nd-all"] as const;

export function getScopeInvoices(scopeId: string): OpenInvoice[] {
  const asOn = iso(today());
  const out: OpenInvoice[] = [];
  for (const inv of getInvoices()) {
    const outstanding = outstandingOn(inv, asOn);
    if (outstanding <= 0) continue;
    const diff = daysBetween(asOn, inv.dueDate);
    const past = -diff;
    let match = false;
    if (scopeId === "due-today") match = diff === 0;
    else if (scopeId === "nd-all") match = diff > 0;
    else if (scopeId === "od-all") match = diff < 0;
    else {
      const nd = getNotDueBuckets().find((b) => b.id === scopeId);
      const od = getOverdueBuckets().find((b) => b.id === scopeId);
      if (nd) match = diff >= nd.min && diff <= nd.max;
      if (od) match = past >= od.min && past <= od.max;
    }
    if (match) out.push({ invoice: inv, customer: getCustomer(inv.customerId)!, outstanding, daysPastDue: past });
  }
  return out;
}

export interface CustomerRollup {
  customer: ArCustomer;
  count: number;
  value: number;
}

export function rollupByCustomer(items: OpenInvoice[]): CustomerRollup[] {
  const m = new Map<string, CustomerRollup>();
  for (const it of items) {
    const r = m.get(it.customer.id) ?? { customer: it.customer, count: 0, value: 0 };
    r.count++;
    r.value += it.outstanding;
    m.set(it.customer.id, r);
  }
  return [...m.values()].sort((a, b) => b.value - a.value);
}

export const getInvoicePayments = (invoiceId: string) => getPayments().filter((p) => p.invoiceId === invoiceId);

export const fmtDate = (isoDate: string) =>
  new Date(isoDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// ---------- Reconciliation (phase 3) ----------

export interface MatchedRecord {
  id: string;
  kind: "Bank statement" | "Payment advice";
  ref: string;
  date: string;
  amount: number;
}

export interface ArDocument {
  id: string;
  name: string; // full file name, never truncated in the UI
  kind: "Invoice" | "Payment advice" | "Bank statement";
  passwordProtected: boolean;
}

export interface Reconciliation {
  matched: MatchedRecord[];
  matchedTotal: number;
  balance: number; // invoice amount not covered by matched records
  documents: ArDocument[];
  reason?: string; // why it needs attention
  suggestion?: string; // AI next step
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function getReconciliation(inv: ArInvoice): Reconciliation {
  const pays = getInvoicePayments(inv.id).filter((p) => p.kind !== "Credit note");
  const slug = inv.invoiceNo.replace(/[^A-Za-z0-9]/g, "_");
  const matched: MatchedRecord[] = [];
  const documents: ArDocument[] = [
    { id: `${inv.id}-inv`, name: `Invoice_${slug}.pdf`, kind: "Invoice", passwordProtected: false },
  ];
  const h = hash(inv.id);
  const countsAsMatched = inv.recon === "Fully Reconciled" || inv.recon === "Partially Matched";
  // Matched to the SAP invoice and the bank credit, but a later payment advice does not list this invoice.
  const adviceMissing = inv.recon === "Needs Review" && pays.length > 0 && h % 2 === 1;

  pays.forEach((p, i) => {
    if (!adviceMissing) documents.push({ id: `${p.id}-adv`, name: `PaymentAdvice_${slug}_${i + 1}.pdf`, kind: "Payment advice", passwordProtected: false });
    documents.push({ id: `${p.id}-bank`, name: `BankStatement_${p.date}.pdf`, kind: "Bank statement", passwordProtected: !countsAsMatched && h % 2 === 0 });
    if (adviceMissing) {
      matched.push({ id: `${p.id}-b`, kind: "Bank statement", ref: `UTR${String(100000000 + (hash(p.id) % 899999999))}`, date: p.date, amount: p.amount });
    }
    if (countsAsMatched) {
      matched.push({ id: `${p.id}-b`, kind: "Bank statement", ref: `UTR${String(100000000 + (hash(p.id) % 899999999))}`, date: p.date, amount: p.amount });
      matched.push({ id: `${p.id}-a`, kind: "Payment advice", ref: `ADV-${p.id.slice(4)}`, date: p.date, amount: p.amount });
    }
  });

  // Needs Review / Unmatched invoices with no payment can still carry an uploaded, locked statement.
  if (pays.length === 0 && inv.recon === "Needs Review" && h % 2 === 0) {
    documents.push({ id: `${inv.id}-bank`, name: `BankStatement_${inv.dueDate.slice(0, 7)}.pdf`, kind: "Bank statement", passwordProtected: true });
  }

  const matchedTotal = matched.filter((m) => m.kind === "Bank statement").reduce((s, m) => s + m.amount, 0);
  let reason: string | undefined;
  let suggestion: string | undefined;
  if (inv.recon === "Needs Review") {
    if (adviceMissing) {
      reason = "Matched to the SAP invoice and the bank statement, but the payment advice received later does not include this invoice.";
      suggestion = `Ask ${getCustomer(inv.customerId)?.name ?? "the customer"} for a corrected payment advice, or search the AR Inbox for the advice email that lists ${inv.invoiceNo}.`;
    } else if (documents.some((d) => d.passwordProtected)) {
      reason = "Bank statement is password protected, so entries could not be read.";
      suggestion = "Enter the statement password, or request it from the customer. Matching reruns once it is unlocked.";
    } else {
      reason = "Payment advice amount differs from the bank credit.";
      suggestion = `Confirm the short payment with ${getCustomer(inv.customerId)?.name ?? "the customer"} and check for a TDS deduction; if so, add the TDS record to close the gap.`;
    }
  } else if (inv.recon === "Unmatched") {
    reason = "No bank credit or payment advice found for this invoice.";
    suggestion = `Send a payment reminder to ${getCustomer(inv.customerId)?.name ?? "the customer"}, and look in Open Items for an unallocated On Account receipt of ${fmtInrFull(inv.amount)}.`;
  } else if (inv.recon === "Partially Matched") {
    reason = "Only part of the invoice is covered by matched records.";
  }

  return { matched, matchedTotal, balance: Math.max(0, inv.amount - matchedTotal), documents, reason, suggestion };
}

// Password handling for protected statements (mock: any non-empty password unlocks).
const unlocked = new Set<string>();
const requested = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const notifyAr = () => emit();
onBucketsChanged(() => emit());
export const subscribeAr = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const isUnlocked = (docId: string) => unlocked.has(docId);
export const isRequested = (docId: string) => requested.has(docId);
export function unlockDocument(docId: string, password: string): boolean {
  if (!password.trim()) return false;
  unlocked.add(docId);
  emit();
  return true;
}
export function requestPassword(docId: string) {
  requested.add(docId);
  emit();
}
let version = 0;
export const arVersion = () => version;
const bump = () => { version++; };
listeners.add(bump);

// ---------- ERP posting (phase 4) ----------

export interface PostingEvent {
  at: string; // ISO timestamp
  text: string;
}

export interface PostingInfo {
  status: PostingStatus;
  erpDoc?: string;
  postedAmount?: number;
  events: PostingEvent[];
}

const postingOverrides = new Map<string, PostingInfo>();

export function getPosting(inv: ArInvoice): PostingInfo {
  const o = postingOverrides.get(inv.id);
  if (o) return o;
  if (inv.posting === "Posted") {
    const rec = getReconciliation(inv);
    return {
      status: "Posted",
      erpDoc: `SAP-${100000 + (hash(inv.id) % 899999)}`,
      postedAmount: rec.matchedTotal,
      events: [{ at: `${inv.dueDate}T10:00:00`, text: "Posted to ERP" }],
    };
  }
  return { status: inv.posting, events: [] };
}

export function canPost(inv: ArInvoice): { ok: boolean; reason?: string } {
  const info = getPosting(inv);
  if (info.status === "Posted") return { ok: false, reason: "Already posted to ERP." };
  if (inv.recon === "Needs Review") return { ok: false, reason: "Needs Review: resolve the open issue before posting." };
  if (inv.recon === "Unmatched") return { ok: false, reason: "Unmatched: no payment found to post." };
  return { ok: true };
}

export function postToErp(inv: ArInvoice, by = "Alex Johnson") {
  if (!canPost(inv).ok) return;
  const rec = getReconciliation(inv);
  const prev = getPosting(inv);
  const doc = `SAP-${100000 + (hash(inv.id + "post") % 899999)}`;
  postingOverrides.set(inv.id, {
    status: "Posted",
    erpDoc: doc,
    postedAmount: rec.matchedTotal,
    events: [...prev.events, { at: new Date().toISOString(), text: `Posted to ERP as ${doc} by ${by}${rec.balance > 0 ? ` (balance ${fmtInrFull(rec.balance)} left open)` : ""}` }],
  });
  emit();
}

/** A wrong ERP post is undone with a clearing reversal, not a revert. Process to be confirmed with finance. */
export function reverseClearing(inv: ArInvoice, reason: string, by = "Alex Johnson") {
  const prev = getPosting(inv);
  if (prev.status !== "Posted" || !reason.trim()) return;
  const rev = `REV-${100000 + (hash(inv.id + "rev") % 899999)}`;
  reversalLog.push({ invoiceId: inv.id, at: iso(today()), amount: prev.postedAmount ?? 0 });
  postingOverrides.set(inv.id, {
    status: "Ready to Post",
    events: [...prev.events, { at: new Date().toISOString(), text: `Clearing reversal ${rev} posted against ${prev.erpDoc} by ${by}. Reason: ${reason.trim()}` }],
  });
  emit();
}

export function toOpenInvoice(inv: ArInvoice): OpenInvoice {
  return {
    invoice: inv,
    customer: getCustomer(inv.customerId)!,
    outstanding: outstandingNow(inv),
    daysPastDue: -daysBetween(iso(today()), inv.dueDate),
  };
}

// ---------- Flash report (phase 6) ----------

// Clearing reversals, kept as a log so "reversed later" can be computed for any past as-on date.
interface ReversalLog { invoiceId: string; at: string; amount: number }
const reversalLog: ReversalLog[] = [];
let seededReversals = false;
function ensureSeededReversals() {
  if (seededReversals) return;
  seededReversals = true;
  // A few mock reversals in the last days so the column has content in the demo.
  const candidates = getInvoices().filter((i) => i.posting === "Posted").slice(0, 3);
  candidates.forEach((inv, k) => {
    const amt = Math.round(getReconciliation(inv).matchedTotal);
    if (amt > 0) reversalLog.push({ invoiceId: inv.id, at: iso(new Date(today().getTime() - Math.floor(k / 2) * DAY)), amount: amt });
  });
}

export interface FlashRow {
  customer: ArCustomer;
  outstanding: number;
  notDue: number;
  dueToday: number;
  overdueBuckets: number[]; // aligned with getOverdueBuckets()
  overdue: number;
  collectedLater: number;
  reversedLater: number;
}

export interface FlashReport {
  asOn: string;
  rows: FlashRow[];
  totals: FlashRow;
}

/** Frozen position of every customer as on a date, plus what happened after it. */
export function getFlashReport(asOn: string): FlashReport {
  ensureSeededReversals();
  const todayIso = iso(today());
  const map = new Map<string, FlashRow>();
  const blank = (customer: ArCustomer): FlashRow => ({
    customer, outstanding: 0, notDue: 0, dueToday: 0, overdueBuckets: getOverdueBuckets().map(() => 0), overdue: 0, collectedLater: 0, reversedLater: 0,
  });
  const row = (id: string) => {
    let r = map.get(id);
    if (!r) { r = blank(getCustomer(id)!); map.set(id, r); }
    return r;
  };

  for (const inv of getInvoices()) {
    const out = outstandingOn(inv, asOn);
    const r = row(inv.customerId);
    if (out > 0) {
      r.outstanding += out;
      const diff = daysBetween(asOn, inv.dueDate);
      if (diff > 0) r.notDue += out;
      else if (diff === 0) r.dueToday += out;
      else {
        const late = -diff;
        const idx = getOverdueBuckets().findIndex((b) => late >= b.min && late <= b.max);
        r.overdueBuckets[idx] += out;
        r.overdue += out;
      }
      // Collected after the as-on date, against what was open on it.
      r.collectedLater += getPayments().filter((p) => p.invoiceId === inv.id && p.date > asOn && p.date <= todayIso).reduce((s, p) => s + p.amount, 0);
    }
    r.reversedLater += reversalLog.filter((x) => x.invoiceId === inv.id && x.at > asOn).reduce((s, x) => s + x.amount, 0);
  }

  const rows = [...map.values()].filter((r) => r.outstanding > 0 || r.collectedLater > 0 || r.reversedLater > 0).sort((a, b) => b.outstanding - a.outstanding);
  const totals = blank({ id: "total", name: "Total", gstin: "" });
  for (const r of rows) {
    totals.outstanding += r.outstanding; totals.notDue += r.notDue; totals.dueToday += r.dueToday; totals.overdue += r.overdue;
    totals.collectedLater += r.collectedLater; totals.reversedLater += r.reversedLater;
    r.overdueBuckets.forEach((v, i) => (totals.overdueBuckets[i] += v));
  }
  return { asOn, rows, totals };
}

export function flashReportCsv(rep: FlashReport): string {
  const head = ["Customer", "GST No.", "Total Outstanding", "Not Due", "Due Today", ...getOverdueBuckets().map((b) => `Overdue ${b.label}`), "Total Overdue", "Collected Later", "Reversed Later"];
  const line = (r: FlashRow) => [r.customer.name, r.customer.gstin, r.outstanding, r.notDue, r.dueToday, ...r.overdueBuckets, r.overdue, r.collectedLater, r.reversedLater];
  const esc = (v: string | number) => (typeof v === "string" && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v));
  return [head, ...rep.rows.map(line), line(rep.totals)].map((l) => l.map(esc).join(",")).join("\n");
}

// ---------- Customer master, invoice and credit-note forms (phase 7) ----------

export type FormKind = "invoice" | "creditNote" | "customer" | null;
let activeForm: FormKind = null;
export const getActiveForm = () => activeForm;
export function openForm(kind: FormKind) {
  activeForm = kind;
  emit();
}

export interface InvoiceLine { description: string; qty: number; rate: number; gstPct: number }
export const lineTotal = (l: InvoiceLine) => l.qty * l.rate * (1 + l.gstPct / 100);

export function addCustomer(c: { name: string; gstin: string; state: string; termDays: number }): ArCustomer {
  const cust: ArCustomer = {
    id: `C${String(allCustomers.length + 1).padStart(2, "0")}`,
    name: c.name.trim(), gstin: c.gstin.trim().toUpperCase(), state: c.state, termDays: c.termDays, status: "Active", createdAt: iso(today()),
  };
  addedCustomers.push(cust);
  allCustomers = [...CUSTOMERS, ...addedCustomers];
  emit();
  return cust;
}

export function addInvoice(d: { customerId: string; invoiceDate: string; termDays: number; lines: InvoiceLine[] }): ArInvoice {
  const n = SEED_INVOICES.length + addedInvoices.length + 1;
  const amount = Math.round(d.lines.reduce((s, l) => s + lineTotal(l), 0));
  const due = iso(new Date(Date.parse(d.invoiceDate) + d.termDays * DAY));
  const inv: ArInvoice = {
    id: `INV-${String(n).padStart(4, "0")}`,
    invoiceNo: `AR/26-27/${1000 + n}`,
    customerId: d.customerId, invoiceDate: d.invoiceDate, dueDate: due, amount, recon: "Unmatched", posting: "Not Eligible",
  };
  addedInvoices.push(inv);
  allInvoices = [...SEED_INVOICES, ...addedInvoices];
  emit();
  return inv;
}

export function addCreditNote(invoiceId: string, amount: number, reason: string) {
  const n = addedPayments.length + 1;
  addedPayments.push({ id: `CN-${String(n).padStart(4, "0")}`, invoiceId, date: iso(today()), amount, kind: "Credit note", note: reason });
  allPayments = [...SEED_PAYMENTS, ...addedPayments];
  emit();
}

/** Cash from an Open Items receipt cleared against an invoice (mock: it simply becomes a payment on that invoice). */
export function applyReceipt(invoiceId: string, amount: number, note: string) {
  if (amount <= 0) return;
  addedPayments.push({ id: `RC-${String(addedPayments.length + 1).padStart(4, "0")}`, invoiceId, date: iso(today()), amount, kind: "Payment", note });
  allPayments = [...SEED_PAYMENTS, ...addedPayments];
  emit();
}

export const customerOpenInvoices = (customerId: string) =>
  getInvoices().filter((i) => i.customerId === customerId && outstandingNow(i) > 0);
