import type { RfqActor } from "../types";

/** What the agent is waiting for from the user, if anything. */
export type Awaiting =
  | null
  | "company"
  | "items"
  | "spec_choice"
  | "spec_values"
  | "closing_date"
  | "delivery"
  | "vendors"
  | "save_confirm";

export type ConsequentialKind = "send_rfq" | "approve_quote" | "discard_draft";

export interface PendingAction {
  kind: ConsequentialKind;
  rfqId: string;
  quotationId?: string;
  /** Exactly what will happen, shown to the user before they confirm. */
  lines: string[];
  title: string;
}

export interface ActionLogEntry {
  at: string;
  tool: string;
  rfqId?: string;
  ok: boolean;
  summary: string;
}

export interface AgentSession {
  activeRfqId: string | null;
  creating: boolean;
  awaiting: Awaiting;
  specsDecided: boolean;
  suggestedVendors: string[];
  pending: PendingAction | null;
  actionLog: ActionLogEntry[];
  actor: RfqActor;
}

/**
 * Conversation context for the RFQ agent. It lives at module level (like the
 * existing chat cache) so it survives the panel being closed and re-opened.
 */
const session: AgentSession = {
  activeRfqId: null,
  creating: false,
  awaiting: null,
  specsDecided: false,
  suggestedVendors: [],
  pending: null,
  actionLog: [],
  actor: "agent",
};

export function getSession(): AgentSession {
  return session;
}

export function logAction(entry: Omit<ActionLogEntry, "at">) {
  session.actionLog.push({ at: new Date().toISOString(), ...entry });
}
