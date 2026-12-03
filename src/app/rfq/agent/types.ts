import type { PendingAction } from "./session";

/** Structured UI the agent can attach to a reply. Cards render live from the store. */
export type AgentCard =
  | { kind: "rfq_preview"; rfqId: string }
  | { kind: "rfq_list"; rfqIds: string[] }
  | { kind: "comparison"; rfqId: string }
  | { kind: "shortlist"; rfqId: string; quotationId?: string }
  | { kind: "confirm"; pending: PendingAction }
  | { kind: "action_log" };

export interface ToolResult {
  ok: boolean;
  /** Plain-language outcome. Only describes what the application actually did. */
  message: string;
  rfqId?: string;
  card?: AgentCard;
}

export interface AgentReply {
  text: string;
  cards?: AgentCard[];
  quickReplies?: string[];
}
