import { getCatalogItem, getCatalogVendor, getCatalogVendors } from "../catalog";
import { evaluateQuotations } from "../evaluation";
import * as store from "../rfqStore";
import type { Rfq } from "../types";
import { COMPANIES } from "../types";
import { classify, isNo, isSkip, isYes, parseRfqRef, parseVendors, plan, wantsDefaults } from "./reasoner";
import { getSession, type PendingAction } from "./session";
import { executeTool, prepareConsequential } from "./tools";
import type { AgentCard, AgentReply, ToolResult } from "./types";

/**
 * Orchestration: understand → resolve the active RFQ → run structured tools →
 * report only what the application actually did. Business rules stay in
 * rfqStore; language understanding stays in reasoner.ts.
 */

function fmt(results: ToolResult[]): string {
  return results.map((r) => `${r.ok ? "✓" : "✗"} ${r.message}`).join("\n");
}

function resolveRfq(text: string): Rfq | null {
  const s = getSession();
  const ref = parseRfqRef(text);
  if (ref.id) {
    const r = store.getRfq(ref.id);
    if (r) { s.activeRfqId = r.id; return r; }
  }
  const lower = text.toLowerCase();
  const byTitle = store.getRfqs().find((r) => r.title && lower.includes(r.title.toLowerCase()));
  if (byTitle) { s.activeRfqId = byTitle.id; return byTitle; }
  const id = s.creating ? s.activeRfqId ?? store.getFocus() : store.getFocus() ?? s.activeRfqId;
  const r = id ? store.getRfq(id) : undefined;
  if (r) s.activeRfqId = r.id;
  return r ?? null;
}

function recentWithQuotes(): Rfq | null {
  const list = store.getRfqs().filter((r) => r.quotations.length > 0);
  return list.find((r) => r.status === "Quotes Received") ?? list[0] ?? null;
}

function needRfq(what: string): AgentReply {
  const drafts = store.getRfqs().slice(0, 5).map((r) => r.id);
  return {
    text: `Which RFQ should I ${what}? Tell me the number (for example ${drafts[0] ?? "RFQ-2026-0001"}), or open one and I'll use that.`,
    cards: drafts.length ? [{ kind: "rfq_list", rfqIds: drafts }] : undefined,
  };
}

// ── Pending (consequential) actions ──────────────────────────────────────────
function execPending(p: PendingAction): AgentReply {
  const s = getSession();
  let res: ToolResult;
  if (p.kind === "send_rfq") res = executeTool("send_rfq", { rfqId: p.rfqId, confirmed: true });
  else if (p.kind === "approve_quote") res = executeTool("approve_quotation", { rfqId: p.rfqId, vendor: p.quotationId, confirmed: true });
  else {
    const r = store.deleteDraft(p.rfqId);
    res = r.ok === false ? { ok: false, message: r.error } : { ok: true, message: `Draft ${p.rfqId} was discarded.` };
    if (r.ok) { s.activeRfqId = null; s.creating = false; s.awaiting = null; }
  }
  if (res.ok && p.kind === "send_rfq") { s.creating = false; s.awaiting = null; }
  const card: AgentCard | undefined = res.ok && p.kind !== "discard_draft" ? { kind: "rfq_preview", rfqId: p.rfqId } : undefined;
  return { text: `${res.ok ? "✓" : "✗"} ${res.message}`, cards: card ? [card] : undefined };
}

function askConfirm(p: PendingAction): AgentReply {
  getSession().pending = p;
  return { text: `Please confirm: ${p.title}`, cards: [{ kind: "confirm", pending: p }], quickReplies: ["Yes, confirm", "Cancel"] };
}

// ── Creation flow ────────────────────────────────────────────────────────────
function suggestVendorsFor(rfq: Rfq): string[] {
  const preferred = rfq.items.map((i) => getCatalogItem(i.itemId)?.preferredVendor).filter(Boolean) as string[];
  const ids = getCatalogVendors().filter((v) => v.status === "Active" && preferred.includes(v.name)).map((v) => v.id);
  if (ids.length >= 3) return ids.slice(0, 5);
  const extra = getCatalogVendors().filter((v) => v.status === "Active" && !ids.includes(v.id)).map((v) => v.id);
  return [...ids, ...extra].slice(0, 4);
}

function nextQuestion(rfq: Rfq): AgentReply {
  const s = getSession();
  s.awaiting = null;

  if (!rfq.company) {
    s.awaiting = "company";
    return { text: "Which company should this RFQ be created under?", quickReplies: COMPANIES };
  }
  if (rfq.items.length === 0) {
    s.awaiting = "items";
    return { text: "What items would you like to include, and how many of each? I pick from the item master — for example \"20 chairs and 5 printer toners\".", quickReplies: ["10 ergonomic chairs", "5 printer toners and 20 reams of paper"] };
  }
  const blank = rfq.items.reduce((a, i) => a + store.specProgress(i).total - store.specProgress(i).filled, 0);
  if (!s.specsDecided && blank > 0) {
    s.awaiting = "spec_choice";
    const n = rfq.items.length;
    return { text: `I've added ${n} item(s). Would you like to configure their specifications? I can use the specification catalogue (${blank} specs across the items).`, quickReplies: ["Yes, let me set values", "Use catalogue defaults", "Skip for now"] };
  }
  if (!rfq.title.trim()) {
    const first = rfq.items[0].name;
    const title = `RFQ – ${first}${rfq.items.length > 1 ? ` & ${rfq.items.length - 1} more` : ""}`;
    const r = executeTool("update_rfq_details", { rfqId: rfq.id, patch: { title } });
    return { text: `${fmt([r])}\nYou can rename it any time.\n\n${nextQuestion(store.getRfq(rfq.id)!).text}`, ...pick(nextQuestion(store.getRfq(rfq.id)!)) };
  }
  if (!rfq.closingDate) {
    s.awaiting = "closing_date";
    return { text: "What should the quotation closing date be?", quickReplies: ["In 2 weeks", "In 3 weeks"] };
  }
  if (!rfq.expectedDeliveryDate || !rfq.deliveryLocation.trim()) {
    s.awaiting = "delivery";
    const need = [!rfq.expectedDeliveryDate ? "the expected delivery date or timeline (e.g. \"within 30 days\")" : "", !rfq.deliveryLocation.trim() ? "the delivery location (e.g. \"deliver to Head Office, Chennai\")" : ""].filter(Boolean).join(" and ");
    return { text: `I still need ${need}.` };
  }
  if (rfq.vendorIds.length === 0) {
    s.awaiting = "vendors";
    s.suggestedVendors = suggestVendorsFor(rfq);
    const names = s.suggestedVendors.map((v) => getCatalogVendor(v)?.name).join(", ");
    return { text: `Which vendors should receive it? Based on the item master, I'd suggest: ${names}. Say "yes" to add them, or name the vendors you prefer.`, quickReplies: ["Yes, add them"] };
  }
  s.awaiting = "save_confirm";
  return {
    text: `Here is the RFQ draft. Payment terms are ${rfq.paymentTerms}. Should I save it as a draft, or would you like to change something?`,
    cards: [{ kind: "rfq_preview", rfqId: rfq.id }],
    quickReplies: ["Save draft", "Send to vendors", "Change something"],
  };
}

function pick(r: AgentReply): Partial<AgentReply> {
  return { cards: r.cards, quickReplies: r.quickReplies };
}

function creationTurn(text: string, rfq: Rfq): AgentReply {
  const s = getSession();
  const results: ToolResult[] = [];

  if (s.awaiting === "save_confirm") {
    if (isYes(text) || /^save/i.test(text.trim())) {
      const r = executeTool("save_rfq", { rfqId: rfq.id });
      s.creating = false; s.awaiting = null;
      return { text: `${fmt([r])}\nYou can keep refining it here, or ask me to send it to vendors.`, cards: r.card ? [r.card] : undefined, quickReplies: ["Send to vendors"] };
    }
    if (/change something|edit|modify/i.test(text)) {
      s.awaiting = null;
      return { text: "Sure — tell me what to change, for example \"set the closing date to 20 December\" or \"change the quantity of chairs to 15\"." };
    }
  }
  if (s.awaiting === "spec_choice") {
    if (wantsDefaults(text)) {
      results.push(executeTool("fill_standard_specs", { rfqId: rfq.id }));
      s.specsDecided = true;
    } else if (isSkip(text) || isNo(text)) {
      s.specsDecided = true;
      results.push({ ok: true, message: "Okay, I'll leave the specifications blank for now. You can fill them later." });
    } else if (isYes(text)) {
      s.awaiting = "spec_values";
      const first = rfq.items[0];
      const sample = first.specGroups[0]?.specs.slice(0, 2).map((x) => `${x.name}: …`).join("; ");
      return { text: `Great. Give me values per item, for example \"${first.name} — ${sample}\" or \"set warranty of ${first.name.split(" ")[0]} to 24 months\". Say \"use defaults\" to fill the rest with catalogue values, or \"done\" when finished.`, quickReplies: ["Use catalogue defaults", "Done"] };
    }
  }
  if (s.awaiting === "spec_values") {
    if (wantsDefaults(text)) { results.push(executeTool("fill_standard_specs", { rfqId: rfq.id })); s.specsDecided = true; }
    else if (/^\s*(done|that'?s all|finished|next|skip)/i.test(text) || isNo(text)) { s.specsDecided = true; results.push({ ok: true, message: "Specifications noted." }); }
  }
  if (s.awaiting === "vendors" && isYes(text) && s.suggestedVendors.length) {
    results.push(executeTool("set_vendors", { rfqId: rfq.id, add: s.suggestedVendors.map((v) => getCatalogVendor(v)?.name) }));
  } else if (results.length === 0 || s.awaiting === "spec_values") {
    const p = plan(text, { rfq, creating: true, awaiting: s.awaiting });
    for (const c of p.calls) {
      const r = executeTool(c.tool, c.args);
      results.push(r);
    }
    if (p.unresolved.length) {
      const sugg = store.getRfq(rfq.id) ? "" : "";
      results.push({ ok: false, message: `I couldn't match ${p.unresolved.join(", ")} to anything in the item master${sugg}. The master has things like office stationery, printer ink & toner, IT consumables (mouse, keyboard), ergonomic chairs and A4 paper — tell me which of these you mean.` });
    }
    if (p.vendorsWithoutNames) {
      s.suggestedVendors = suggestVendorsFor(rfq);
      s.awaiting = "vendors";
      results.push({ ok: true, message: `Tell me which vendors — I'd suggest ${s.suggestedVendors.map((v) => getCatalogVendor(v)?.name).join(", ")}.` });
    }
    if (p.specNeedsItem) results.push({ ok: false, message: "Which item are those specifications for?" });
    if (results.length === 0) {
      return { text: s.awaiting ? `I didn't catch that. ${nextQuestion(store.getRfq(rfq.id)!).text}` : "I didn't understand that. Tell me what to add or change on the RFQ.", quickReplies: undefined };
    }
    if (p.calls.some((c) => c.tool === "add_item") && !s.specsDecided) s.specsDecided = false;
  }

  const fresh = store.getRfq(rfq.id)!;
  const hadFailure = results.some((r) => !r.ok);
  const q = nextQuestion(fresh);
  const body = fmt(results);
  return { text: `${body}${body ? "\n\n" : ""}${q.text}`, cards: q.cards, quickReplies: hadFailure && !q.quickReplies ? undefined : q.quickReplies };
}

function startCreation(text: string): AgentReply {
  const s = getSession();
  const p0 = plan(text, { rfq: null, creating: true, awaiting: null });
  const company = (p0.calls.find((c) => c.tool === "update_rfq_details")?.args.patch.company as string | undefined) ?? store.getActiveCompany();
  // Don't leave an empty abandoned draft behind when starting over.
  const prev = s.activeRfqId ? store.getRfq(s.activeRfqId) : undefined;
  if (s.creating && prev && store.isBlankDraft(prev)) store.deleteDraft(prev.id);
  const created = executeTool("create_rfq", { company });
  const rfq = store.getRfq(created.rfqId!)!;
  s.activeRfqId = rfq.id; s.creating = true; s.specsDecided = false; s.awaiting = null; s.suggestedVendors = [];
  const results: ToolResult[] = [created];
  const p = plan(text, { rfq, creating: true, awaiting: null });
  for (const c of p.calls) {
    if (c.tool === "update_rfq_details" && c.args.patch.company === company) { delete c.args.patch.company; if (!Object.keys(c.args.patch).length) continue; }
    results.push(executeTool(c.tool, c.args));
  }
  if (p.unresolved.length) {
    results.push({ ok: false, message: `I couldn't find ${p.unresolved.join(", ")} in the item master. It covers things like office stationery, printer ink & toner, IT consumables (mouse, keyboard), ergonomic chairs and A4 paper — tell me which of these you mean.` });
  }
  const fresh = store.getRfq(rfq.id)!;
  const q = nextQuestion(fresh);
  return { text: `${fmt(results)}\n\n${q.text}`, cards: q.cards, quickReplies: q.quickReplies };
}

// ── Modifications on an existing RFQ ─────────────────────────────────────────
function modifyTurn(text: string, rfq: Rfq): AgentReply {
  const p = plan(text, { rfq, creating: false, awaiting: null });
  const results: ToolResult[] = p.calls.map((c) => executeTool(c.tool, c.args));
  if (p.unresolved.length) results.push({ ok: false, message: `I couldn't resolve ${p.unresolved.join(", ")}.` });
  if (p.vendorsWithoutNames) results.push({ ok: false, message: `Which vendors? For example: ${suggestVendorsFor(rfq).map((v) => getCatalogVendor(v)?.name).slice(0, 3).join(", ")}.` });
  if (p.specNeedsItem) results.push({ ok: false, message: "Which item is that specification for?" });
  if (results.length === 0) {
    return { text: `I'm not sure what to change on ${rfq.id}. Try: "change the quantity of chairs to 15", "set the closing date to 20 December", "add TechSupply Co as a vendor" or "remove the printer toner item".` };
  }
  const locked = store.isLocked(store.getRfq(rfq.id)!);
  const anyOk = results.some((r) => r.ok);
  return {
    text: `${fmt(results)}${locked && !anyOk ? `\n\n${rfq.id} has been sent, so it can't be modified. I can still show quotations or compare vendors.` : ""}`,
    cards: anyOk ? [{ kind: "rfq_preview", rfqId: rfq.id }] : undefined,
  };
}

// ── Entry point ──────────────────────────────────────────────────────────────
export function handleUserMessage(rawText: string): AgentReply[] {
  const s = getSession();
  const text = rawText.trim();
  let prefix = "";

  if (s.pending) {
    const p = s.pending;
    if (isYes(text)) { s.pending = null; return [execPending(p)]; }
    if (isNo(text)) { s.pending = null; return [{ text: `Okay — cancelled. Nothing was changed.` }]; }
    s.pending = null;
    prefix = "I've cancelled the pending confirmation. ";
  }

  const intent = classify(text);
  const rfq = resolveRfq(text);
  const done = (r: AgentReply): AgentReply[] => [prefix ? { ...r, text: prefix + r.text } : r];

  if (intent === "help") {
    return done({ text: "I can work with RFQs end to end:\n• Create an RFQ from a sentence and ask for what's missing\n• Change quantities, items, specifications, dates, payment terms and vendors on drafts\n• Show an RFQ or list RFQs\n• Compare quotations and explain the vendor shortlist\n• Send an RFQ or approve a vendor — only after you confirm\n\nTry: \"Create an RFQ for 10 chairs and 5 printer toners for Acme Corp\".", quickReplies: ["Create an RFQ", "List RFQs", "Compare quotations"] });
  }
  if (intent === "log") return done({ text: s.actionLog.length ? "Here is what I've done in this session:" : "I haven't changed anything yet.", cards: s.actionLog.length ? [{ kind: "action_log" }] : undefined });

  if (intent === "create") return done(startCreation(text));

  if (intent === "list") {
    const status = (["Draft", "Active", "Awaiting Quotes", "Quotes Received", "Completed"].find((x) => text.toLowerCase().includes(x.toLowerCase())));
    const r = executeTool("list_rfqs", { status });
    return done({ text: r.message, cards: r.card ? [r.card] : undefined });
  }

  if (intent === "show") {
    const target = rfq ?? store.getRfqs()[0] ?? null;
    if (!target) return done({ text: "There are no RFQs yet. Say \"Create an RFQ\" to start one." });
    getSession().activeRfqId = target.id;
    const r = executeTool("review_rfq", { rfqId: target.id });
    return done({ text: r.message, cards: r.card ? [r.card] : undefined, quickReplies: store.isLocked(target) ? undefined : ["Save draft", "Send to vendors"] });
  }

  if (intent === "compare" || intent === "explain") {
    const target = (rfq && rfq.quotations.length ? rfq : null) ?? recentWithQuotes();
    if (!target) return done({ text: "None of the RFQs have received quotations yet." });
    s.activeRfqId = target.id;
    const vendorIds = parseVendors(text).ids;
    const vendor = intent === "explain" && vendorIds.length ? getCatalogVendor(vendorIds[0])?.name : undefined;
    const r = executeTool(intent === "compare" ? "compare_quotations" : "explain_shortlist", { rfqId: target.id, vendor });
    return done({ text: r.ok ? `${target.id} · ${target.title}\n${r.message}` : r.message, cards: r.card ? [r.card] : undefined });
  }

  if (intent === "approve") {
    const target = (rfq && rfq.quotations.length ? rfq : null) ?? recentWithQuotes();
    if (!target) return done({ text: "No RFQ with quotations to approve from yet." });
    const ids = parseVendors(text).ids;
    const vendorRef = ids.length ? getCatalogVendor(ids[0])!.name : /\b(top|best|first|highest|recommended)\b/i.test(text) ? "top" : "";
    if (!vendorRef) {
      const ev = evaluateQuotations(target);
      const names = ev.shortlist.map((id) => getCatalogVendor(target.quotations.find((q) => q.id === id)!.vendorId)?.name).filter(Boolean) as string[];
      return done({ text: `Which vendor should I approve on ${target.id}? The shortlist is ${names.join(", ")}.`, quickReplies: names.map((n) => `Approve ${n}`) });
    }
    const prep = prepareConsequential("approve_quote", { rfqId: target.id, vendor: vendorRef });
    return done("error" in prep ? { text: prep.error } : askConfirm(prep.pending));
  }

  if (intent === "send") {
    if (!rfq) return done(needRfq("send"));
    const prep = prepareConsequential("send_rfq", { rfqId: rfq.id });
    return done("error" in prep ? { text: prep.error } : askConfirm(prep.pending));
  }
  if (intent === "discard") {
    if (!rfq) return done(needRfq("discard"));
    const prep = prepareConsequential("discard_draft", { rfqId: rfq.id });
    return done("error" in prep ? { text: prep.error } : askConfirm(prep.pending));
  }
  if (intent === "save") {
    if (!rfq) return done(needRfq("save"));
    const r = executeTool("save_rfq", { rfqId: rfq.id });
    s.creating = false; s.awaiting = null;
    return done({ text: r.message, cards: r.card ? [r.card] : undefined });
  }

  // Continue an in-progress creation (answers like "Acme Corp" or "20 December")
  if (s.creating && rfq && !store.isLocked(rfq)) return done(creationTurn(text, rfq));

  if (intent === "update" || intent === "unknown") {
    if (!rfq) {
      if (intent === "update") return done(needRfq("change"));
      return done({ text: "I'm not sure what you'd like to do. I can create RFQs, edit drafts, compare quotations and explain the vendor shortlist. Try \"Create an RFQ for 10 chairs for Acme Corp\".", quickReplies: ["Create an RFQ", "List RFQs", "Help"] });
    }
    return done(modifyTurn(text, rfq));
  }
  return done({ text: "I'm not sure what you mean. Say \"help\" to see what I can do." });
}
