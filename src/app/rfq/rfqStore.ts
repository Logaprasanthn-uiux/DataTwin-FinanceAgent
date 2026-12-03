import { useSyncExternalStore } from "react";
import { createPoFromQuotation } from "./poRegistry";
import { getCatalogItem, getCatalogVendor, buildSpecGroups, newSpecId, newGroupId } from "./catalog";
import { buildSeedRfqs, isoDate } from "./seed";
import { COMPANIES, type Rfq, type RfqActor, type RfqItem, type RfqResult, type RfqStatus } from "./types";

/**
 * Single source of truth for RFQs. The UI and (in a later phase) the AI agent
 * both call these functions, so business rules live here and nowhere else.
 * State is in-memory only and resets on refresh.
 */

// Seeded RFQs that already have an approved vendor also have their purchase order.
let state: Rfq[] = buildSeedRfqs().map((r) => {
  const q = r.quotations.find((x) => x.approval);
  if (!q) return r;
  const po = createPoFromQuotation(r, q);
  return { ...r, poId: po.id, quotations: r.quotations.map((x) => (x.id === q.id ? { ...x, poId: po.id } : x)) };
});
let counter = state.length;
let lineCounter = 1000;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function setState(next: Rfq[]) {
  state = next;
  emit();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getRfqs(): Rfq[] {
  return state;
}

export function getRfq(id: string): Rfq | undefined {
  return state.find((r) => r.id === id);
}

export function useRfqs(): Rfq[] {
  return useSyncExternalStore(subscribe, getRfqs, getRfqs);
}

export function useRfq(id: string | null | undefined): Rfq | undefined {
  const all = useRfqs();
  return id ? all.find((r) => r.id === id) : undefined;
}

// ── Active company (header-level context, shared by the list, wizard and agent) ──
let activeCompany = COMPANIES[0];

export function getActiveCompany(): string {
  return activeCompany;
}
export function setActiveCompany(name: string) {
  if (!COMPANIES.includes(name) || name === activeCompany) return;
  activeCompany = name;
  emit();
}
export function useActiveCompany(): string {
  return useSyncExternalStore(subscribe, getActiveCompany, getActiveCompany);
}

// ── UI focus & navigation (lets the agent know / change what the user is viewing) ──
export interface NavRequest {
  seq: number;
  rfqId: string | null;
  view: "list" | "detail" | "wizard";
  tab?: "Vendor Responses" | "Comparative View";
}

let focusRfqId: string | null = null;
let navRequest: NavRequest = { seq: 0, rfqId: null, view: "list" };

/** The RFQ the user currently has open in the UI (null on the list). */
export function setFocus(id: string | null) {
  focusRfqId = id;
}
export function getFocus(): string | null {
  return focusRfqId;
}

export function requestNav(req: Omit<NavRequest, "seq">) {
  navRequest = { ...req, seq: navRequest.seq + 1 };
  emit();
}
export function getNavRequest(): NavRequest {
  return navRequest;
}
export function useNavRequest(): NavRequest {
  return useSyncExternalStore(subscribe, getNavRequest, getNavRequest);
}

// ── Helpers ────────────────────────────────────────────────────────────────
const ok = <T,>(data: T): RfqResult<T> => ({ ok: true, data });
const fail = (error: string): RfqResult<never> => ({ ok: false, error });

export function isLocked(rfq: Pick<Rfq, "status">): boolean {
  return rfq.status !== "Draft";
}

function mutate(
  id: string,
  actor: RfqActor,
  action: string,
  detail: string | undefined,
  fn: (rfq: Rfq) => Rfq | string,
): RfqResult<Rfq> {
  const rfq = getRfq(id);
  if (!rfq) return fail(`RFQ ${id} was not found.`);
  if (isLocked(rfq)) {
    return fail(`${rfq.id} is ${rfq.status} and locked. Only draft RFQs can be edited.`);
  }
  const out = fn(rfq);
  if (typeof out === "string") return fail(out);
  const next: Rfq = {
    ...out,
    log: [...out.log, { at: new Date().toISOString(), actor, action, detail }],
  };
  setState(state.map((r) => (r.id === id ? next : r)));
  return ok(next);
}

// ── Create / delete ────────────────────────────────────────────────────────
export function createRfq(init: Partial<Rfq> = {}, actor: RfqActor = "user"): Rfq {
  counter += 1;
  const id = `RFQ-2026-${String(counter).padStart(4, "0")}`;
  const rfq: Rfq = {
    id,
    title: "",
    description: "",
    referenceNo: "",
    company: "",
    createdDate: isoDate(0),
    closingDate: "",
    deliveryLocation: "",
    expectedDeliveryDate: "",
    currency: "INR",
    paymentTerms: "Net 30",
    terms: "",
    otherRequirements: "",
    status: "Draft",
    items: [],
    vendorIds: [],
    quotations: [],
    createdBy: "Alex Johnson",
    ...init,
    log: [{ at: new Date().toISOString(), actor, action: "RFQ draft created" }],
  };
  setState([rfq, ...state]);
  return rfq;
}

/** True if a draft has nothing worth keeping (used when a user abandons the wizard). */
export function isBlankDraft(rfq: Rfq): boolean {
  return (
    rfq.status === "Draft" &&
    !rfq.title && !rfq.description && !rfq.company &&
    rfq.items.length === 0 && rfq.vendorIds.length === 0
  );
}

export function deleteDraft(id: string): RfqResult {
  const rfq = getRfq(id);
  if (!rfq) return fail(`RFQ ${id} was not found.`);
  if (isLocked(rfq)) return fail(`${id} is ${rfq.status} and cannot be deleted.`);
  setState(state.filter((r) => r.id !== id));
  return ok(undefined);
}

// ── Draft edits ────────────────────────────────────────────────────────────
type DetailsPatch = Partial<
  Pick<
    Rfq,
    | "title" | "description" | "referenceNo" | "company" | "closingDate"
    | "deliveryLocation" | "expectedDeliveryDate" | "currency" | "paymentTerms"
    | "terms" | "otherRequirements"
  >
>;

export function updateDetails(id: string, patch: DetailsPatch, actor: RfqActor = "user") {
  const keys = Object.keys(patch).join(", ");
  return mutate(id, actor, "Details updated", keys, (r) => ({ ...r, ...patch }));
}

export function addItem(id: string, itemId: string, quantity = 1, actor: RfqActor = "user") {
  const cat = getCatalogItem(itemId);
  if (!cat) return fail(`Item ${itemId} does not exist in the item master.`);
  if (!Number.isFinite(quantity) || quantity <= 0) return fail("Quantity must be greater than zero.");
  return mutate(id, actor, "Item added", `${cat.name} × ${quantity}`, (r) => {
    if (r.items.some((i) => i.itemId === itemId)) return `${cat.name} is already on this RFQ.`;
    const line: RfqItem = {
      id: `line-${++lineCounter}`,
      itemId,
      name: cat.name,
      quantity,
      unit: "Nos",
      specGroups: buildSpecGroups(itemId),
    };
    return { ...r, items: [...r.items, line] };
  });
}

export function removeItem(id: string, lineId: string, actor: RfqActor = "user") {
  return mutate(id, actor, "Item removed", lineId, (r) => {
    const line = r.items.find((i) => i.id === lineId);
    if (!line) return "That item is not on this RFQ.";
    return { ...r, items: r.items.filter((i) => i.id !== lineId) };
  });
}

export function updateItem(
  id: string,
  lineId: string,
  patch: { quantity?: number; unit?: string },
  actor: RfqActor = "user",
) {
  if (patch.quantity !== undefined && (!Number.isFinite(patch.quantity) || patch.quantity <= 0)) {
    return fail("Quantity must be greater than zero.");
  }
  return mutate(id, actor, "Item updated", JSON.stringify(patch), (r) => {
    if (!r.items.some((i) => i.id === lineId)) return "That item is not on this RFQ.";
    return { ...r, items: r.items.map((i) => (i.id === lineId ? { ...i, ...patch } : i)) };
  });
}

export function setSpecValue(
  id: string,
  lineId: string,
  specId: string,
  value: string,
  actor: RfqActor = "user",
) {
  return mutate(id, actor, "Specification updated", undefined, (r) => {
    const line = r.items.find((i) => i.id === lineId);
    if (!line) return "That item is not on this RFQ.";
    if (!line.specGroups.some((g) => g.specs.some((s) => s.id === specId))) return "Specification not found.";
    return {
      ...r,
      items: r.items.map((i) =>
        i.id !== lineId
          ? i
          : {
              ...i,
              specGroups: i.specGroups.map((g) => ({
                ...g,
                specs: g.specs.map((s) => (s.id === specId ? { ...s, value } : s)),
              })),
            },
      ),
    };
  });
}

/** Adds a custom (or AI-suggested) specification to an item. Creates the group if needed. */
export function addSpec(
  id: string,
  lineId: string,
  groupName: string,
  name: string,
  value = "",
  actor: RfqActor = "user",
) {
  const clean = name.trim();
  if (!clean) return fail("Enter a specification name.");
  return mutate(id, actor, "Specification added", clean, (r) => {
    const line = r.items.find((i) => i.id === lineId);
    if (!line) return "That item is not on this RFQ.";
    if (line.specGroups.some((g) => g.specs.some((s) => s.name.trim().toLowerCase() === clean.toLowerCase()))) {
      return `${clean} is already a specification on ${line.name}.`;
    }
    const gname = groupName.trim() || "Additional";
    const spec = { id: newSpecId(), name: clean, value };
    const exists = line.specGroups.some((g) => g.name === gname);
    const groups = exists
      ? line.specGroups.map((g) => (g.name === gname ? { ...g, specs: [...g.specs, spec] } : g))
      : [...line.specGroups, { id: newGroupId(), name: gname, specs: [spec] }];
    return { ...r, items: r.items.map((i) => (i.id === lineId ? { ...i, specGroups: groups } : i)) };
  });
}

/** Removes a specification; empty groups disappear with it. */
export function removeSpec(id: string, lineId: string, specId: string, actor: RfqActor = "user") {
  return mutate(id, actor, "Specification removed", undefined, (r) => {
    const line = r.items.find((i) => i.id === lineId);
    if (!line) return "That item is not on this RFQ.";
    if (!line.specGroups.some((g) => g.specs.some((s) => s.id === specId))) return "Specification not found.";
    const groups = line.specGroups
      .map((g) => ({ ...g, specs: g.specs.filter((s) => s.id !== specId) }))
      .filter((g) => g.specs.length > 0);
    return { ...r, items: r.items.map((i) => (i.id === lineId ? { ...i, specGroups: groups } : i)) };
  });
}

export function setVendors(id: string, vendorIds: string[], actor: RfqActor = "user") {
  for (const v of vendorIds) {
    const vendor = getCatalogVendor(v);
    if (!vendor) return fail(`Vendor ${v} does not exist.`);
    if (vendor.status !== "Active") return fail(`${vendor.name} is ${vendor.status} and cannot receive RFQs.`);
  }
  return mutate(id, actor, "Vendors updated", `${vendorIds.length} selected`, (r) => ({
    ...r,
    vendorIds: [...new Set(vendorIds)],
  }));
}

// ── Validation & lifecycle ─────────────────────────────────────────────────
export function specProgress(item: RfqItem): { filled: number; total: number } {
  const all = item.specGroups.flatMap((g) => g.specs);
  return { filled: all.filter((s) => s.value.trim()).length, total: all.length };
}

/** Everything that must be fixed before an RFQ can be sent. */
export function validateForSend(rfq: Rfq): string[] {
  const issues: string[] = [];
  if (!rfq.company) issues.push("Select a company.");
  if (!rfq.title.trim()) issues.push("Add an RFQ title.");
  if (!rfq.closingDate) issues.push("Set a closing date.");
  else if (rfq.closingDate < isoDate(0)) issues.push("Closing date cannot be in the past.");
  if (!rfq.expectedDeliveryDate) issues.push("Set an expected delivery date.");
  if (!rfq.deliveryLocation.trim()) issues.push("Add a delivery location.");
  if (rfq.items.length === 0) issues.push("Add at least one item.");
  if (rfq.vendorIds.length === 0) issues.push("Select at least one vendor.");
  return issues;
}

/** Non-blocking notes shown before sending (e.g. incomplete specifications). */
export function warningsForSend(rfq: Rfq): string[] {
  return rfq.items.flatMap((i) => {
    const p = specProgress(i);
    return p.filled < p.total ? [`${i.name}: ${p.total - p.filled} of ${p.total} specifications are blank.`] : [];
  });
}

/** Sends the RFQ. Callers must have obtained explicit user confirmation first. */
export function sendRfq(id: string, actor: RfqActor = "user"): RfqResult<Rfq> {
  const rfq = getRfq(id);
  if (!rfq) return fail(`RFQ ${id} was not found.`);
  if (isLocked(rfq)) return fail(`${id} has already been sent.`);
  const issues = validateForSend(rfq);
  if (issues.length) return fail(`Cannot send ${id}: ${issues[0]}`);
  const next: Rfq = {
    ...rfq,
    status: "Active" as RfqStatus,
    log: [
      ...rfq.log,
      { at: new Date().toISOString(), actor, action: "RFQ sent to vendors", detail: `${rfq.vendorIds.length} vendors` },
    ],
  };
  setState(state.map((r) => (r.id === id ? next : r)));
  return ok(next);
}

// ── Quotation decisions (allowed once an RFQ is sent) ─────────────────────
function updateSent(
  id: string,
  actor: RfqActor,
  action: string,
  detail: string | undefined,
  fn: (rfq: Rfq) => Rfq | string,
): RfqResult<Rfq> {
  const rfq = getRfq(id);
  if (!rfq) return fail(`RFQ ${id} was not found.`);
  if (rfq.status === "Draft") return fail(`${id} has not been sent yet.`);
  if (rfq.status === "Completed") return fail(`${id} is completed; its decisions are final.`);
  const out = fn(rfq);
  if (typeof out === "string") return fail(out);
  const next: Rfq = { ...out, log: [...out.log, { at: new Date().toISOString(), actor, action, detail }] };
  setState(state.map((r) => (r.id === id ? next : r)));
  return ok(next);
}

/** Approves ONE vendor quotation. Other quotations are untouched. Needs prior user confirmation. */
export function approveQuotation(
  rfqId: string,
  quotationId: string,
  actor: RfqActor = "user",
): RfqResult<{ poId: string }> {
  const q0 = getRfq(rfqId)?.quotations.find((x) => x.id === quotationId);
  const vendor = q0 ? getCatalogVendor(q0.vendorId)?.name ?? q0.vendorId : quotationId;
  const res = updateSent(rfqId, actor, "Vendor quotation approved", vendor, (r) => {
    const q = r.quotations.find((x) => x.id === quotationId);
    if (!q) return "Quotation not found on this RFQ.";
    if (r.poId) return `${r.id} already has purchase order ${r.poId}.`;
    if (q.approval) return "This quotation is already approved.";
    return {
      ...r,
      quotations: r.quotations.map((x) =>
        x.id === quotationId ? { ...x, approval: { approvedAt: isoDate(0), approvedBy: r.createdBy } } : x,
      ),
    };
  });
  if (res.ok === false) return res;
  const rfq = getRfq(rfqId);
  const quote = rfq?.quotations.find((x) => x.id === quotationId);
  if (!rfq || !quote) return fail("Quotation not found on this RFQ.");
  const po = createPoFromQuotation(rfq, quote);
  updateSent(rfqId, actor, "Purchase order created", `${po.id} · ${vendor}`, (r) => ({
    ...r,
    poId: po.id,
    quotations: r.quotations.map((x) => (x.id === quotationId ? { ...x, poId: po.id } : x)),
  }));
  return ok({ poId: po.id });
}

// ── Dashboard figures ──────────────────────────────────────────────────────
export function isClosingSoon(rfq: Rfq, days = 7): boolean {
  if (rfq.status === "Draft" || rfq.status === "Completed" || !rfq.closingDate) return false;
  return rfq.closingDate >= isoDate(0) && rfq.closingDate <= isoDate(days);
}

export function getDashboardCounts(rfqs: Rfq[]) {
  const open = rfqs.filter((r) => r.status !== "Draft" && r.status !== "Completed");
  return {
    active: open.length,
    awaitingQuotes: rfqs.filter((r) => r.status === "Awaiting Quotes").length,
    quotesReceived: rfqs.filter((r) => r.status === "Quotes Received").length,
    closingSoon: rfqs.filter((r) => isClosingSoon(r)).length,
  };
}

export function formatDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
