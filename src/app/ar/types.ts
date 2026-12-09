// Accounts Receivable domain types (phase 1: mock data only).
// The store in arStore.ts is the single place the UI reads from, so a real
// database / SAP call can replace the seed without UI changes.

export type ReconStatus = "Fully Reconciled" | "Partially Matched" | "Needs Review" | "Unmatched";
export type PostingStatus = "Ready to Post" | "Posted" | "Not Eligible";

export interface ArCustomer {
  id: string;
  name: string;
  gstin: string;
  state?: string;
  termDays?: number;
  status?: "Active" | "Hold" | "Inactive";
  createdAt?: string;
}

export interface ArPayment {
  id: string;
  invoiceId: string;
  date: string; // ISO yyyy-mm-dd
  amount: number;
  kind?: "Payment" | "Credit note";
  note?: string;
}

export interface ArInvoice {
  id: string;
  invoiceNo: string;
  customerId: string;
  invoiceDate: string; // ISO
  dueDate: string; // ISO
  amount: number; // INR, gross invoice value
  recon: ReconStatus;
  posting: PostingStatus;
}

export type Period = "month" | "year";

export interface BucketSummary {
  id: string;
  label: string;
  count: number;
  value: number;
}

export interface DashboardSummary {
  period: Period;
  periodLabel: string;
  asOn: string;
  opening: number;
  sales: number;
  collected: number;
  totalOutstanding: number;
  outstandingCount: number;
  notDue: { value: number; count: number; buckets: BucketSummary[] };
  dueToday: { value: number; count: number };
  overdue: { value: number; count: number; buckets: BucketSummary[] };
}
