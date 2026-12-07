import type { AgentStep, AppSettings, ImageAttachment, MentionAttachment, TokenUsage } from '../types/antigravity';
import { getModelOption } from '../types/antigravity';
import { createSSEParser } from './sseParser';

const INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

export interface StreamCallbacks {
  onInteractionId?: (id: string) => void;
  onThoughtDelta?: (text: string) => void;
  onTextDelta?: (text: string) => void;
  onStep?: (step: AgentStep) => void;
  onUsage?: (usage: TokenUsage) => void;
}

export interface DirectChatParams {
  settings: AppSettings;
  model: string;
  prompt: string;
  mentions: MentionAttachment[];
  images: ImageAttachment[];
  previousInteractionId?: string;
  historyFallback?: Array<{ role: string; content: string }>;
  signal?: AbortSignal;
  callbacks: StreamCallbacks;
}

function buildInputPayload(
  prompt: string,
  mentions: MentionAttachment[],
  images: ImageAttachment[],
  previousInteractionId?: string,
  historyFallback?: Array<{ role: string; content: string }>
): string | Array<Record<string, unknown>> {
  const parts: string[] = [];

  if (!previousInteractionId && historyFallback && historyFallback.length > 0) {
    const recent = historyFallback.slice(-8);
    const transcript = recent
      .map((m) => `${m.role === 'user' ? 'Usuário' : 'Antigravity'}: ${m.content}`)
      .join('\n\n');
    parts.push(`[Contexto recente da conversa]\n${transcript}`);
  }

  if (mentions.length > 0) {
    const mentionText = mentions
      .map((m) => {
        const body = m.content || m.preview || '';
        return `<anexo tipo="${m.type}" nome="${m.label}"${m.path ? ` caminho="${m.path}"` : ''}>\n${body}\n</anexo>`;
      })
      .join('\n\n');
    parts.push(mentionText);
  }

  parts.push(prompt);
  const fullText = parts.join('\n\n');

  if (images.length === 0) {
    return fullText;
  }

  const contentItems: Array<Record<string, unknown>> = [{ type: 'text', text: fullText }];
  for (const img of images) {
    contentItems.push({
      type: 'image',
      data: img.dataBase64,
      mime_type: img.mimeType,
    });
  }
  return contentItems;
}

export async function testGeminiApiKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  const key = apiKey.trim();
  if (!key) {
    return { ok: false, message: 'Informe uma Gemini API Key.' };
  }
  try {
    const res = await fetch(INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify({
        model: 'gemini-3.5-flash-lite',
        input: 'Responda apenas: OK',
        store: false,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, message: `Erro ${res.status}: ${errText.slice(0, 180)}` };
    }
    return { ok: true, message: 'Gemini API Key validada com sucesso.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Falha de rede ao validar chave.',
    };
  }
}

export async function streamGeminiDirect({
  settings,
  model,
  prompt,
  mentions,
  images,
  previousInteractionId,
  historyFallback,
  signal,
  callbacks,
}: DirectChatParams): Promise<void> {
  const apiKey = settings.geminiApiKey.trim();
  if (!apiKey) {
    throw new Error(
      'Nenhuma Gemini API Key configurada e o PC Bridge está offline. Abra Ajustes para configurar.'
    );
  }

  const modelDef = getModelOption(model);
  const inputPayload = buildInputPayload(
    prompt,
    mentions,
    images,
    previousInteractionId,
    historyFallback
  );

  const body: Record<string, unknown> = modelDef.isManagedAgent
    ? {
        agent: modelDef.id,
        input: inputPayload,
        environment: 'remote',
        stream: true,
        ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
      }
    : {
        model: modelDef.id,
        input: inputPayload,
        stream: true,
        ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
        ...(settings.systemInstruction.trim()
          ? { system_instruction: settings.systemInstruction.trim() }
          : {}),
        ...(settings.thinkingSummaries === 'auto'
          ? { generation_config: { thinking_summaries: 'auto' } }
          : {}),
      };

  if (!modelDef.isManagedAgent) {
    const tools: Array<Record<string, unknown>> = [];
    if (settings.enableGoogleSearch) tools.push({ type: 'google_search' });
    if (settings.enableCodeExecution) tools.push({ type: 'code_execution' });
    if (tools.length > 0) {
      body.tools = tools;
    }
  }

  const res = await fetch(INTERACTIONS_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
      'Api-Revision': '2026-05-20',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const errBody = await res.text();
    if (res.status === 401 || res.status === 403) {
      throw new Error('Gemini API Key inválida ou sem permissão (401/403).');
    }
    if (res.status === 429) {
      throw new Error('Limite de requisições da Gemini API atingido (429). Tente em instantes.');
    }
    throw new Error(`Erro Gemini API (${res.status}): ${errBody.slice(0, 220)}`);
  }

  if (!res.body) {
    throw new Error('Resposta sem stream da Gemini API.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSSEParser();
  const stepMap = new Map<number, AgentStep>();

  const handlePayload = (rawJson: string) => {
    if (!rawJson || rawJson === '[DONE]') return;
    let payload: Record<string, any>;
    try {
      payload = JSON.parse(rawJson);
    } catch {
      return;
    }

    const eventType = payload.event_type as string | undefined;

    if (eventType === 'interaction.created' && payload.interaction?.id) {
      callbacks.onInteractionId?.(payload.interaction.id);
      return;
    }

    if (eventType === 'step.start') {
      const idx = typeof payload.index === 'number' ? payload.index : stepMap.size;
      const step = payload.step;
      if (!step) return;

      if (step.type === 'thought' && Array.isArray(step.summary)) {
        for (const item of step.summary) {
          if (item?.type === 'text' && item.text) {
            callbacks.onThoughtDelta?.(item.text);
          }
        }
      } else if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === 'text' && item.text) {
            callbacks.onTextDelta?.(item.text);
          }
        }
      } else if (step.type === 'google_search_call') {
        const agentStep: AgentStep = {
          id: step.id || `step_${idx}`,
          kind: 'search',
          title: 'Google Search',
          status: 'running',
          input: step.arguments?.queries ? JSON.stringify(step.arguments.queries) : undefined,
        };
        stepMap.set(idx, agentStep);
        callbacks.onStep?.(agentStep);
      } else if (step.type === 'code_execution_call') {
        const agentStep: AgentStep = {
          id: step.id || `step_${idx}`,
          kind: 'code',
          title: 'Execução de Código (Sandbox)',
          status: 'running',
          input: step.arguments?.code,
        };
        stepMap.set(idx, agentStep);
        callbacks.onStep?.(agentStep);
      } else if (step.type === 'google_search_result' || step.type === 'code_execution_result') {
        const agentStep: AgentStep = {
          id: step.call_id || `step_${idx}`,
          kind: step.type.startsWith('google_search') ? 'search' : 'code',
          title: step.type.startsWith('google_search') ? 'Google Search' : 'Execução de Código (Sandbox)',
          status: 'done',
          output: typeof step.result === 'string' ? step.result : JSON.stringify(step.result ?? ''),
        };
        callbacks.onStep?.(agentStep);
      }
      return;
    }

    if (eventType === 'step.delta') {
      const idx = typeof payload.index === 'number' ? payload.index : -1;
      const delta = payload.delta;
      if (!delta) return;

      if (delta.type === 'thought_summary' && delta.content?.type === 'text' && delta.content.text) {
        callbacks.onThoughtDelta?.(delta.content.text);
      } else if (delta.type === 'text' && delta.text) {
        callbacks.onTextDelta?.(delta.text);
      } else if (delta.type === 'google_search_call' && idx >= 0) {
        const existing = stepMap.get(idx);
        if (existing) {
          existing.input = JSON.stringify(delta.arguments?.queries ?? delta.arguments ?? '');
          callbacks.onStep?.({ ...existing });
        }
      } else if (delta.type === 'code_execution_call' && idx >= 0) {
        const existing = stepMap.get(idx);
        if (existing && delta.arguments?.code) {
          existing.input = (existing.input ?? '') + delta.arguments.code;
          callbacks.onStep?.({ ...existing });
        }
      }
      return;
    }

    if (eventType === 'step.stop') {
      const idx = typeof payload.index === 'number' ? payload.index : -1;
      const existing = stepMap.get(idx);
      if (existing && existing.status === 'running') {
        existing.status = 'done';
        callbacks.onStep?.({ ...existing });
      }
      return;
    }

    if (eventType === 'interaction.completed') {
      const interaction = payload.interaction;
      if (interaction?.id) {
        callbacks.onInteractionId?.(interaction.id);
      }
      if (interaction?.usage) {
        callbacks.onUsage?.({
          totalTokens: interaction.usage.total_tokens,
          inputTokens: interaction.usage.total_input_tokens,
          outputTokens: interaction.usage.total_output_tokens,
          thoughtTokens: interaction.usage.total_thought_tokens,
        });
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    for (const evt of parser.push(chunk)) {
      handlePayload(evt.data);
    }
  }
  for (const evt of parser.flush()) {
    handlePayload(evt.data);
  }
}
