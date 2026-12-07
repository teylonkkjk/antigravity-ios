import type {
  AgentStep,
  AppSettings,
  ImageAttachment,
  LocalAntigravityConversation,
  MentionAttachment,
  PcHealthInfo,
  TokenUsage,
  WorkspaceEntry,
} from '../types/antigravity';
import { createSSEParser } from './sseParser';

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function buildHeaders(pin: string, extra?: Record<string, string>): Record<string, string> {
  return {
    'X-Antigravity-Pin': pin.trim(),
    ...(extra ?? {}),
  };
}

export async function checkPcHealth(url: string, pin: string): Promise<PcHealthInfo> {
  const baseUrl = normalizeBaseUrl(url);
  if (!baseUrl) {
    throw new Error('URL da Ponte PC não informada.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  const started = performance.now();

  try {
    const res = await fetch(`${baseUrl}/api/health`, {
      method: 'GET',
      headers: buildHeaders(pin),
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - started);

    if (res.status === 401) {
      throw new Error('PIN incorreto na Ponte PC (401).');
    }
    if (!res.ok) {
      throw new Error(`Ponte PC respondeu com erro ${res.status}.`);
    }
    const data = (await res.json()) as Omit<PcHealthInfo, 'ok' | 'latencyMs'>;
    return {
      ...data,
      ok: true,
      latencyMs,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function listWorkspaces(url: string, pin: string): Promise<WorkspaceEntry[]> {
  const baseUrl = normalizeBaseUrl(url);
  const res = await fetch(`${baseUrl}/api/workspaces`, {
    headers: buildHeaders(pin),
  });
  if (!res.ok) throw new Error(`Erro ao listar workspaces (${res.status})`);
  const data = (await res.json()) as { workspaces: WorkspaceEntry[] };
  return data.workspaces ?? [];
}

export async function searchWorkspaceFiles(
  url: string,
  pin: string,
  workspace: string,
  query: string
): Promise<string[]> {
  const baseUrl = normalizeBaseUrl(url);
  const params = new URLSearchParams({ workspace, q: query });
  const res = await fetch(`${baseUrl}/api/files?${params.toString()}`, {
    headers: buildHeaders(pin),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { files: string[] };
  return data.files ?? [];
}

export async function readWorkspaceFile(
  url: string,
  pin: string,
  workspace: string,
  path: string
): Promise<{ path: string; content: string; truncated: boolean }> {
  const baseUrl = normalizeBaseUrl(url);
  const params = new URLSearchParams({ workspace, path });
  const res = await fetch(`${baseUrl}/api/file?${params.toString()}`, {
    headers: buildHeaders(pin),
  });
  if (!res.ok) throw new Error(`Erro ao ler arquivo (${res.status})`);
  return (await res.json()) as { path: string; content: string; truncated: boolean };
}

export async function getGitContext(
  url: string,
  pin: string,
  workspace: string
): Promise<{ branch: string; summary: string }> {
  const baseUrl = normalizeBaseUrl(url);
  const params = new URLSearchParams({ workspace });
  const res = await fetch(`${baseUrl}/api/git-context?${params.toString()}`, {
    headers: buildHeaders(pin),
  });
  if (!res.ok) throw new Error(`Erro ao obter Git (${res.status})`);
  return (await res.json()) as { branch: string; summary: string };
}

export async function runPcShell(
  url: string,
  pin: string,
  workspace: string,
  command: string
): Promise<{ stdout: string; stderr: string; exitCode: number; cwd: string }> {
  const baseUrl = normalizeBaseUrl(url);
  const res = await fetch(`${baseUrl}/api/shell`, {
    method: 'POST',
    headers: buildHeaders(pin, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ workspace, command }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Erro ao executar comando (${res.status}): ${txt}`);
  }
  return (await res.json()) as { stdout: string; stderr: string; exitCode: number; cwd: string };
}

export async function listLocalAntigravityConversations(
  url: string,
  pin: string
): Promise<{ available: boolean; conversations: LocalAntigravityConversation[] }> {
  const baseUrl = normalizeBaseUrl(url);
  const res = await fetch(`${baseUrl}/api/antigravity/conversations`, {
    headers: buildHeaders(pin),
  });
  if (!res.ok) return { available: false, conversations: [] };
  return (await res.json()) as {
    available: boolean;
    conversations: LocalAntigravityConversation[];
  };
}

export interface BridgeStreamCallbacks {
  onInteractionId?: (id: string) => void;
  onThoughtDelta?: (text: string) => void;
  onTextDelta?: (text: string) => void;
  onStep?: (step: AgentStep) => void;
  onUsage?: (usage: TokenUsage) => void;
}

export interface BridgeChatParams {
  settings: AppSettings;
  workspace: string;
  model: string;
  prompt: string;
  mentions: MentionAttachment[];
  images: ImageAttachment[];
  previousInteractionId?: string;
  historyFallback: Array<{ role: string; content: string }>;
  signal?: AbortSignal;
  callbacks: BridgeStreamCallbacks;
}

export async function streamPcBridgeChat({
  settings,
  workspace,
  model,
  prompt,
  mentions,
  images,
  previousInteractionId,
  historyFallback,
  signal,
  callbacks,
}: BridgeChatParams): Promise<void> {
  const baseUrl = normalizeBaseUrl(settings.pcBridgeUrl);
  const res = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: buildHeaders(settings.pcBridgePin, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      workspace,
      model,
      prompt,
      apiKey: settings.geminiApiKey.trim(),
      systemInstruction: settings.systemInstruction,
      thinkingSummaries: settings.thinkingSummaries,
      enableTools: settings.enablePcTools,
      enableGoogleSearch: settings.enableGoogleSearch,
      previousInteractionId,
      history: historyFallback.slice(-8),
      mentions: mentions.map((m) => ({
        type: m.type,
        label: m.label,
        path: m.path,
        content: m.content || m.preview,
      })),
      images: images.map((img) => ({
        mimeType: img.mimeType,
        dataBase64: img.dataBase64,
      })),
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erro na Ponte PC (${res.status}): ${errText.slice(0, 220)}`);
  }
  if (!res.body) {
    throw new Error('Ponte PC não retornou stream SSE.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSSEParser();

  const handleEvent = (event: string, dataRaw: string) => {
    if (!dataRaw || dataRaw === '[DONE]') return;
    let data: Record<string, any>;
    try {
      data = JSON.parse(dataRaw);
    } catch {
      return;
    }

    if (event === 'meta' && data.interactionId) {
      callbacks.onInteractionId?.(data.interactionId);
    } else if (event === 'thought' && data.text) {
      callbacks.onThoughtDelta?.(data.text);
    } else if (event === 'text' && data.text) {
      callbacks.onTextDelta?.(data.text);
    } else if (event === 'tool_call') {
      callbacks.onStep?.({
        id: data.id || `tool_${Date.now()}`,
        kind: 'tool',
        title: data.name || 'Ferramenta PC',
        status: 'running',
        input:
          typeof data.arguments === 'string'
            ? data.arguments
            : JSON.stringify(data.arguments ?? {}, null, 2),
      });
    } else if (event === 'tool_result') {
      callbacks.onStep?.({
        id: data.id || `tool_${Date.now()}`,
        kind: 'tool',
        title: data.name || 'Ferramenta PC',
        status: data.error ? 'error' : 'done',
        output:
          typeof data.result === 'string' ? data.result : JSON.stringify(data.result ?? '', null, 2),
      });
    } else if (event === 'usage') {
      callbacks.onUsage?.({
        totalTokens: data.totalTokens,
        inputTokens: data.inputTokens,
        outputTokens: data.outputTokens,
        thoughtTokens: data.thoughtTokens,
      });
    } else if (event === 'error') {
      throw new Error(data.message || 'Erro desconhecido na Ponte PC.');
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    for (const evt of parser.push(chunk)) {
      handleEvent(evt.event, evt.data);
    }
  }
  for (const evt of parser.flush()) {
    handleEvent(evt.event, evt.data);
  }
}
