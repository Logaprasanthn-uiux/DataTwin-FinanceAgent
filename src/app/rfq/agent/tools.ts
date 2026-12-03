import { getCatalogItem, getCatalogItems, getCatalogVendor, getCatalogVendors } from "../catalog";
import { evaluateQuotations } from "../evaluation";
import { formatMoney, quotationTotals } from "../quotes";
import * as store from "../rfqStore";
import type { Quotation, Rfq, RfqItem } from "../types";
import type { PendingAction } from "./session";
import { logAction } from "./session";
import type { AgentCard, ToolResult } from "./types";

/**
 * Structured tools the agent may call. Every tool goes through rfqStore, so the
 * same validation and lock rules apply as in the UI. The declarations in
 * TOOL_DEFS are what a real model (Gemini function calling) would be given.
 */
export interface ToolDef {
  name: string;
  description: string;
  consequential?: boolean;
  parameters: Record<string, string>;
}

export const TOOL_DEFS: ToolDef[] = [
  { name: "create_rfq", description: "Create a new draft RFQ.", parameters: { company: "string", title: "string?", description: "string?" } },
  { name: "get_rfq", description: "Read one RFQ.", parameters: { rfqId: "string" } },
  { name: "list_rfqs", description: "List RFQs, optionally by status.", parameters: { status: "string?" } },
  { name: "update_rfq_details", description: "Update draft header fields (title, dates, terms, location, currency).", parameters: { rfqId: "string", patch: "object" } },
  { name: "add_item", description: "Add an item-master product with a quantity to a draft.", parameters: { rfqId: "string", itemId: "string", quantity: "number" } },
  { name: "remove_item", description: "Remove an item from a draft.", parameters: { rfqId: "string", item: "string" } },
  { name: "update_item_quantity", description: "Change an item's quantity on a draft.", parameters: { rfqId: "string", item: "string", quantity: "number" } },
  { name: "update_specification", description: "Set a specification value for an item on a draft.", parameters: { rfqId: "string", item: "string", spec: "string", value: "string" } },
  { name: "fill_standard_specs", description: "Fill blank specifications of a draft with standard catalogue values.", parameters: { rfqId: "string" } },
  { name: "set_vendors", description: "Add or remove vendors on a draft.", parameters: { rfqId: "string", add: "string[]?", remove: "string[]?" } },
  { name: "review_rfq", description: "Build a structured RFQ preview with validation.", parameters: { rfqId: "string" } },
  { name: "save_rfq", description: "Confirm the draft is saved.", parameters: { rfqId: "string" } },
  { name: "compare_quotations", description: "Compare received quotations (shortlist first).", parameters: { rfqId: "string" } },
  { name: "explain_shortlist", description: "Explain why vendors were shortlisted.", parameters: { rfqId: "string", vendor: "string?" } },
  { name: "send_rfq", description: "Send a draft RFQ to vendors.", consequential: true, parameters: { rfqId: "string", confirmed: "boolean" } },
  { name: "approve_quotation", description: "Approve one vendor's quotation.", consequential: true, parameters: { rfqId: "string", vendor: "string", confirmed: "boolean" } },
];

const fail = (message: string, rfqId?: string): ToolResult => ({ ok: false, message, rfqId });

function norm(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function tokens(s: string): string[] {
  return norm(s).split(" ").filter((t) => t.length > 1).map((t) => t.replace(/s$/, ""));
}

export function findLine(rfq: Rfq, ref: string): RfqItem | undefined {
  const n = norm(ref);
  const direct = rfq.items.find((i) => i.id === ref || i.itemId === ref.toUpperCase() || norm(i.name) === n);
  if (direct) return direct;
  const toks = tokens(ref);
  let best: { item: RfqItem; score: number } | undefined;
  for (const item of rfq.items) {
    const nameToks = tokens(item.name);
    const score = toks.filter((t) => nameToks.includes(t)).length;
    if (score > 0 && (!best || score > best.score)) best = { item, score };
  }
  return best?.item;
}

function findSpec(item: RfqItem, name: string) {
  const toks = tokens(name);
  let best: { id: string; label: string; score: number } | undefined;
  for (const g of item.specGroups) {
    for (const s of g.specs) {
      const st = tokens(s.name);
      const score = toks.filter((t) => st.includes(t)).length / Math.max(st.length, 1) + (norm(s.name) === norm(name) ? 2 : 0);
      if (score > 0 && (!best || score > best.score)) best = { id: s.id, label: s.name, score };
    }
  }
  return best;
}

export function findVendorId(ref: string): string | undefined {
  const n = norm(ref);
  const all = getCatalogVendors();
  return (
    all.find((v) => v.id.toLowerCase() === n.replace(" ", "-") || v.id.toLowerCase() === ref.toLowerCase())?.id ??
    all.find((v) => norm(v.name) === n)?.id ??
    all.find((v) => n.includes(norm(v.name)) || norm(v.name).includes(n))?.id
  );
}

function findQuotation(rfq: Rfq, ref: string): Quotation | undefined {
  const evaluation = evaluateQuotations(rfq);
  const n = norm(ref);
  if (/\b(top|best|first|highest|#?1)\b/.test(n) && !/vendor [a-z]/.test(n)) {
    const id = evaluation.ranking[0];
    return rfq.quotations.find((q) => q.id === id);
  }
  const byId = rfq.quotations.find((q) => q.id.toLowerCase() === ref.toLowerCase());
  if (byId) return byId;
  const vid = findVendorId(ref);
  return vid ? rfq.quotations.find((q) => q.vendorId === vid) : undefined;
}

function mustGet(rfqId: string): Rfq | ToolResult {
  const rfq = store.getRfq(rfqId);
  return rfq ?? fail(`I couldn't find ${rfqId}.`);
}
const isFail = (x: Rfq | ToolResult): x is ToolResult => "ok" in x;

function record(tool: string, r: ToolResult): ToolResult {
  logAction({ tool, rfqId: r.rfqId, ok: r.ok, summary: r.message });
  return r;
}

type Args = Record<string, any>;

export function executeTool(name: string, args: Args): ToolResult {
  switch (name) {
    // ── Read ─────────────────────────────────────────────
    case "get_rfq":
    case "review_rfq": {
      const rfq = mustGet(args.rfqId);
      if (isFail(rfq)) return rfq;
      const issues = store.validateForSend(rfq);
      const status = store.isLocked(rfq) ? ` It has been sent (${rfq.status}) and is locked.` : issues.length ? ` ${issues.length} item(s) still need attention before it can be sent.` : " It is ready to send.";
      return { ok: true, rfqId: rfq.id, message: `Here is ${rfq.id} as it stands now.${status}`, card: { kind: "rfq_preview", rfqId: rfq.id } };
    }
    case "list_rfqs": {
      let list = store.getRfqs().filter((r) => r.company === store.getActiveCompany());
      if (args.status) list = list.filter((r) => r.status.toLowerCase() === String(args.status).toLowerCase());
      if (list.length === 0) return { ok: true, message: `There are no RFQs matching that for ${store.getActiveCompany()}.` };
      return { ok: true, message: `I found ${list.length} RFQ(s) for ${store.getActiveCompany()}.`, card: { kind: "rfq_list", rfqIds: list.slice(0, 8).map((r) => r.id) } };
    }

    // ── Draft authoring ──────────────────────────────────
    case "create_rfq": {
      const rfq = store.createRfq({ company: args.company ?? "", title: args.title ?? "", description: args.description ?? "" }, "agent");
      return record(name, { ok: true, rfqId: rfq.id, message: `Created draft ${rfq.id}${rfq.company ? ` for ${rfq.company}` : ""}.` });
    }
    case "update_rfq_details": {
      const res = store.updateDetails(args.rfqId, args.patch, "agent");
      return record(name, res.ok === false ? fail(res.error, args.rfqId) : { ok: true, rfqId: args.rfqId, message: `Updated ${Object.keys(args.patch).map(prettyField).join(", ")}.` });
    }
    case "add_item": {
      const cat = getCatalogItem(args.itemId);
      if (cat && cat.status !== "Active") return record(name, fail(`${cat.name} is ${cat.status} in the item master, so it can't be added to an RFQ.`, args.rfqId));
      const res = store.addItem(args.rfqId, args.itemId, args.quantity, "agent");
      return record(name, res.ok === false ? fail(res.error, args.rfqId) : { ok: true, rfqId: args.rfqId, message: `Added ${cat?.name} × ${args.quantity}.` });
    }
    case "remove_item": {
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      const line = findLine(rfq, args.item);
      if (!line) return record(name, fail(`I couldn't find "${args.item}" on ${rfq.id}.`, rfq.id));
      const res = store.removeItem(rfq.id, line.id, "agent");
      return record(name, res.ok === false ? fail(res.error, rfq.id) : { ok: true, rfqId: rfq.id, message: `Removed ${line.name}.` });
    }
    case "update_item_quantity": {
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      const line = findLine(rfq, args.item);
      if (!line) return record(name, fail(`I couldn't find "${args.item}" on ${rfq.id}.`, rfq.id));
      const res = store.updateItem(rfq.id, line.id, { quantity: args.quantity }, "agent");
      return record(name, res.ok === false ? fail(res.error, rfq.id) : { ok: true, rfqId: rfq.id, message: `${line.name}: quantity ${line.quantity} → ${args.quantity}.` });
    }
    case "update_specification": {
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      const line = findLine(rfq, args.item);
      if (!line) return record(name, fail(`I couldn't find "${args.item}" on ${rfq.id}.`, rfq.id));
      const spec = findSpec(line, args.spec);
      if (!spec) return record(name, fail(`${line.name} has no specification matching "${args.spec}".`, rfq.id));
      const res = store.setSpecValue(rfq.id, line.id, spec.id, args.value, "agent");
      return record(name, res.ok === false ? fail(res.error, rfq.id) : { ok: true, rfqId: rfq.id, message: `${line.name} · ${spec.label} = ${args.value}.` });
    }
    case "set_vendors": {
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      const add: string[] = (args.add ?? []).map((v: string) => findVendorId(v)).filter(Boolean);
      const remove: string[] = (args.remove ?? []).map((v: string) => findVendorId(v)).filter(Boolean);
      const next = [...new Set([...rfq.vendorIds, ...add])].filter((v) => !remove.includes(v));
      const res = store.setVendors(rfq.id, next, "agent");
      const names = (ids: string[]) => ids.map((v) => getCatalogVendor(v)?.name ?? v).join(", ");
      const parts = [add.length ? `added ${names(add)}` : "", remove.length ? `removed ${names(remove)}` : ""].filter(Boolean);
      return record(name, res.ok === false ? fail(res.error, rfq.id) : { ok: true, rfqId: rfq.id, message: `Vendors updated — ${parts.join("; ") || "no change"} (${next.length} selected).` });
    }
    case "fill_standard_specs": {
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      let n = 0;
      for (const line of rfq.items) {
        for (const g of line.specGroups) {
          for (const sp of g.specs) {
            if (sp.value.trim()) continue;
            const r = store.setSpecValue(rfq.id, line.id, sp.id, standardValue(sp.name), "agent");
            if (r.ok === false) return record(name, fail(r.error, rfq.id));
            n++;
          }
        }
      }
      return record(name, { ok: true, rfqId: rfq.id, message: n ? `Filled ${n} blank specification(s) with standard catalogue values.` : "There were no blank specifications." });
    }
    case "save_rfq": {
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      if (store.isLocked(rfq)) return fail(`${rfq.id} has been sent and is locked.`, rfq.id);
      return record(name, { ok: true, rfqId: rfq.id, message: `${rfq.id} is saved as a draft. You can find it on the RFQ dashboard.`, card: { kind: "rfq_preview", rfqId: rfq.id } });
    }

    // ── Quotations ───────────────────────────────────────
    case "compare_quotations": {
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      if (rfq.quotations.length === 0) return fail(`${rfq.id} has no quotations yet.`, rfq.id);
      const ev = evaluateQuotations(rfq);
      return { ok: true, rfqId: rfq.id, message: `${ev.recommendation} (Mock rule-based evaluation, not Gemini.)`, card: { kind: "comparison", rfqId: rfq.id } };
    }
    case "explain_shortlist": {
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      if (rfq.quotations.length === 0) return fail(`${rfq.id} has no quotations yet.`, rfq.id);
      const q = args.vendor ? findQuotation(rfq, args.vendor) : undefined;
      if (args.vendor && !q) return fail(`${rfq.id} has no quotation from "${args.vendor}".`, rfq.id);
      return { ok: true, rfqId: rfq.id, message: q ? "Here is the reasoning for that vendor (mock rule-based evaluation, not Gemini)." : "Here is why these vendors were shortlisted (mock rule-based evaluation, not Gemini).", card: { kind: "shortlist", rfqId: rfq.id, quotationId: q?.id } };
    }

    // ── Consequential: require confirmed === true ───────
    case "send_rfq": {
      if (args.confirmed !== true) return fail("Sending an RFQ needs your explicit confirmation first.", args.rfqId);
      const res = store.sendRfq(args.rfqId, "agent");
      return record(name, res.ok === false ? fail(res.error, args.rfqId) : { ok: true, rfqId: args.rfqId, message: `${args.rfqId} has been sent to ${res.data.vendorIds.length} vendor(s) and is now locked.` });
    }
    case "approve_quotation": {
      if (args.confirmed !== true) return fail("Approving a quotation needs your explicit confirmation first.", args.rfqId);
      const rfq = mustGet(args.rfqId); if (isFail(rfq)) return rfq;
      const q = findQuotation(rfq, args.vendor);
      if (!q) return fail(`I couldn't find a quotation from "${args.vendor}" on ${rfq.id}.`, rfq.id);
      const res = store.approveQuotation(rfq.id, q.id, "agent");
      return record(name, res.ok === false ? fail(res.error, rfq.id) : { ok: true, rfqId: rfq.id, message: `Approved ${getCatalogVendor(q.vendorId)?.name}'s quotation and created draft purchase order ${res.data.poId}.` });
    }
    default:
      return fail(`I don't have a tool called "${name}".`);
  }
}

/**
 * Dry run for consequential actions: validates and describes exactly what will
 * happen, without changing anything. Returns an error string if it can't proceed.
 */
export function prepareConsequential(
  kind: PendingAction["kind"],
  args: { rfqId: string; vendor?: string },
): { pending: PendingAction } | { error: string } {
  const rfq = store.getRfq(args.rfqId);
  if (!rfq) return { error: `I couldn't find ${args.rfqId}.` };

  if (kind === "send_rfq") {
    if (store.isLocked(rfq)) return { error: `${rfq.id} has already been sent and is locked.` };
    const issues = store.validateForSend(rfq);
    if (issues.length) return { error: `${rfq.id} can't be sent yet:\n${issues.map((i) => `• ${i}`).join("\n")}` };
    const warn = store.warningsForSend(rfq);
    return {
      pending: {
        kind, rfqId: rfq.id, title: `Send ${rfq.id} to vendors?`,
        lines: [
          `${rfq.items.length} item(s): ${rfq.items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}`,
          `Vendors (${rfq.vendorIds.length}): ${rfq.vendorIds.map((v) => getCatalogVendor(v)?.name ?? v).join(", ")}`,
          `Closing ${store.formatDate(rfq.closingDate)} · delivery by ${store.formatDate(rfq.expectedDeliveryDate)}`,
          "After sending, the RFQ is locked and can't be edited.",
          ...warn.map((w) => `Note: ${w}`),
        ],
      },
    };
  }

  if (kind === "approve_quote") {
    if (rfq.status === "Draft") return { error: `${rfq.id} hasn't been sent, so there is nothing to approve.` };
    if (rfq.status === "Completed") return { error: `${rfq.id} is completed; its decisions are final.` };
    const q = findQuotation(rfq, args.vendor ?? "");
    if (!q) return { error: `I couldn't find a quotation from "${args.vendor}" on ${rfq.id}.` };
    if (rfq.poId) return { error: `${rfq.id} already has purchase order ${rfq.poId}.` };
    if (q.approval) return { error: `${getCatalogVendor(q.vendorId)?.name}'s quotation is already approved.` };
    const t = quotationTotals(rfq, q);
    return {
      pending: {
        kind, rfqId: rfq.id, quotationId: q.id, title: `Approve ${getCatalogVendor(q.vendorId)?.name}?`,
        lines: [
          `Total ${formatMoney(t.total, rfq.currency)} incl. GST`,
          `Delivery ${q.deliveryDays} days · warranty ${q.warranty} · ${q.paymentTerms}`,
          "Approving also creates a draft purchase order from this quotation.",
        ],
      },
    };
  }

  // discard_draft
  if (store.isLocked(rfq)) return { error: `${rfq.id} has been sent and can't be discarded.` };
  return { pending: { kind, rfqId: rfq.id, title: `Discard draft ${rfq.id}?`, lines: ["The draft and everything entered so far will be deleted."] } };
}

export function describeCatalog() {
  return getCatalogItems().filter((i) => i.status === "Active");
}

function standardValue(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("warranty")) return "Minimum 12 months";
  if (n.includes("certif") || n.includes("standard")) return "ISO 9001 / BIS";
  if (n.includes("packag")) return "Standard export packing";
  if (n.includes("brand")) return "Any reputed brand";
  if (n.includes("colour") || n.includes("color")) return "Black / Grey";
  if (n.includes("origin")) return "India";
  return "As per standard";
}

function prettyField(k: string): string {
  const map: Record<string, string> = {
    closingDate: "closing date", expectedDeliveryDate: "expected delivery date", paymentTerms: "payment terms",
    deliveryLocation: "delivery location", referenceNo: "reference number", otherRequirements: "other requirements",
    terms: "terms & conditions", company: "company", title: "title", description: "description", currency: "currency",
  };
  return map[k] ?? k;
}

export type { AgentCard };
