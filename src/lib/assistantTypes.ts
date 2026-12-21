/** Shapes shared by the assistant's server route and its chat panel. */

/** The assistant's name, everywhere it appears. */
export const ASSISTANT_NAME = 'Poolie';

/** One admin action the panel runs when the admin confirms (same payload as the admin actions). */
export interface AssistantStep {
  action:
    | 'approve_logs'
    | 'unapprove_logs'
    | 'set_fix_status'
    | 'set_gap_register'
    | 'clear_gap_register'
    | 'review_log'
    | 'update_severity'
    | 'set_admin_comment'
    | 'toggle_duplicate'
    | 'delete_logs';
  logId?: string;
  logIds?: string[];
  decision?: 'changes';
  comment?: string;
  severity?: string;
  fixStatus?: string | null;
  register?: string;
  entries?: {logId: string; ref: string; phase?: string}[];
}

/** A change the assistant wants to make: nothing happens until the admin confirms. */
export interface AssistantProposal {
  id: string;
  /** What will change, worked out by TestPool from the exact logs, e.g. "Remove approval from 31 logs". */
  title: string;
  /** The assistant's reason, in its own words. */
  reason?: string;
  steps: AssistantStep[];
  /** Every log it touches, so the admin can check the list before confirming. */
  items: {logId: string; testCaseId: string; testerName: string; note?: string}[];
}

export interface AssistantChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantReply {
  reply: string;
  proposals: AssistantProposal[];
  /** How long the answer took and how many requests went to the AI provider. */
  stats?: {requests: number; seconds: number};
}
