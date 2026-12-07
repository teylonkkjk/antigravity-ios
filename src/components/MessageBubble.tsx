import React, { useState } from 'react';
import {
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  FolderGit2,
  Loader2,
  RotateCcw,
  Terminal,
  WrapText,
  AlertCircle,
  Search,
} from 'lucide-react';
import type { AgentStep, ChatMessage } from '../types/antigravity';
import {
  parseInlineMarkdown,
  parseMarkdownBlocks,
  tokenizeCodeLine,
  type InlineSegment,
} from '../utils/markdown';

function renderInline(segments: InlineSegment[]): React.ReactNode[] {
  return segments.map((seg, idx) => {
    switch (seg.type) {
      case 'bold':
        return <strong key={idx}>{seg.text}</strong>;
      case 'italic':
        return <em key={idx}>{seg.text}</em>;
      case 'strike':
        return <del key={idx}>{seg.text}</del>;
      case 'code':
        return (
          <code key={idx} className="ag-inline-code">
            {seg.text}
          </code>
        );
      case 'link':
        return (
          <a key={idx} href={seg.href} target="_blank" rel="noopener noreferrer">
            {seg.label}
          </a>
        );
      default:
        return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    }
  });
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const lines = code.split('\n');

  return (
    <div className="ag-codeblock">
      <div className="ag-codeblock-head">
        <span>{language || 'code'}</span>
        <div className="ag-codeblock-actions">
          <button
            type="button"
            className="ag-mini-btn"
            onClick={() => setWrap((w) => !w)}
            title="Quebrar linhas"
          >
            <WrapText size={12} />
            <span>{wrap ? 'NoWrap' : 'Wrap'}</span>
          </button>
          <button type="button" className="ag-mini-btn" onClick={handleCopy}>
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
        </div>
      </div>
      <pre className={wrap ? 'wrap' : undefined}>
        <code>
          {lines.map((line, lIdx) => (
            <React.Fragment key={lIdx}>
              {tokenizeCodeLine(line, language).map((tok, tIdx) =>
                tok.type === 'plain' ? (
                  <React.Fragment key={tIdx}>{tok.value}</React.Fragment>
                ) : (
                  <span key={tIdx} className={`tok-${tok.type}`}>
                    {tok.value}
                  </span>
                )
              )}
              {lIdx < lines.length - 1 ? '\n' : ''}
            </React.Fragment>
          ))}
        </code>
      </pre>
    </div>
  );
}

function MarkdownView({ text }: { text: string }) {
  const blocks = parseMarkdownBlocks(text);
  return (
    <div className="ag-md">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4';
            return <Tag key={idx}>{renderInline(parseInlineMarkdown(block.text))}</Tag>;
          }
          case 'paragraph':
            return (
              <p key={idx} style={{ whiteSpace: 'pre-wrap' }}>
                {renderInline(parseInlineMarkdown(block.text))}
              </p>
            );
          case 'code':
            return <CodeBlock key={idx} language={block.language} code={block.code} />;
          case 'blockquote':
            return (
              <blockquote key={idx} className={`ag-blockquote ${block.alertType ?? ''}`}>
                {block.alertType && (
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{block.alertType}</div>
                )}
                {block.lines.map((line, lIdx) => (
                  <div key={lIdx}>{renderInline(parseInlineMarkdown(line))}</div>
                ))}
              </blockquote>
            );
          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul';
            return (
              <ListTag key={idx}>
                {block.items.map((item, iIdx) => (
                  <li key={iIdx}>
                    {item.checked !== undefined ? (
                      <span style={{ marginRight: 6 }}>
                        {item.checked ? '☑' : '☐'}
                      </span>
                    ) : null}
                    {renderInline(parseInlineMarkdown(item.text))}
                  </li>
                ))}
              </ListTag>
            );
          }
          case 'table':
            return (
              <div key={idx} className="ag-table-wrap">
                <table>
                  <thead>
                    <tr>
                      {block.headers.map((h, hIdx) => (
                        <th key={hIdx}>{renderInline(parseInlineMarkdown(h))}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx}>{renderInline(parseInlineMarkdown(cell))}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'hr':
            return <hr key={idx} style={{ borderColor: 'var(--border-subtle)', opacity: 0.4 }} />;
          default:
            return null;
        }
      })}
    </div>
  );
}

function StepRow({ step }: { step: AgentStep }) {
  const [open, setOpen] = useState(false);
  const Icon =
    step.kind === 'search' ? Search : step.kind === 'code' ? FileCode2 : Terminal;

  return (
    <div className="ag-step-item">
      <div className="ag-step-head" onClick={() => setOpen((o) => !o)}>
        <div className="ag-step-title">
          <Icon size={14} style={{ color: 'var(--accent-2)', flexShrink: 0 }} />
          <span>{step.title}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {step.status === 'running' && (
            <Loader2 size={14} className="ag-pulse" style={{ color: 'var(--accent-2)' }} />
          )}
          {step.status === 'done' && <Check size={14} style={{ color: 'var(--success)' }} />}
          {step.status === 'error' && (
            <AlertCircle size={14} style={{ color: 'var(--danger)' }} />
          )}
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </div>
      </div>
      {open && (step.input || step.output) && (
        <div className="ag-step-io">
          {step.input ? `Input:\n${step.input}\n\n` : ''}
          {step.output ? `Output:\n${step.output}` : ''}
        </div>
      )}
    </div>
  );
}

interface MessageBubbleProps {
  message: ChatMessage;
  isStreaming: boolean;
  isLastAssistant: boolean;
  onRegenerate?: () => void;
}

export function MessageBubble({
  message,
  isStreaming,
  isLastAssistant,
  onRegenerate,
}: MessageBubbleProps) {
  const [thinkingOpen, setThinkingOpen] = useState(isStreaming && !message.content);
  const [copiedMsg, setCopiedMsg] = useState(false);

  if (message.role === 'user') {
    return (
      <div className="ag-msg-row user">
        {message.mentions && message.mentions.length > 0 && (
          <div className="ag-chips-row" style={{ justifyContent: 'flex-end', marginBottom: 2 }}>
            {message.mentions.map((m) => (
              <span key={m.id} className="ag-chip" style={{ fontSize: 11.5 }}>
                {m.type === 'git' ? <FolderGit2 size={12} /> : <FileCode2 size={12} />}
                <span>{m.label}</span>
              </span>
            ))}
          </div>
        )}
        {message.images && message.images.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {message.images.map((img) => (
              <img key={img.id} src={img.previewUrl} alt={img.name} className="ag-img-thumb" />
            ))}
          </div>
        )}
        <div className="ag-user-bubble">{message.content}</div>
      </div>
    );
  }

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="ag-msg-row assistant">
      <div className="ag-assistant-card">
        <div className="ag-assistant-header">
          <span className="ag-avatar-mini">A</span>
          <span>Antigravity</span>
          {isStreaming && (
            <span className="ag-pulse" style={{ color: 'var(--accent-2)', fontSize: 11 }}>
              • gerando...
            </span>
          )}
        </div>

        {message.thinking && (
          <div className="ag-collapse-card">
            <button
              type="button"
              className="ag-collapse-trigger"
              onClick={() => setThinkingOpen((o) => !o)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Brain size={14} style={{ color: 'var(--accent)' }} />
                <span>Raciocínio</span>
                {isStreaming && !message.content && (
                  <Loader2 size={12} className="ag-pulse" />
                )}
              </span>
              {thinkingOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {thinkingOpen && <div className="ag-collapse-body">{message.thinking}</div>}
          </div>
        )}

        {message.steps && message.steps.length > 0 && (
          <div className="ag-steps-list">
            {message.steps.map((step) => (
              <StepRow key={step.id} step={step} />
            ))}
          </div>
        )}

        {message.content ? (
          <MarkdownView text={message.content} />
        ) : isStreaming ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }} className="ag-pulse">
            Pensando...
          </div>
        ) : null}

        {message.error && <div className="ag-error-banner">{message.error}</div>}

        {!isStreaming && (
          <div className="ag-msg-footer">
            <span>
              {[
                message.model,
                message.engine === 'pc-bridge'
                  ? 'PC Bridge'
                  : message.engine === 'antigravity-cloud'
                  ? 'Cloud VM'
                  : message.engine === 'gemini-direct'
                  ? 'Gemini API'
                  : null,
                message.usage?.totalTokens ? `${message.usage.totalTokens} tokens` : null,
              ]
                .filter(Boolean)
                .join(' • ')}
            </span>
            <div className="ag-msg-actions">
              {message.content && (
                <button type="button" className="ag-mini-btn" onClick={handleCopyAll}>
                  {copiedMsg ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedMsg ? 'Copiado' : 'Copiar'}</span>
                </button>
              )}
              {isLastAssistant && onRegenerate && (
                <button type="button" className="ag-mini-btn" onClick={onRegenerate}>
                  <RotateCcw size={12} />
                  <span>Regerar</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
