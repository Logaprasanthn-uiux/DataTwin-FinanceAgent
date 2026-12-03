export type RfqStatus =
  | "Draft"
  | "Active"
  | "Awaiting Quotes"
  | "Quotes Received"
  | "Completed";

export const RFQ_STATUSES: RfqStatus[] = [
  "Draft",
  "Active",
  "Awaiting Quotes",
  "Quotes Received",
  "Completed",
];

/** A single quotable specification. Group names are only for display. */
export interface RfqSpec {
  id: string;
  name: string;
  value: string;
}

export interface RfqSpecGroup {
  id: string;
  name: string;
  specs: RfqSpec[];
}

export interface RfqItem {
  id: string; // line id within the RFQ
  itemId: string; // id of the record in the Item master (e.g. EX-880005)
  name: string;
  quantity: number;
  unit: string;
  specGroups: RfqSpecGroup[];
}

export type SpecMatch = "match" | "partial" | "deviation";

export interface QuotedSpec {
  specId: string;
  value: string; // what the vendor proposes
  match: SpecMatch; // how it compares with the requested value
  remark?: string;
}

export interface QuotedLine {
  rfqItemId: string; // RfqItem.id
  unitPrice: number;
  gstRate: number; // percent
  specs: QuotedSpec[];
}

export interface Quotation {
  id: string;
  rfqId: string;
  vendorId: string;
  submittedDate: string; // YYYY-MM-DD
  lines: QuotedLine[];
  deliveryDays: number;
  paymentTerms: string;
  warranty: string;
  remarks: string;
  approval?: { approvedAt: string; approvedBy: string };
  poId?: string; // purchase order raised from this quotation
}

export type RfqActor = "user" | "agent";

export interface RfqLogEntry {
  at: string; // ISO timestamp
  actor: RfqActor;
  action: string;
  detail?: string;
}

export interface Rfq {
  id: string;
  title: string;
  description: string;
  referenceNo: string;
  company: string;
  createdDate: string; // YYYY-MM-DD
  closingDate: string;
  deliveryLocation: string;
  expectedDeliveryDate: string;
  currency: string;
  paymentTerms: string;
  terms: string;
  otherRequirements: string;
  status: RfqStatus;
  items: RfqItem[];
  vendorIds: string[];
  quotations: Quotation[];
  poId?: string; // purchase order raised from the approved quotation
  createdBy: string;
  log: RfqLogEntry[];
}

export type RfqResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export const COMPANIES = ["Acme Corp", "Globex Ltd", "Initech Inc"];
export const CURRENCIES = ["INR", "USD", "EUR"];
export const PAYMENT_TERMS = ["Net 15", "Net 30", "Net 45", "Net 60", "Advance 50%, balance on delivery"];
export const UNITS = ["Nos", "Box", "Pack", "Set", "Kg", "Ltr", "Ream"];
