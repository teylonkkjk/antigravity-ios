export type ModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-4-argon'
  | 'gemini-4-carbon'
  | 'gemini-3.5-flash-lite'
  | 'antigravity-preview-09-2026';

export interface ModelOption {
  id: ModelId;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  contextWindow: string;
  isManagedAgent?: boolean;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    shortLabel: '4 Hydrogen',
    badge: 'Padrão',
    description: 'Rápido e equilibrado para código, ferramentas agênticas e multimodal.',
    contextWindow: '1M ctx',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon',
    shortLabel: '4 Argon',
    badge: 'Coding',
    description: 'Raciocínio fronteira eficiente para programação interativa e debug.',
    contextWindow: '1M ctx',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    shortLabel: '4 Carbon',
    badge: 'Pro',
    description: 'Máximo raciocínio para arquitetura, bugs complexos e auditoria.',
    contextWindow: '1M ctx',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    shortLabel: '3.5 Lite',
    badge: 'Veloz',
    description: 'Ultra-rápido e econômico para respostas curtas e tarefas ágeis.',
    contextWindow: '1M ctx',
  },
  {
    id: 'antigravity-preview-09-2026',
    label: 'Antigravity Cloud Agent',
    shortLabel: 'Cloud Agent',
    badge: 'Sandbox',
    description: 'Agente gerenciado com sandbox Linux remoto, arquivos e busca web.',
    contextWindow: 'Remote VM',
    isManagedAgent: true,
  },
];

export function getModelOption(id: string): ModelOption {
  return MODEL_OPTIONS.find((m) => m.id === id) ?? MODEL_OPTIONS[0];
}

export type ConnectionMode = 'hybrid' | 'pc_only' | 'direct_only';
export type ThemeMode = 'antigravity-dark' | 'oled' | 'light';
export type FontSizeOption = 'sm' | 'md' | 'lg';
export type EngineKind = 'pc-bridge' | 'gemini-direct' | 'antigravity-cloud';

export interface AgentStep {
  id: string;
  kind: 'tool' | 'search' | 'code' | 'system';
  title: string;
  status: 'running' | 'done' | 'error';
  input?: string;
  output?: string;
}

export interface MentionAttachment {
  id: string;
  type: 'file' | 'git' | 'terminal' | 'snippet' | 'conversation';
  label: string;
  path?: string;
  preview?: string;
  content?: string;
}

export interface ImageAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataBase64: string;
  previewUrl: string;
}

export interface TokenUsage {
  totalTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  thoughtTokens?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: number;
  thinking?: string;
  thinkingDurationMs?: number;
  steps?: AgentStep[];
  mentions?: MentionAttachment[];
  images?: ImageAttachment[];
  engine?: EngineKind;
  model?: string;
  usage?: TokenUsage;
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  pinned: boolean;
  workspace: string;
  model: ModelId;
  previousInteractionId?: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface SavedSnippet {
  id: string;
  title: string;
  content: string;
}

export interface AppSettings {
  mode: ConnectionMode;
  pcBridgeUrl: string;
  pcBridgePin: string;
  geminiApiKey: string;
  defaultModel: ModelId;
  thinkingSummaries: 'auto' | 'none';
  enableGoogleSearch: boolean;
  enableCodeExecution: boolean;
  enablePcTools: boolean;
  systemInstruction: string;
  theme: ThemeMode;
  fontSize: FontSizeOption;
  savedSnippets: SavedSnippet[];
}

export interface PcHealthInfo {
  ok: boolean;
  latencyMs: number;
  hostname: string;
  lanIp: string;
  tailscaleIp: string | null;
  cpuPercent: number;
  ramPercent: number;
  workspaceRoot: string;
  workspaceCount: number;
  hasServerApiKey: boolean;
  antigravityLocalAvailable: boolean;
}

export interface WorkspaceEntry {
  name: string;
  path: string;
  updatedAt: number;
  gitBranch: string | null;
}

export interface LocalAntigravityConversation {
  id: string;
  title: string;
  summary: string;
  runState: string;
  updateTime: string;
}
