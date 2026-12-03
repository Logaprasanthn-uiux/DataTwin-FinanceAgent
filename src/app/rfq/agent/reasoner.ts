import { getCatalogItems, getCatalogVendors } from "../catalog";
import { isoDate } from "../seed";
import type { Rfq } from "../types";
import { COMPANIES } from "../types";

/**
 * MOCK REASONER — rule-based language understanding. It stands in for a real
 * model (Gemini). The contract is `plan()`: text + RFQ context in, a list of
 * structured tool calls out. A Gemini-backed reasoner would return the same
 * shape; the orchestrator, tools and store do not change.
 */
export interface ToolCall { tool: string; args: Record<string, any> }

export type Intent =
  | "create" | "list" | "show" | "compare" | "explain" | "approve" | "send"
  | "complete" | "save" | "discard" | "log" | "help" | "update" | "unknown";

export const isYes = (t: string) => /^\s*(yes|yep|yeah|y|sure|ok|okay|confirm(ed)?|go ahead|proceed|do it|please do|send it|approve it|looks good|sounds good|that'?s right)\b/i.test(t);
export const isNo = (t: string) => /^\s*(no|nope|n|cancel|stop|don'?t|do not|never ?mind|abort|hold on)\b/i.test(t);
export const isSkip = (t: string) => /\b(skip|later|not now|leave (them|it) blank|no specs?)\b/i.test(t);
export const wantsDefaults = (t: string) => /\b(defaults?|standard (values|specs?)|catalogue values|fill (them|specs?)|auto.?fill|use the catalogue)\b/i.test(t);

export function classify(text: string): Intent {
  const t = text.toLowerCase();
  if (/\b(what can you do|help|capabilities)\b/.test(t)) return "help";
  if (/\b(what (did you|have you) (do|change)|audit|activity log|agent log|changes you made)\b/.test(t)) return "log";
  if (/\b(discard|delete)\b.*\b(draft|rfq)\b/.test(t)) return "discard";
  if (/\bapprove\b/.test(t)) return "approve";
  if (/\bwhy\b.*\b(shortlist|select|rank|recommend)|\bexplain\b.*\b(shortlist|vendor|recommend)|\bshortlist\b/.test(t)) return "explain";
  if (/\bcompare\b|\bcomparison\b|\bevaluate\b.*\bquot/.test(t)) return "compare";
  if (/^\s*(show|view|display|review|open|give me|let me see|what('?s| is))\b/.test(t) && /\b(rfq|draft|preview|details|latest)\b/.test(t)) return "show";
  if (/\bsend\b.*\b(rfq|vendors?|it|out)\b|\bsubmit\b.*\brfq\b/.test(t)) return "send";
  if (/\b(create|new|raise|start|prepare|draft|make)\b.*\b(rfq|request for quotation)\b|\b(rfq|request for quotation)\b.*\b(create|new)\b/.test(t)) return "create";
  if (/\bsave\b/.test(t)) return "save";
  if (/\b(list|all|which|how many)\b.*\brfqs?\b|\brfqs?\b.*\b(list|pending|open)\b/.test(t)) return "list";
  if (/\b(show|view|display|review|open|latest|preview|status|details?|summari[sz]e|tell me about)\b/.test(t) && /\b(rfq|draft|preview|details|complete|latest|it|status)\b/.test(t)) return "show";
  if (/\b(change|update|set|add|remove|delete|drop|include|increase|decrease|replace|rename|make|invite|select)\b/.test(t)) return "update";
  return "unknown";
}

// ── Entity helpers ───────────────────────────────────────────────────────────
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

function build(y: number, m: number, d: number): string {
  const dt = new Date(Date.UTC(y, m, d));
  return dt.toISOString().slice(0, 10);
}

function nextOccurrence(m: number, d: number): string {
  const today = isoDate(0);
  const y = Number(today.slice(0, 4));
  const c = build(y, m, d);
  return c >= today ? c : build(y + 1, m, d);
}

/** First date expression in `s`: 20 December, Dec 20, 2026-12-20, 20/12/2026, in 3 weeks. */
export function parseDateExpr(s: string): string | null {
  let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return m[0];
  m = s.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})\b/);
  if (m) return build(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  m = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b(?:\\s+(\\d{4}))?`, "i"));
  if (m) {
    const mon = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    return m[3] ? build(Number(m[3]), mon, Number(m[1])) : nextOccurrence(mon, Number(m[1]));
  }
  m = s.match(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, "i"));
  if (m) {
    const mon = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    return m[3] ? build(Number(m[3]), mon, Number(m[2])) : nextOccurrence(mon, Number(m[2]));
  }
  m = s.match(/\bin\s+(\d+)\s*(day|week|month)s?\b/i);
  if (m) {
    const n = Number(m[1]) * (m[2].toLowerCase() === "week" ? 7 : m[2].toLowerCase() === "month" ? 30 : 1);
    return isoDate(n);
  }
  return null;
}

function dateAfter(text: string, key: RegExp): string | null {
  const m = key.exec(text);
  if (!m) return null;
  return parseDateExpr(text.slice(m.index, m.index + m[0].length + 70));
}

export function parseCompany(text: string): string | null {
  const t = text.toLowerCase();
  return COMPANIES.find((c) => t.includes(c.toLowerCase()) || t.includes(c.split(" ")[0].toLowerCase())) ?? null;
}

const ITEM_KEYWORDS: Record<string, string[]> = {
  "EX-880001": ["stationery", "pen", "notebook", "office supply"],
  "EX-880002": ["cleaning", "chemical", "detergent"],
  "EX-880003": ["glove", "ppe", "safety"],
  "EX-880004": ["printer", "toner", "ink", "cartridge"],
  "EX-880005": ["mouse", "mice", "keyboard", "it consumable", "peripheral"],
  "EX-880006": ["pantry", "refreshment", "snack", "coffee", "tea"],
  "EX-880007": ["housekeeping"],
  "EX-880008": ["courier", "box", "packaging"],
  "EX-880009": ["chair", "furniture", "ergonomic"],
  "EX-880010": ["switch", "network", "cable"],
  "EX-880011": ["paper", "a4", "ream"],
  "EX-880012": ["led", "bulb", "lighting"],
  "EX-880013": ["clicker", "presenter"],
  "EX-880014": ["sanitizer", "sanitiser", "dispenser"],
  "EX-880015": ["first aid", "firstaid"],
};

const NOT_ITEMS = /^(days?|weeks?|months?|vendors?|specs?|specifications?|items?|products?|payment|net|percent|%|units?|rfqs?|quotes?|quotations?)\b/i;

export function resolveItem(phrase: string): string | null {
  const p = phrase.toLowerCase().trim().replace(/s$/, "");
  const cat = getCatalogItems();
  const byName = cat.find((i) => i.name.toLowerCase().includes(p) && p.length > 3);
  if (byName) return byName.id;
  for (const [id, kws] of Object.entries(ITEM_KEYWORDS)) {
    if (kws.some((k) => p.includes(k) || (k.length > 3 && k.includes(p) && p.length > 2))) return id;
  }
  return null;
}

export interface ParsedItem { phrase: string; qty: number; itemId: string | null }

/** "10 laptops, 5 chairs and 3 printers" → [{10, laptops}, ...]. Unmatched nouns come back with itemId null. */
export function parseItems(text: string): ParsedItem[] {
  const out: ParsedItem[] = [];
  const re = /(\d+)\s*(?:x\s*|nos\.?\s*(?:of\s+)?|units?\s+of\s+|pcs\.?\s+(?:of\s+)?)?([a-z][a-z&\-]*(?:\s+[a-z&\-]+){0,3}?)(?=\s*(?:,|;|\.|\band\b|\bfor\b|\bto\b|\bfrom\b|\bunder\b|\bby\b|\bwith\b|\bat\b|\bin\b|\bon\b|$))/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const phrase = m[2].trim();
    if (NOT_ITEMS.test(phrase) || new RegExp(`^${MONTH_RE}\\b`, "i").test(phrase)) continue;
    out.push({ phrase, qty: Number(m[1]), itemId: resolveItem(phrase) });
  }
  return out;
}

/** Items named without a quantity ("add chairs"). */
export function parseBareItems(text: string): string[] {
  const ids = new Set<string>();
  for (const [id, kws] of Object.entries(ITEM_KEYWORDS)) {
    if (kws.some((k) => new RegExp(`\\b${k}s?\\b`, "i").test(text))) ids.add(id);
  }
  return [...ids];
}

export function parseVendors(text: string): { ids: string[] } {
  const t = text.toLowerCase();
  const ids = getCatalogVendors()
    .filter((v) => t.includes(v.name.toLowerCase()) || t.includes(v.name.toLowerCase().split(" ")[0]) && v.name.split(" ")[0].length > 5 || new RegExp(`\\b${v.id.toLowerCase()}\\b`).test(t))
    .map((v) => v.id);
  return { ids };
}

export function parsePaymentTerms(text: string): string | null {
  const m = text.match(/payment\s*terms?[^.;\n]{0,25}?(\d{1,3})\s*days?/i) ?? text.match(/\bnet\s*(\d{1,3})\b/i) ?? text.match(/(\d{1,3})\s*days?\s*(?:credit|payment)/i);
  if (m) return `Net ${m[1]}`;
  if (/payment[^.;\n]{0,25}advance|advance\s*(payment|50)/i.test(text)) return "Advance 50%, balance on delivery";
  return null;
}

export function parseRfqRef(text: string): { id?: string; query?: string } {
  const m = text.match(/\brfq[-\s#]*(?:20\d{2}[-\s])?0*(\d{1,4})\b/i);
  if (m) return { id: `RFQ-2026-${m[1].padStart(4, "0")}` };
  return {};
}

export function parseTitle(text: string): string | null {
  const m = text.match(/(?:title|call it|name it|rename(?: it| the rfq)? to|titled)\s*(?:it\s*)?(?:as\s+|to\s+|:)?\s*["“']([^"”']+)["”']/i)
    ?? text.match(/(?:title|called|named)\s*(?:it\s*)?(?:as|to)?\s*:\s*(.+)$/i);
  return m ? m[1].trim() : null;
}

export function parseLocation(text: string): string | null {
  const m = text.match(/deliver(?:y|ed)?(?:\s+location)?\s+(?:to|at)\s+([A-Z][^.;\n]*?)(?=\s+(?:by|before|within|on|and|with)\b|[.;\n]|$)/);
  return m ? m[1].trim() : null;
}

/** "Brand: Dell; Warranty: 36 months" → pairs. */
export function parseSpecPairs(text: string): { spec: string; value: string }[] {
  const out: { spec: string; value: string }[] = [];
  const re = /([A-Za-z][A-Za-z /&()-]{2,40}?)\s*[:=]\s*([^;\n]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ spec: m[1].trim().replace(/^(and|also|set|include)\s+/i, ""), value: m[2].trim().replace(/[.,]$/, "") });
  return out;
}

// ── The plan ────────────────────────────────────────────────────────────────
export interface Plan {
  calls: ToolCall[];
  /** Things the user mentioned that couldn't be resolved (shown back to them). */
  unresolved: string[];
  /** Vendor reference with no names, e.g. "add these three vendors". */
  vendorsWithoutNames: boolean;
  /** Spec text that needs an item the reasoner couldn't pick. */
  specNeedsItem: boolean;
}

interface Ctx { rfq: Rfq | null; creating: boolean; awaiting: string | null }

export function plan(text: string, ctx: Ctx): Plan {
  const rfqId = ctx.rfq?.id ?? "";
  const t = text;
  const lower = text.toLowerCase();
  const calls: ToolCall[] = [];
  const unresolved: string[] = [];
  const patch: Record<string, string> = {};
  let vendorsWithoutNames = false;
  let specNeedsItem = false;

  const removing = /\b(remove|delete|drop|take out|exclude)\b/.test(lower);
  const adding = /\b(add|include|invite|select|also)\b/.test(lower) || (ctx.creating && !removing);

  // header fields
  const title = parseTitle(t); if (title) patch.title = title;
  const closing = dateAfter(t, /(clos\w*|deadline|submission)(\s+date)?/i);
  if (closing) patch.closingDate = closing;
  const dm = /(expected\s+)?deliver\w*(\s+(date|timeline|by))?/i.exec(t);
  if (dm) {
    const seg = t.slice(dm.index, dm.index + dm[0].length + 60);
    const days = seg.match(/(\d+)\s*days?/i);
    const d = parseDateExpr(seg);
    if (d) patch.expectedDeliveryDate = d;
    else if (days && /timeline|within|in\s+\d/i.test(seg)) patch.expectedDeliveryDate = isoDate(Number(days[1]));
  }
  const pay = parsePaymentTerms(t); if (pay) patch.paymentTerms = pay;
  const cur = t.match(/\b(INR|USD|EUR)\b/i); if (cur) patch.currency = cur[1].toUpperCase();
  const loc = parseLocation(t); if (loc) patch.deliveryLocation = loc;
  const company = parseCompany(t);
  if (company && (!ctx.rfq?.company || /\b(change|switch|move)\b.*company|\bcompany\b/i.test(lower))) patch.company = company;
  if (Object.keys(patch).length) calls.push({ tool: "update_rfq_details", args: { rfqId, patch } });

  // quantity change: "change the quantity of chairs from 10 to 15" / "make chairs 15"
  const qty = t.match(/(?:quantity|qty)\s+(?:of\s+)?(.+?)\s+(?:from\s+\d+\s+)?(?:to|=)\s+(\d+)/i)
    ?? t.match(/(?:change|update|set|increase|decrease)\s+(?:the\s+)?(.+?)\s+(?:quantity|qty)\s+(?:from\s+\d+\s+)?to\s+(\d+)/i);
  if (qty) calls.push({ tool: "update_item_quantity", args: { rfqId, item: qty[1].trim(), quantity: Number(qty[2]) } });

  // specs
  const natural = t.match(/(?:set|update|change|make)\s+(?:the\s+)?([a-z /&-]+?)\s+(?:of|for|on)\s+(.+?)\s+(?:to|as|=)\s+(.+?)\.?$/i);
  if (natural && !qty && !/\b(date|terms|vendor|quantity|qty|title|location|currency)\b/i.test(natural[1])) {
    calls.push({ tool: "update_specification", args: { rfqId, item: natural[2].trim(), spec: natural[1].trim(), value: natural[3].trim() } });
  } else if (!qty && (/\bspec/i.test(t) || ctx.awaiting === "spec_values" || /\n/.test(t)) && /[:=]/.test(t) && !/\b\d{4}-\d{2}-\d{2}\b/.test(t)) {
    const pairs = parseSpecPairs(t);
    if (pairs.length) {
      const items = ctx.rfq?.items ?? [];
      const mentioned = items.find((i) => lower.includes(i.name.toLowerCase().split(" ")[0]));
      const target = mentioned ?? (items.length === 1 ? items[0] : null);
      if (target) pairs.forEach((p) => calls.push({ tool: "update_specification", args: { rfqId, item: target.name, spec: p.spec, value: p.value } }));
      else specNeedsItem = true;
    }
  } else if (!qty && !natural) {
    const bare = t.match(/(?:update|set|change)\s+(?:the\s+)?([a-z /&-]+?)\s+(?:to|as)\s+(.+?)\.?$/i);
    if (bare && ctx.rfq && !/\b(date|terms|vendor|quantity|qty|title|location|currency|payment)\b/i.test(bare[1])) {
      const item = ctx.rfq.items.length === 1 ? ctx.rfq.items[0].name : null;
      if (item) calls.push({ tool: "update_specification", args: { rfqId, item, spec: bare[1].trim(), value: bare[2].trim() } });
      else if (ctx.rfq.items.length > 1) specNeedsItem = true;
    }
  }

  // vendors
  const vendorIds = parseVendors(t).ids.filter((id) => {
    // a vendor name inside an approve/compare sentence is not a selection
    return true;
  });
  if (/\bvendors?\b/.test(lower) || vendorIds.length) {
    if (removing && vendorIds.length) calls.push({ tool: "set_vendors", args: { rfqId, remove: vendorIds } });
    else if (vendorIds.length && !/\bapprove|explain|why|compare\b/.test(lower)) calls.push({ tool: "set_vendors", args: { rfqId, add: vendorIds } });
    else if (adding && /\bvendors?\b/.test(lower) && !vendorIds.length) vendorsWithoutNames = true;
  }

  // items
  if (!qty && !natural) {
    const parsed = parseItems(t).filter((p) => !(patch.expectedDeliveryDate && /delivery|timeline/.test(p.phrase)));
    if (removing && !/vendor/.test(lower)) {
      const names = ctx.rfq ? ctx.rfq.items.filter((i) => parseBareItems(t).includes(i.itemId) || lower.includes(i.name.toLowerCase())) : [];
      if (names.length) names.forEach((n) => calls.push({ tool: "remove_item", args: { rfqId, item: n.name } }));
      else if (/\b(monitor|item|product)\b/.test(lower) && ctx.rfq?.items.length === 1) calls.push({ tool: "remove_item", args: { rfqId, item: ctx.rfq.items[0].name } });
      else unresolved.push("which item to remove");
    } else if (adding || ctx.creating || ctx.awaiting === "items") {
      for (const p of parsed) {
        if (p.itemId) calls.push({ tool: "add_item", args: { rfqId, itemId: p.itemId, quantity: p.qty } });
        else unresolved.push(`${p.qty} ${p.phrase}`);
      }
      if (parsed.length === 0 && (adding || ctx.awaiting === "items")) {
        for (const id of parseBareItems(t)) calls.push({ tool: "add_item", args: { rfqId, itemId: id, quantity: 1 } });
      }
    }
  }

  return { calls, unresolved, vendorsWithoutNames, specNeedsItem };
}
