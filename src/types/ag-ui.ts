/**
 * AG-UI 1.0 (Agent-User Interaction Protocol) Types
 * Aligned with https://github.com/Cyberdad247/ag-ui (spec 1.0)
 */

export enum AgUiEventType {
  TEXT_MESSAGE_START = 'TEXT_MESSAGE_START',
  TEXT_MESSAGE_CONTENT = 'TEXT_MESSAGE_CONTENT',
  TEXT_MESSAGE_END = 'TEXT_MESSAGE_END',
  TOOL_CALL_START = 'TOOL_CALL_START',
  TOOL_CALL_ARGS = 'TOOL_CALL_ARGS',
  TOOL_CALL_END = 'TOOL_CALL_END',
  TOOL_CALL_RESULT = 'TOOL_CALL_RESULT',
  STATE_SNAPSHOT = 'STATE_SNAPSHOT',
  STATE_DELTA = 'STATE_DELTA',
  MESSAGES_SNAPSHOT = 'MESSAGES_SNAPSHOT',
  ACTIVITY_SNAPSHOT = 'ACTIVITY_SNAPSHOT',
  RUN_STARTED = 'RUN_STARTED',
  RUN_FINISHED = 'RUN_FINISHED',
  RUN_ERROR = 'RUN_ERROR',
  STEP_STARTED = 'STEP_STARTED',
  STEP_FINISHED = 'STEP_FINISHED',
  SUBAGENT_STARTED = 'SUBAGENT_STARTED',
  SUBAGENT_FINISHED = 'SUBAGENT_FINISHED',
  CUSTOM = 'CUSTOM',
}

export interface JsonPatchOperation {
  op: 'add' | 'remove' | 'replace';
  path: string;
  value?: unknown;
}

export type KnightAvatarStance =
  | 'standby'
  | 'listening'
  | 'retrieving'
  | 'channeling'
  | 'tool-executing'
  | 'guarding';

export interface AgUiKnightSharedState {
  knightId: string;
  knightName: string;
  role: string;
  armorSlot: number;
  voice: string;
  moodId: string;
  moodLabel: string;
  stance: KnightAvatarStance;
  auraIntensity: number; // 0..100
  activeTool: string | null;
  ragHitsCount: number;
  qdrantCollection: string;
  redisChannel: string;
  authorityEpoch: number;
  lastReceiptHash: string | null;
}

export interface AgUiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface AgUiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  toolCallId?: string;
  toolCalls?: {
    id: string;
    name: string;
    args: string;
    result?: string;
    status: 'streaming' | 'completed';
  }[];
  timestamp?: string;
}

export interface AgUiBaseEvent {
  type: AgUiEventType | string;
  timestamp?: number;
  threadId?: string;
  runId?: string;
  stepName?: string;
  messageId?: string;
  role?: string;
  delta?: string | JsonPatchOperation[];
  toolCallId?: string;
  toolCallName?: string;
  parentMessageId?: string;
  content?: string;
  snapshot?: Record<string, unknown>;
  name?: string;
  value?: unknown;
  message?: string;
  code?: string;
  result?: unknown;
}

export interface AgUiRunAgentInput {
  threadId: string;
  runId: string;
  state: AgUiKnightSharedState;
  messages: { id: string; role: string; content: string }[];
  tools: AgUiToolDefinition[];
  context: { description: string; value: string }[];
  forwardedProps?: {
    persona?: {
      id: string;
      name: string;
      role: string;
      voice: string;
      personality: string;
      tone: string;
      expertise: string[];
      traits: string[];
      moodLabel: string;
    };
    availableKnights?: { id: string; name: string; role: string; armorSlot: number; voice: string }[];
    ragSnippets?: { title: string; category: string; content: string }[];
    vpsHost?: string;
  };
}
