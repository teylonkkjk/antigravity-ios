import type { AppSettings, Conversation, ModelId } from '../types/antigravity';

const STORAGE_KEY_SETTINGS = 'antigravity_ios_settings_v1';
const STORAGE_KEY_CONVERSATIONS = 'antigravity_ios_conversations_v1';
const STORAGE_KEY_ACTIVE_ID = 'antigravity_ios_active_conversation_v1';

export const DEFAULT_SYSTEM_INSTRUCTION =
  'Você é o Antigravity, um agente de engenharia de software de alta precisão. Responda em português do Brasil de forma objetiva, clara e técnica, usando blocos de código formatados quando útil.';

export const DEFAULT_SETTINGS: AppSettings = {
  mode: 'hybrid',
  pcBridgeUrl: 'http://192.168.0.100:8787',
  pcBridgePin: '',
  geminiApiKey: '',
  defaultModel: 'gemini-4-hydrogen',
  thinkingSummaries: 'auto',
  enableGoogleSearch: true,
  enableCodeExecution: false,
  enablePcTools: true,
  systemInstruction: DEFAULT_SYSTEM_INSTRUCTION,
  theme: 'antigravity-dark',
  fontSize: 'md',
  savedSnippets: [
    {
      id: 'snip-1',
      title: 'Checklist PR / Qualidade',
      content:
        'Revise este código verificando: 1) edge cases e null-safety, 2) duplicação de lógica, 3) tipagem TypeScript estrita, 4) performance e segurança.',
    },
    {
      id: 'snip-2',
      title: 'Arquitetura iOS Capacitor',
      content:
        'Considere que o app roda em WKWebView no iOS via Capacitor 8, com safe-area insets e chamadas HTTP locais ou Tailscale.',
    },
  ],
};

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadSettings(): AppSettings {
  const storage = getSafeStorage();
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      savedSnippets: Array.isArray(parsed.savedSnippets)
        ? parsed.savedSnippets
        : DEFAULT_SETTINGS.savedSnippets,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

export function createNewConversation(
  model: ModelId = 'gemini-4-hydrogen',
  workspace = ''
): Conversation {
  const now = Date.now();
  return {
    id: `conv_${now}_${Math.random().toString(36).slice(2, 8)}`,
    title: 'Nova conversa',
    pinned: false,
    workspace,
    model,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function loadConversations(): Conversation[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY_CONVERSATIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Conversation[]) : [];
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    // Strip heavy base64 images if approaching storage limits, keeping recent 60 conversations
    const trimmed = conversations.slice(0, 60);
    storage.setItem(STORAGE_KEY_CONVERSATIONS, JSON.stringify(trimmed));
  } catch {
    try {
      const compact = conversations.slice(0, 20).map((c) => ({
        ...c,
        messages: c.messages.map((m) => ({ ...m, images: undefined })),
      }));
      storage.setItem(STORAGE_KEY_CONVERSATIONS, JSON.stringify(compact));
    } catch {
      // Ignore storage failures
    }
  }
}

export function loadActiveConversationId(): string | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    return storage.getItem(STORAGE_KEY_ACTIVE_ID);
  } catch {
    return null;
  }
}

export function saveActiveConversationId(id: string): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY_ACTIVE_ID, id);
  } catch {
    // Ignore
  }
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  settings: AppSettings;
  conversations: Conversation[];
}

export function buildBackupJson(settings: AppSettings, conversations: Conversation[]): string {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    conversations,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(raw: string): BackupPayload {
  const parsed = JSON.parse(raw) as Partial<BackupPayload>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.conversations)) {
    throw new Error('Arquivo de backup inválido.');
  }
  return {
    version: parsed.version ?? 1,
    exportedAt: parsed.exportedAt ?? new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    conversations: parsed.conversations,
  };
}
