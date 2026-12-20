import type { ArCustomer, ArInvoice, ArPayment, PostingStatus, ReconStatus } from "./types";

// Mock data, generated relative to today so the aging buckets always have
// content. Deterministic (seeded) so the screen is stable between reloads
// on the same day.

const DAY = 86400000;
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const today = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
};
const offset = (days: number) => iso(new Date(today().getTime() + days * DAY));

const RAW_CUSTOMERS: ArCustomer[] = [
  { id: "C01", name: "Aster Retail Pvt Ltd", gstin: "33AABCA1234F1Z5" },
  { id: "C02", name: "Bharat Textiles Ltd", gstin: "29AAACB5678K1Z2" },
  { id: "C03", name: "Coromandel Foods", gstin: "33AAFCC9012L1Z8" },
  { id: "C04", name: "Deccan Steel Works", gstin: "36AAGCD3456M1Z1" },
  { id: "C05", name: "Everest Pharma", gstin: "27AAHCE7890N1Z4" },
  { id: "C06", name: "Fortune Logistics", gstin: "24AAICF2345P1Z9" },
  { id: "C07", name: "Gamma Electronics", gstin: "29AAJCG6789Q1Z3" },
  { id: "C08", name: "Horizon Auto Components", gstin: "33AAKCH0123R1Z6" },
  { id: "C09", name: "Indus Chemicals", gstin: "24AALCI4567S1Z0" },
  { id: "C10", name: "Jupiter Packaging", gstin: "27AAMCJ8901T1Z7" },
  { id: "C11", name: "Kaveri Agro Industries", gstin: "29AANCK2345U1Z2" },
  { id: "C12", name: "Lotus Home Care", gstin: "36AAOCL6789V1Z5" },
];

const STATE_BY_CODE: Record<string, string> = { "33": "Tamil Nadu", "29": "Karnataka", "36": "Telangana", "27": "Maharashtra", "24": "Gujarat" };
export const CUSTOMERS: ArCustomer[] = RAW_CUSTOMERS.map((c) => ({ ...c, state: STATE_BY_CODE[c.gstin.slice(0, 2)] ?? "—", termDays: 30, status: "Active" as const }));

let seedState = 20261209;
const rnd = () => {
  seedState = (seedState * 1664525 + 1013904223) % 4294967296;
  return seedState / 4294967296;
};
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];

const TERMS = [30, 45, 60] as const;

function reconFor(paidRatio: number): ReconStatus {
  if (paidRatio >= 1) return rnd() < 0.85 ? "Fully Reconciled" : "Partially Matched";
  const r = rnd();
  if (paidRatio > 0) return r < 0.55 ? "Partially Matched" : r < 0.85 ? "Needs Review" : "Fully Reconciled";
  return r < 0.7 ? "Unmatched" : "Needs Review";
}

function postingFor(recon: ReconStatus): PostingStatus {
  if (recon === "Fully Reconciled") return rnd() < 0.6 ? "Posted" : "Ready to Post";
  if (recon === "Partially Matched") return rnd() < 0.3 ? "Posted" : "Ready to Post";
  return "Not Eligible";
}

function build() {
  const invoices: ArInvoice[] = [];
  const payments: ArPayment[] = [];
  let seq = 1;

  const add = (ageDays: number, termDays: number, paidRatio: number, forced?: ArCustomer) => {
    const n = seq++;
    const id = `INV-${String(n).padStart(4, "0")}`;
    const picked = CUSTOMERS[Math.floor(rnd() * rnd() * CUSTOMERS.length)]; // skewed: top customers carry many invoices
    const customer = forced ?? picked;
    const amount = Math.round((25000 + rnd() * 875000) / 1000) * 1000;
    const invoiceDate = offset(-ageDays);
    const recon = reconFor(paidRatio);
    invoices.push({
      id,
      invoiceNo: `AR/26-27/${String(1000 + n)}`,
      customerId: customer.id,
      invoiceDate,
      dueDate: offset(-ageDays + termDays),
      amount,
      recon,
      posting: postingFor(recon),
    });
    if (paidRatio > 0) {
      const paid = Math.round(amount * paidRatio);
      const payAge = Math.max(0, ageDays - Math.min(ageDays, 8 + Math.floor(rnd() * (termDays + 15))));
      payments.push({ id: `PAY-${String(n).padStart(4, "0")}`, invoiceId: id, date: offset(-payAge), amount: paid });
    }
  };

  // Spread invoices over the last ~13 months.
  for (let i = 0; i < 170; i++) {
    const ageDays = Math.floor(rnd() * rnd() * 400); // skewed to recent
    const term = pick(TERMS);
    const r = rnd();
    const paid = r < 0.42 ? 1 : r < 0.62 ? 0.3 + rnd() * 0.5 : 0;
    add(ageDays, term, paid);
  }
  // Guarantee content in the thin spots: due today, and long overdue.
  [0, 0, 0, 0.5, 0.35, 0, 0.6, 0, 0.4, 0].forEach((p, i) => add([30, 45, 60][i % 3], [30, 45, 60][i % 3], p)); // due today
  [200, 215, 260, 330].forEach((a) => add(a, 45, 0));
  [3, 9, 14].forEach((a) => add(a, 60, 0)); // not yet due
  [1, 5, 12].forEach((a) => add(a, 90, 0)); // long terms: due in 60+ days

  // Three high-volume customers carry 6+ invoices in the common buckets, so "Show all" has something to show.
  [CUSTOMERS[0], CUSTOMERS[1], CUSTOMERS[2]].forEach((c, ci) => {
    [34, 38, 42, 46, 50, 54, 58, 62].forEach((a, i) => add(a + ci, 30, i % 4 === 3 ? 0.4 : 0, c)); // overdue 1–30 days
    [66, 71, 76, 81, 86, 90, 95].forEach((a, i) => add(a + ci, 30, i % 3 === 2 ? 0.5 : 0, c)); // overdue 31–60 days
    [2, 6, 10, 14, 18, 22, 26].forEach((a, i) => add(a + ci, 30, i % 4 === 3 ? 0.4 : 0, c)); // not due, 1–30 days
  });

  return { invoices, payments };
}

const built = build();
export const SEED_INVOICES = built.invoices;
export const SEED_PAYMENTS = built.payments;
