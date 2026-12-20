import { getCustomer, getInvoices, getPayments, getPosting, getReconciliation, type Reconciliation } from "./arStore";
import { getOnAccountRows, isNoPo, linkedPo } from "./openItems";
import { CUSTOMERS } from "./seed";
import type { ArCustomer, ArInvoice, PostingStatus, ReconStatus } from "./types";

// AR Inbox: the payment-notice emails (remittance advices) that arrived, each reconciled against the invoices it pays.
// Built from the AR payments so the numbers agree with the rest of the module. Mock data, same read-only shape as the store.

export type InboxBucket = "overdue" | "today" | "notdue";

export interface LinkedRecord { label: "Purchase Order" | "Bank Statement Line" | "TDS Certificate" | "Customer Ledger"; ref: string; status: string; tone: "ok" | "warn" | "bad" | "muted"; amount?: number; note: string; date?: string }

export interface InboxLine {
  inv: ArInvoice;
  gross: number;
  tds: number;
  net: number; // settled by this payment
  balance: number; // gross - tds - net
  rec: Reconciliation;
  posting: PostingStatus;
  erpDoc?: string;
  rule: string; // matching rule / reason, shown on the invoice card
  linked: LinkedRecord[];
}

export interface InboxPayment {
  id: string;
  customer: ArCustomer;
  mode: string;
  account: string;
  receivedAt: string; // ISO date-time
  reference: string;
  attachment: { name: string; kb: number };
  total: number;
  lines: InboxLine[];
  matched: number;
  remaining: number;
  status: ReconStatus;
  posted: boolean;
  sapDoc?: string;
  bucket: InboxBucket;
  note: string;
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const MODES = ["RTGS", "NEFT", "UPI", "Cheque"] as const;
const DAY = 86400000;

/** TDS deducted by the customer on a part-payment (mock rule: 2%, on every third partly paid invoice). */
export function tdsFor(inv: ArInvoice, received: number): number {
  const part = received < inv.amount;
  return part && hash(inv.id) % 3 === 0 ? Math.min(Math.round(inv.amount * 0.02), inv.amount - received) : 0;
}

function buildLine(inv: ArInvoice, net: number): InboxLine {
  const rec = getReconciliation(inv);
  const post = getPosting(inv);
  const h = hash(inv.id);
  const gross = inv.amount;
  const part = net < gross;
  const tds = tdsFor(inv, net);
  const hasPo = !isNoPo(inv);
  const poNo = linkedPo(inv);
  const n = Number(inv.id.slice(4));
  const locked = rec.documents.some((d) => d.passwordProtected);
  const adviceMissing = inv.recon === "Needs Review" && !locked && rec.matched.every((m) => m.kind === "Bank statement") && rec.matched.length > 0;

  let rule: string;
  if (inv.recon === "Fully Reconciled") rule = "100% exact match";
  else if (inv.recon === "Partially Matched") rule = `Partial match: ${Math.round((net / gross) * 100)}% of the invoice received`;
  else if (inv.recon === "Needs Review") rule = rec.reason ?? "Needs review";
  else rule = "No match";

  const linked: LinkedRecord[] = [
    hasPo
      ? { label: "Purchase Order", ref: poNo && poNo !== "EXCEPTION" ? poNo : `PO-2026-${8000 + n}`, status: poNo === "EXCEPTION" ? "Approved without PO" : "Approved & fulfilled", tone: "ok", amount: gross, note: `Linked to ${inv.invoiceNo}`, date: inv.invoiceDate }
      : { label: "Purchase Order", ref: "Not linked", status: "No PO found", tone: "warn", note: "Invoice has no purchase order; it also appears under Open Items." },
    {
      label: "Bank Statement Line", ref: `STMT-LINE-${48000 + n}`, amount: net, date: inv.dueDate,
      status: locked ? "Statement locked" : adviceMissing ? "Cleared" : inv.recon === "Needs Review" ? "Amount differs" : "Cleared",
      tone: locked ? "bad" : inv.recon === "Needs Review" && !adviceMissing ? "warn" : "ok",
      note: locked ? "Bank statement is password protected." : "Credit received against this invoice",
    },
    tds > 0
      ? { label: "TDS Certificate", ref: `TDS-DECL-194J-${n}`, status: "Provisioned in ledger", tone: "ok", amount: tds, note: "Form 26AS alignment pending quarterly filing" }
      : { label: "TDS Certificate", ref: "—", status: "Not applicable", tone: "muted", note: "No tax deducted on this receipt" },
    {
      label: "Customer Ledger", ref: `CL-${9000 + n}`, amount: net,
      status: post.status === "Posted" ? `Posted ${post.erpDoc}` : inv.recon === "Fully Reconciled" ? "Ready for clearing" : inv.recon === "Partially Matched" ? "Open balance" : "On hold",
      tone: post.status === "Posted" || inv.recon === "Fully Reconciled" ? "ok" : inv.recon === "Partially Matched" ? "warn" : "bad",
      note: `Customer sub-ledger ${getCustomer(inv.customerId)?.name ?? ""}`,
    },
  ];
  return { inv, gross, tds, net, balance: Math.max(0, gross - tds - net), rec, posting: post.status, erpDoc: post.erpDoc, rule, linked };
}

export function getInboxPayments(): InboxPayment[] {
  const invById = new Map(getInvoices().map((i) => [i.id, i]));
  const groups = new Map<string, { customerId: string; date: string; parts: { inv: ArInvoice; amount: number }[] }>();
  for (const p of getPayments()) {
    if (p.kind === "Credit note") continue;
    const inv = invById.get(p.invoiceId);
    if (!inv) continue;
    const key = `${inv.customerId}|${Math.floor(Date.parse(p.date) / (7 * DAY))}`; // one remittance per customer per week
    const g = groups.get(key) ?? { customerId: inv.customerId, date: p.date, parts: [] };
    if (p.date > g.date) g.date = p.date;
    g.parts.push({ inv, amount: p.amount });
    groups.set(key, g);
  }

  const out: InboxPayment[] = [];
  for (const [key, g] of groups) {
    const customer = getCustomer(g.customerId);
    if (!customer) continue;
    const h = hash(key);
    const lines = g.parts.map((x) => buildLine(x.inv, x.amount));
    const total = lines.reduce((s, l) => s + l.net, 0);
    const matched = lines.filter((l) => l.inv.recon === "Fully Reconciled" || l.inv.recon === "Partially Matched").reduce((s, l) => s + l.net, 0);
    const status: ReconStatus = lines.some((l) => l.inv.recon === "Needs Review") ? "Needs Review" : lines.some((l) => l.inv.recon === "Partially Matched") ? "Partially Matched" : "Fully Reconciled";
    const posted = lines.every((l) => l.posting === "Posted");
    const mode = MODES[h % MODES.length];
    const reference = mode === "UPI" ? `UPI${String(400000000000 + (h % 599999999999))}` : mode === "Cheque" ? `CHQ${String(100000 + (h % 899999))}` : `${mode === "RTGS" ? "CHASH" : "NEFT"}${String(10000000 + (h % 89999999)).padStart(10, "0")}`;
    // bucket: how the payment landed against the due dates of the invoices it pays
    const late = lines.some((l) => g.date > l.inv.dueDate);
    const onDay = lines.some((l) => g.date === l.inv.dueDate);
    const mins = 9 * 60 + (h % (9 * 60));
    const doc = posted ? lines[0].erpDoc : undefined;
    out.push({
      id: `PMT-${String(10000 + (h % 89999))}`,
      customer, mode, account: `A/C **${1000 + (h % 8999)} (Virtual Account)`,
      receivedAt: `${g.date}T${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}:00`,
      reference, attachment: { name: `Remittance_Advice_${reference}.pdf`, kb: 120 + (h % 360) },
      total, lines, matched, remaining: total - matched, status, posted,
      sapDoc: doc ? (lines.length > 1 ? `${doc} +${lines.length - 1}` : doc) : undefined,
      bucket: late ? "overdue" : onDay ? "today" : "notdue",
      note:
        status === "Fully Reconciled"
          ? `Auto-reconciled with ${lines.length} invoice${lines.length === 1 ? "" : "s"} based on the remittance advice and exact settlement amounts.`
          : status === "Partially Matched"
            ? `Reconciled with ${lines.length} invoice${lines.length === 1 ? "" : "s"}; at least one is only partly covered by this receipt.`
            : "Reconciliation paused: at least one invoice needs input before this payment can be cleared.",
    });
  }

  // Receipts with no invoice yet (On Account) arrive as unmatched payment notices.
  for (const r of getOnAccountRows()) {
    const customer = CUSTOMERS.find((c) => c.name === r.customer);
    if (!customer) continue;
    const h = hash(r.id);
    const mins = 9 * 60 + (h % (9 * 60));
    out.push({
      id: `PMT-${String(10000 + (h % 89999))}`,
      customer, mode: MODES[h % MODES.length], account: `A/C **${1000 + (h % 8999)} (Virtual Account)`,
      receivedAt: `${r.date}T${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}:00`,
      reference: `NEFT${String(10000000 + (h % 89999999)).padStart(10, "0")}`,
      attachment: { name: `Remittance_Advice_${r.sapDoc}.pdf`, kb: 120 + (h % 360) },
      total: r.net, lines: [], matched: 0, remaining: r.net, status: "Unmatched", posted: false, bucket: "notdue",
      note: "No open invoice could be matched. The receipt is held On Account until the customer says which invoices it covers.",
    });
  }

  const used = new Set<string>();
  for (const p of out) { while (used.has(p.id)) p.id += "x"; used.add(p.id); } // ids come from a hash; keep them unique
  return out.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

export const getInboxPayment = (id: string) => getInboxPayments().find((p) => p.id === id);

export const fmtReceived = (isoDt: string) => {
  const d = new Date(isoDt);
  const date = d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return { date, time };
};
