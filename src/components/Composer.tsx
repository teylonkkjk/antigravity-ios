import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  AtSign,
  Brain,
  FileCode2,
  FolderGit2,
  ImagePlus,
  MessageSquare,
  Slash,
  Sparkles,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import {
  getGitContext,
  readWorkspaceFile,
  searchWorkspaceFiles,
} from '../services/pcBridgeClient';
import type {
  AppSettings,
  Conversation,
  ImageAttachment,
  MentionAttachment,
} from '../types/antigravity';
import { detectComposerTrigger, SLASH_COMMANDS } from '../utils/composerParser';

interface ComposerProps {
  settings: AppSettings;
  pcOnline: boolean;
  activeWorkspace: string;
  conversations: Conversation[];
  activeConversationId: string;
  isStreaming: boolean;
  onToggleThinking: () => void;
  onSend: (text: string, mentions: MentionAttachment[], images: ImageAttachment[]) => void;
  onStop: () => void;
}

export function Composer({
  settings,
  pcOnline,
  activeWorkspace,
  conversations,
  activeConversationId,
  isStreaming,
  onToggleThinking,
  onSend,
  onStop,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [cursorPos, setCursorPos] = useState(0);
  const [mentions, setMentions] = useState<MentionAttachment[]>([]);
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const trigger = useMemo(() => detectComposerTrigger(text, cursorPos), [text, cursorPos]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [text]);

  useEffect(() => {
    if (!trigger || trigger.type !== 'mention' || !pcOnline || !activeWorkspace) {
      setWorkspaceFiles([]);
      return;
    }
    let cancelled = false;
    setLoadingFiles(true);
    const timer = setTimeout(async () => {
      try {
        const files = await searchWorkspaceFiles(
          settings.pcBridgeUrl,
          settings.pcBridgePin,
          activeWorkspace,
          trigger.query
        );
        if (!cancelled) setWorkspaceFiles(files);
      } catch {
        if (!cancelled) setWorkspaceFiles([]);
      } finally {
        if (!cancelled) setLoadingFiles(false);
      }
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trigger, pcOnline, activeWorkspace, settings.pcBridgeUrl, settings.pcBridgePin]);

  const filteredSlash = useMemo(() => {
    if (!trigger || trigger.type !== 'slash') return [];
    return SLASH_COMMANDS.filter(
      (c) =>
        c.command.slice(1).toLowerCase().includes(trigger.query) ||
        c.label.toLowerCase().includes(trigger.query)
    );
  }, [trigger]);

  const filteredSnippets = useMemo(() => {
    if (!trigger || trigger.type !== 'mention') return [];
    return settings.savedSnippets.filter((s) =>
      s.title.toLowerCase().includes(trigger.query)
    );
  }, [trigger, settings.savedSnippets]);

  const filteredConversations = useMemo(() => {
    if (!trigger || trigger.type !== 'mention') return [];
    return conversations
      .filter((c) => c.id !== activeConversationId && c.messages.length > 0)
      .filter((c) => c.title.toLowerCase().includes(trigger.query))
      .slice(0, 4);
  }, [trigger, conversations, activeConversationId]);

  const removeTriggerToken = (replacement = '') => {
    if (!trigger) return;
    const next = text.slice(0, trigger.startIndex) + replacement + text.slice(trigger.endIndex);
    setText(next);
    const nextPos = trigger.startIndex + replacement.length;
    setCursorPos(nextPos);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const handleSelectSlash = (template: string) => {
    removeTriggerToken(template);
  };

  const attachMention = (item: MentionAttachment) => {
    setMentions((prev) => {
      if (prev.some((m) => m.label === item.label && m.type === item.type)) return prev;
      return [...prev, item];
    });
    removeTriggerToken('');
  };

  const handlePickFile = async (relPath: string) => {
    let preview = '';
    try {
      const data = await readWorkspaceFile(
        settings.pcBridgeUrl,
        settings.pcBridgePin,
        activeWorkspace,
        relPath
      );
      preview = data.content;
    } catch {
      preview = '';
    }
    attachMention({
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'file',
      label: relPath,
      path: relPath,
      content: preview,
    });
  };

  const handlePickGit = async () => {
    let summary = 'Git status do workspace ativo';
    try {
      const git = await getGitContext(
        settings.pcBridgeUrl,
        settings.pcBridgePin,
        activeWorkspace
      );
      summary = `Branch: ${git.branch}\n${git.summary}`;
    } catch {
      // fallback
    }
    attachMention({
      id: `m_git_${Date.now()}`,
      type: 'git',
      label: '@git-status',
      content: summary,
    });
  };

  const handleImageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList) return;
    const nextImages: ImageAttachment[] = [];
    for (const file of Array.from(fileList).slice(0, 4)) {
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      nextImages.push({
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        dataBase64: base64,
        previewUrl: dataUrl,
      });
    }
    setImages((prev) => [...prev, ...nextImages].slice(0, 4));
    e.target.value = '';
  };

  const handleSubmit = () => {
    const trimmed = text.trim();
    if ((!trimmed && images.length === 0 && mentions.length === 0) || isStreaming) {
      return;
    }
    onSend(trimmed || 'Analise os anexos enviados.', mentions, images);
    setText('');
    setCursorPos(0);
    setMentions([]);
    setImages([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const insertPrefix = (char: '/' | '@') => {
    const next = char === '/' ? '/' : text ? `${text.trimEnd()} @` : '@';
    setText(next);
    const pos = next.length;
    setCursorPos(pos);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(pos, pos);
      }
    });
  };

  return (
    <div className="ag-composer-wrap">
      {trigger?.type === 'slash' && filteredSlash.length > 0 && (
        <div className="ag-palette" role="listbox" aria-label="Comandos slash">
          <div className="ag-palette-header">Comandos Antigravity</div>
          {filteredSlash.map((cmd) => (
            <button
              key={cmd.command}
              type="button"
              className="ag-palette-item"
              onClick={() => handleSelectSlash(cmd.insertTemplate)}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--accent-2)' }}>
                  {cmd.command}{' '}
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                    · {cmd.label}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {cmd.description}
                </div>
              </div>
              {cmd.requiresPc && (
                <span
                  style={{
                    fontSize: 10.5,
                    padding: '2px 6px',
                    borderRadius: 6,
                    background: pcOnline ? 'var(--success-soft)' : 'var(--warning-soft)',
                    color: pcOnline ? 'var(--success)' : 'var(--warning)',
                    flexShrink: 0,
                  }}
                >
                  PC
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {trigger?.type === 'mention' && (
        <div className="ag-palette" role="listbox" aria-label="Menções de contexto">
          <div className="ag-palette-header">
            Mencionar Contexto {pcOnline && activeWorkspace ? `(${activeWorkspace})` : ''}
          </div>

          {pcOnline && activeWorkspace && (
            <button type="button" className="ag-palette-item" onClick={handlePickGit}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FolderGit2 size={15} style={{ color: 'var(--success)' }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>@git-status</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Branch atual, arquivos modificados e diff stat
                  </div>
                </div>
              </div>
            </button>
          )}

          {pcOnline && activeWorkspace && (
            <>
              {loadingFiles && (
                <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
                  Buscando arquivos no notebook...
                </div>
              )}
              {workspaceFiles.slice(0, 12).map((relPath) => (
                <button
                  key={relPath}
                  type="button"
                  className="ag-palette-item"
                  onClick={() => handlePickFile(relPath)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <FileCode2 size={15} style={{ color: 'var(--accent-2)', flexShrink: 0 }} />
                    <span
                      style={{
                        fontSize: 13,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {relPath}
                    </span>
                  </div>
                </button>
              ))}
            </>
          )}

          {filteredSnippets.map((snip) => (
            <button
              key={snip.id}
              type="button"
              className="ag-palette-item"
              onClick={() =>
                attachMention({
                  id: `m_snip_${snip.id}`,
                  type: 'snippet',
                  label: snip.title,
                  content: snip.content,
                })
              }
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={15} style={{ color: 'var(--accent)' }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{snip.title}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Snippet salvo
                  </div>
                </div>
              </div>
            </button>
          ))}

          {filteredConversations.map((conv) => (
            <button
              key={conv.id}
              type="button"
              className="ag-palette-item"
              onClick={() => {
                const summary = conv.messages
                  .slice(-4)
                  .map((m) => `${m.role}: ${m.content.slice(0, 400)}`)
                  .join('\n');
                attachMention({
                  id: `m_conv_${conv.id}`,
                  type: 'conversation',
                  label: conv.title,
                  content: summary,
                });
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MessageSquare size={15} style={{ color: 'var(--text-secondary)' }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{conv.title}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    Conversa anterior
                  </div>
                </div>
              </div>
            </button>
          ))}

          {!pcOnline && filteredSnippets.length === 0 && filteredConversations.length === 0 && (
            <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
              Conecte a Ponte PC para mencionar arquivos do seu notebook ou crie snippets em
              Ajustes.
            </div>
          )}
        </div>
      )}

      {(mentions.length > 0 || images.length > 0) && (
        <div className="ag-chips-row">
          {mentions.map((m) => (
            <span key={m.id} className="ag-chip">
              {m.type === 'git' ? (
                <FolderGit2 size={12} />
              ) : m.type === 'terminal' ? (
                <Terminal size={12} />
              ) : (
                <FileCode2 size={12} />
              )}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {m.label}
              </span>
              <button
                type="button"
                onClick={() => setMentions((prev) => prev.filter((item) => item.id !== m.id))}
                aria-label="Remover anexo"
              >
                <X size={13} />
              </button>
            </span>
          ))}
          {images.map((img) => (
            <div key={img.id} style={{ position: 'relative', display: 'inline-flex' }}>
              <img src={img.previewUrl} alt={img.name} className="ag-img-thumb" />
              <button
                type="button"
                onClick={() => setImages((prev) => prev.filter((item) => item.id !== img.id))}
                style={{
                  position: 'absolute',
                  top: -5,
                  right: -5,
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'var(--danger)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
                aria-label="Remover imagem"
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="ag-composer-box">
        <textarea
          ref={textareaRef}
          className="ag-textarea"
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setCursorPos(e.target.selectionStart ?? e.target.value.length);
          }}
          onClick={(e) =>
            setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? text.length)
          }
          onKeyUp={(e) =>
            setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? text.length)
          }
          onKeyDown={handleKeyDown}
          placeholder="Pergunte ao Antigravity... (/ comandos, @ contexto)"
        />

        <div className="ag-composer-toolbar">
          <div className="ag-toolbar-left">
            <button
              type="button"
              className="ag-tool-pill"
              onClick={() => insertPrefix('/')}
              title="Comandos slash"
            >
              <Slash size={13} />
            </button>
            <button
              type="button"
              className="ag-tool-pill"
              onClick={() => insertPrefix('@')}
              title="Mencionar arquivo ou snippet"
            >
              <AtSign size={13} />
            </button>
            <button
              type="button"
              className="ag-tool-pill"
              onClick={() => fileInputRef.current?.click()}
              title="Enviar foto ou print"
            >
              <ImagePlus size={14} />
            </button>
            <button
              type="button"
              className={`ag-tool-pill ${settings.thinkingSummaries === 'auto' ? 'active' : ''}`}
              onClick={onToggleThinking}
              title="Mostrar raciocínio do modelo"
            >
              <Brain size={13} />
              <span>Think</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={handleImageFiles}
            />
          </div>

          {isStreaming ? (
            <button
              type="button"
              className="ag-send-btn stop"
              onClick={onStop}
              aria-label="Parar geração"
            >
              <Square size={15} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              className="ag-send-btn"
              onClick={handleSubmit}
              disabled={!text.trim() && images.length === 0 && mentions.length === 0}
              aria-label="Enviar mensagem"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
