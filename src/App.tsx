import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Folder, GitBranch } from 'lucide-react';
import { ChatCanvas } from './components/ChatCanvas';
import { Composer } from './components/Composer';
import { ModelSheet } from './components/ModelSheet';
import { SettingsModal } from './components/SettingsModal';
import { SidebarDrawer } from './components/SidebarDrawer';
import { TopBar } from './components/TopBar';
import { streamGeminiDirect } from './services/geminiDirectClient';
import { resolveExecutionRoute } from './services/hybridRouter';
import {
  checkPcHealth,
  listLocalAntigravityConversations,
  listWorkspaces,
  runPcShell,
  searchWorkspaceFiles,
  streamPcBridgeChat,
} from './services/pcBridgeClient';
import {
  createNewConversation,
  loadActiveConversationId,
  loadConversations,
  loadSettings,
  saveActiveConversationId,
  saveConversations,
  saveSettings,
} from './storage/store';
import type {
  AgentStep,
  AppSettings,
  ChatMessage,
  ConnectionMode,
  Conversation,
  ImageAttachment,
  LocalAntigravityConversation,
  MentionAttachment,
  ModelId,
  PcHealthInfo,
  WorkspaceEntry,
} from './types/antigravity';
import { expandSlashCommand } from './utils/composerParser';

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const loaded = loadConversations();
    return loaded.length > 0 ? loaded : [createNewConversation(loadSettings().defaultModel)];
  });
  const [activeId, setActiveId] = useState<string>(() => {
    const saved = loadActiveConversationId();
    const loaded = loadConversations();
    if (saved && loaded.some((c) => c.id === saved)) return saved;
    return loaded[0]?.id ?? '';
  });

  const [pcHealth, setPcHealth] = useState<PcHealthInfo | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([]);
  const [localAntigravityConvs, setLocalAntigravityConvs] = useState<
    LocalAntigravityConversation[]
  >([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const activeConversation = useMemo(() => {
    return conversations.find((c) => c.id === activeId) ?? conversations[0];
  }, [conversations, activeId]);

  useEffect(() => {
    if (activeConversation && activeConversation.id !== activeId) {
      setActiveId(activeConversation.id);
    }
  }, [activeConversation, activeId]);

  useEffect(() => {
    saveSettings(settings);
    document.documentElement.setAttribute('data-theme', settings.theme);
    const fontMap = { sm: '14px', md: '15px', lg: '16.5px' };
    document.documentElement.style.setProperty('--chat-font-size', fontMap[settings.fontSize]);
  }, [settings]);

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    if (activeId) saveActiveConversationId(activeId);
  }, [activeId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2800);
  }, []);

  const refreshPcStatus = useCallback(async () => {
    if (settings.mode === 'direct_only' || !settings.pcBridgeUrl.trim()) {
      setPcHealth(null);
      return;
    }
    try {
      const info = await checkPcHealth(settings.pcBridgeUrl, settings.pcBridgePin);
      setPcHealth(info);
      const [ws, localConvs] = await Promise.all([
        listWorkspaces(settings.pcBridgeUrl, settings.pcBridgePin).catch(() => []),
        listLocalAntigravityConversations(settings.pcBridgeUrl, settings.pcBridgePin).catch(() => ({
          available: false,
          conversations: [],
        })),
      ]);
      setWorkspaces(ws);
      setLocalAntigravityConvs(localConvs.conversations);
    } catch {
      setPcHealth(null);
    }
  }, [settings.mode, settings.pcBridgeUrl, settings.pcBridgePin]);

  useEffect(() => {
    refreshPcStatus();
    const timer = setInterval(refreshPcStatus, 20000);
    return () => clearInterval(timer);
  }, [refreshPcStatus]);

  const route = useMemo(
    () =>
      resolveExecutionRoute({
        mode: settings.mode,
        pcOnline: Boolean(pcHealth?.ok),
        hasPcServerKey: Boolean(pcHealth?.hasServerApiKey),
        hasClientGeminiKey: Boolean(settings.geminiApiKey.trim()),
        model: activeConversation?.model ?? settings.defaultModel,
      }),
    [
      settings.mode,
      settings.geminiApiKey,
      settings.defaultModel,
      pcHealth,
      activeConversation?.model,
    ]
  );

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const updateConversation = useCallback(
    (convId: string, updater: (prev: Conversation) => Conversation) => {
      setConversations((prev) => prev.map((c) => (c.id === convId ? updater(c) : c)));
    },
    []
  );

  const handleNewChat = () => {
    if (isStreaming) abortRef.current?.abort();
    const next = createNewConversation(
      settings.defaultModel,
      activeConversation?.workspace ?? workspaces[0]?.name ?? ''
    );
    setConversations((prev) => [next, ...prev]);
    setActiveId(next.id);
  };

  const appendLocalSystemPair = (
    convId: string,
    userText: string,
    assistantText: string,
    steps?: AgentStep[]
  ) => {
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `msg_u_${now}`,
      role: 'user',
      content: userText,
      createdAt: now,
    };
    const botMsg: ChatMessage = {
      id: `msg_a_${now + 1}`,
      role: 'assistant',
      content: assistantText,
      createdAt: now + 1,
      steps,
    };
    updateConversation(convId, (c) => ({
      ...c,
      title: c.messages.length === 0 ? userText.slice(0, 40) : c.title,
      updatedAt: now + 1,
      messages: [...c.messages, userMsg, botMsg],
    }));
  };

  const handleSend = async (
    rawText: string,
    mentions: MentionAttachment[],
    images: ImageAttachment[]
  ) => {
    if (!activeConversation) return;
    const convId = activeConversation.id;
    const activeModel = activeConversation.model || settings.defaultModel;
    const activeWs = activeConversation.workspace || '';
    const trimmed = rawText.trim();

    // Handle local utility slash commands immediately
    if (trimmed === '/clear') {
      handleNewChat();
      return;
    }

    if (trimmed === '/status') {
      const statusMd = [
        '### Status do Antigravity Mobile',
        `- **Modo:** \`${settings.mode}\``,
        `- **Rota ativa:** \`${route.target}\` (${route.reason})`,
        `- **Modelo:** \`${activeModel}\``,
        `- **Ponte PC:** ${
          pcHealth?.ok
            ? `Online em \`${pcHealth.hostname}\` (${pcHealth.latencyMs}ms) · LAN \`${pcHealth.lanIp}\`${
                pcHealth.tailscaleIp ? ` · Tailscale \`${pcHealth.tailscaleIp}\`` : ''
              }`
            : 'Offline — abra `bridge/Iniciar-Antigravity-Bridge.bat` no Windows para conectar'
        }`,
        `- **Workspace ativo:** ${activeWs ? `\`${activeWs}\`` : 'Nenhum'}`,
        `- **Gemini API Key no iPhone:** ${settings.geminiApiKey.trim() ? 'Configurada' : 'Não configurada'}`,
      ].join('\n');
      appendLocalSystemPair(convId, trimmed, statusMd);
      return;
    }

    if (trimmed.startsWith('/files')) {
      if (!pcHealth?.ok || !activeWs) {
        appendLocalSystemPair(
          convId,
          trimmed,
          'Conecte a Ponte PC e selecione um workspace no menu lateral para listar arquivos.'
        );
        return;
      }
      const query = trimmed.slice('/files'.length).trim();
      const files = await searchWorkspaceFiles(
        settings.pcBridgeUrl,
        settings.pcBridgePin,
        activeWs,
        query
      );
      const listMd =
        files.length > 0
          ? `**Arquivos em \`${activeWs}\`**${query ? ` (filtro: \`${query}\`)` : ''}:\n\n` +
            files.slice(0, 40).map((f) => `- \`${f}\``).join('\n')
          : 'Nenhum arquivo encontrado com esse filtro.';
      appendLocalSystemPair(convId, trimmed, listMd);
      return;
    }

    if (trimmed.startsWith('/shell')) {
      const cmd = trimmed.slice('/shell'.length).trim();
      if (!pcHealth?.ok || !activeWs) {
        appendLocalSystemPair(
          convId,
          trimmed,
          'O comando `/shell` requer a Ponte PC online e um workspace selecionado.'
        );
        return;
      }
      if (!cmd) {
        appendLocalSystemPair(convId, trimmed, 'Uso: `/shell git status`');
        return;
      }
      try {
        const res = await runPcShell(settings.pcBridgeUrl, settings.pcBridgePin, activeWs, cmd);
        const output = [res.stdout, res.stderr].filter(Boolean).join('\n').trim() || '(sem saída)';
        appendLocalSystemPair(
          convId,
          trimmed,
          `Executado em \`${res.cwd}\` (exit ${res.exitCode}):\n\n\`\`\`text\n${output}\n\`\`\``,
          [
            {
              id: `sh_${Date.now()}`,
              kind: 'tool',
              title: 'run_powershell',
              status: res.exitCode === 0 ? 'done' : 'error',
              input: cmd,
              output,
            },
          ]
        );
      } catch (err) {
        appendLocalSystemPair(
          convId,
          trimmed,
          `Falha ao executar comando: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      return;
    }

    if (route.target === 'unconfigured') {
      showToast(route.reason);
      setSettingsOpen(true);
      return;
    }

    if (route.isFallback) {
      showToast('Notebook offline — usando Gemini API direto no iPhone.');
    }

    const { expandedPrompt } = expandSlashCommand(rawText);
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `msg_u_${now}`,
      role: 'user',
      content: rawText,
      createdAt: now,
      mentions: mentions.length > 0 ? mentions : undefined,
      images: images.length > 0 ? images : undefined,
    };

    const assistantId = `msg_a_${now + 1}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
      engine: route.target,
      model: activeModel,
    };

    const historySnapshot = activeConversation.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    updateConversation(convId, (c) => ({
      ...c,
      title: c.messages.length === 0 ? rawText.slice(0, 42) : c.title,
      updatedAt: now + 1,
      messages: [...c.messages, userMsg, assistantMsg],
    }));

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    const upsertAssistant = (updater: (m: ChatMessage) => ChatMessage) => {
      updateConversation(convId, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: c.messages.map((m) => (m.id === assistantId ? updater(m) : m)),
      }));
    };

    const callbacks = {
      onInteractionId: (interactionId: string) => {
        updateConversation(convId, (c) => ({ ...c, previousInteractionId: interactionId }));
      },
      onThoughtDelta: (delta: string) => {
        upsertAssistant((m) => ({ ...m, thinking: (m.thinking ?? '') + delta }));
      },
      onTextDelta: (delta: string) => {
        upsertAssistant((m) => ({ ...m, content: m.content + delta }));
      },
      onStep: (step: AgentStep) => {
        upsertAssistant((m) => {
          const existing = m.steps ?? [];
          const idx = existing.findIndex((s) => s.id === step.id);
          const nextSteps =
            idx >= 0
              ? existing.map((s, i) => (i === idx ? step : s))
              : [...existing, step];
          return { ...m, steps: nextSteps };
        });
      },
      onUsage: (usage: ChatMessage['usage']) => {
        upsertAssistant((m) => ({ ...m, usage }));
      },
    };

    try {
      if (route.target === 'pc-bridge') {
        await streamPcBridgeChat({
          settings,
          workspace: activeWs,
          model: activeModel,
          prompt: expandedPrompt,
          mentions,
          images,
          previousInteractionId: activeConversation.previousInteractionId,
          historyFallback: historySnapshot,
          signal: controller.signal,
          callbacks,
        });
      } else {
        await streamGeminiDirect({
          settings,
          model: activeModel,
          prompt: expandedPrompt,
          mentions,
          images,
          previousInteractionId: activeConversation.previousInteractionId,
          historyFallback: historySnapshot,
          signal: controller.signal,
          callbacks,
        });
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        upsertAssistant((m) => ({
          ...m,
          content: m.content || '_Geração interrompida._',
        }));
      } else {
        upsertAssistant((m) => ({
          ...m,
          error: err instanceof Error ? err.message : 'Erro inesperado durante a resposta.',
        }));
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleRegenerate = () => {
    if (!activeConversation || isStreaming) return;
    const msgs = activeConversation.messages;
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;

    const cutIdx = msgs.findIndex((m) => m.id === lastUser.id);
    updateConversation(activeConversation.id, (c) => ({
      ...c,
      messages: c.messages.slice(0, cutIdx),
      previousInteractionId: undefined,
    }));

    setTimeout(() => {
      handleSend(lastUser.content, lastUser.mentions ?? [], lastUser.images ?? []);
    }, 30);
  };

  if (!activeConversation) return null;

  const activeWsEntry = workspaces.find((w) => w.name === activeConversation.workspace);

  return (
    <div className="ag-shell">
      <TopBar
        model={activeConversation.model}
        route={route}
        onOpenDrawer={() => setDrawerOpen(true)}
        onOpenModelSheet={() => setModelSheetOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onNewChat={handleNewChat}
      />

      <div className="ag-context-bar">
        <div className="ag-context-chip" onClick={() => setDrawerOpen(true)} style={{ cursor: 'pointer' }}>
          <Folder size={13} style={{ color: 'var(--accent-2)', flexShrink: 0 }} />
          <span>
            {activeConversation.workspace
              ? activeConversation.workspace
              : pcHealth?.ok
              ? 'Selecionar workspace'
              : 'Sem workspace (modo iPhone)'}
          </span>
        </div>
        {activeWsEntry?.gitBranch && (
          <div className="ag-context-chip" style={{ color: 'var(--success)' }}>
            <GitBranch size={12} />
            <span>{activeWsEntry.gitBranch}</span>
          </div>
        )}
      </div>

      <ChatCanvas
        messages={activeConversation.messages}
        isStreaming={isStreaming}
        pcOnline={Boolean(pcHealth?.ok)}
        activeWorkspace={activeConversation.workspace}
        onSelectStarter={(prompt) => handleSend(prompt, [], [])}
        onRegenerate={handleRegenerate}
      />

      <Composer
        settings={settings}
        pcOnline={Boolean(pcHealth?.ok)}
        activeWorkspace={activeConversation.workspace}
        conversations={conversations}
        activeConversationId={activeConversation.id}
        isStreaming={isStreaming}
        onToggleThinking={() =>
          updateSettings({
            thinkingSummaries: settings.thinkingSummaries === 'auto' ? 'none' : 'auto',
          })
        }
        onSend={handleSend}
        onStop={() => abortRef.current?.abort()}
      />

      <SidebarDrawer
        open={drawerOpen}
        settings={settings}
        pcHealth={pcHealth}
        workspaces={workspaces}
        activeWorkspace={activeConversation.workspace}
        conversations={conversations}
        activeConversationId={activeConversation.id}
        localAntigravityConvs={localAntigravityConvs}
        onClose={() => setDrawerOpen(false)}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => setActiveId(id)}
        onTogglePinConversation={(id) =>
          updateConversation(id, (c) => ({ ...c, pinned: !c.pinned }))
        }
        onDeleteConversation={(id) => {
          setConversations((prev) => {
            const remaining = prev.filter((c) => c.id !== id);
            if (remaining.length === 0) {
              const fresh = createNewConversation(settings.defaultModel);
              setActiveId(fresh.id);
              return [fresh];
            }
            if (activeId === id) {
              setActiveId(remaining[0].id);
            }
            return remaining;
          });
        }}
        onSelectWorkspace={(workspace) =>
          updateConversation(activeConversation.id, (c) => ({ ...c, workspace }))
        }
        onChangeMode={(mode: ConnectionMode) => updateSettings({ mode })}
        onRefreshPc={refreshPcStatus}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <ModelSheet
        open={modelSheetOpen}
        activeModel={activeConversation.model}
        settings={settings}
        onClose={() => setModelSheetOpen(false)}
        onSelectModel={(model: ModelId) => {
          updateSettings({ defaultModel: model });
          updateConversation(activeConversation.id, (c) => ({
            ...c,
            model,
            previousInteractionId: undefined,
          }));
        }}
        onUpdateSettings={updateSettings}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        conversations={conversations}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={updateSettings}
        onRestoreBackup={(restoredSettings, restoredConvs) => {
          setSettings(restoredSettings);
          if (restoredConvs.length > 0) {
            setConversations(restoredConvs);
            setActiveId(restoredConvs[0].id);
          }
        }}
        onPcHealthUpdated={(ok) => {
          if (ok) refreshPcStatus();
          else setPcHealth(null);
        }}
      />

      {toast && <div className="ag-toast">{toast}</div>}
    </div>
  );
}
