import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Code2, Cpu, FolderOpen, Sparkles, Terminal } from 'lucide-react';
import type { ChatMessage } from '../types/antigravity';
import { MessageBubble } from './MessageBubble';

interface ChatCanvasProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  pcOnline: boolean;
  activeWorkspace: string;
  onSelectStarter: (prompt: string) => void;
  onRegenerate: () => void;
}

export function ChatCanvas({
  messages,
  isStreaming,
  pcOnline,
  activeWorkspace,
  onSelectStarter,
  onRegenerate,
}: ChatCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const scrollToBottom = (smooth = true) => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180) {
      scrollToBottom(false);
    }
  }, [messages, isStreaming]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distance > 220);
  };

  const starters = pcOnline
    ? [
        {
          icon: FolderOpen,
          title: 'Explorar workspace ativo',
          sub: `Resumir arquitetura de ${activeWorkspace || 'seu projeto'}`,
          prompt:
            'Analise os principais arquivos do workspace ativo e me dê um resumo objetivo da arquitetura e próximos passos.',
        },
        {
          icon: Terminal,
          title: 'Rodar testes / git status',
          sub: 'Verificar saúde do repositório no notebook',
          prompt: '/plan Verifique git status e rode os testes ou typecheck deste projeto no PC.',
        },
        {
          icon: Code2,
          title: 'Revisar código com /review',
          sub: 'Buscar bugs, edge cases e melhorias',
          prompt: '/review Faça uma revisão técnica dos arquivos principais do workspace atual.',
        },
        {
          icon: Sparkles,
          title: 'Nova feature guiada',
          sub: 'Planejar e implementar direto pelo iPhone',
          prompt: '/plan Quero adicionar uma nova funcionalidade neste projeto. Me ajude a planejar.',
        },
      ]
    : [
        {
          icon: Cpu,
          title: 'Planejar um projeto iOS / Web',
          sub: 'Arquitetura limpa com Gemini 4 Hydrogen',
          prompt: '/plan Projete a arquitetura ideal para um novo app React + Capacitor no iOS.',
        },
        {
          icon: Code2,
          title: 'Debugar um erro de código',
          sub: 'Cole um stack trace ou print da tela',
          prompt: '/debug Vou colar um erro abaixo para investigarmos a causa raiz:',
        },
        {
          icon: Sparkles,
          title: 'Revisar snippet ou PR',
          sub: 'Use @ para anexar snippets salvos',
          prompt: '/review Revise o código que vou enviar buscando bugs e melhorias de performance.',
        },
        {
          icon: Terminal,
          title: 'Conectar ao meu notebook Windows',
          sub: 'Veja como parear via Wi-Fi ou Tailscale',
          prompt: '/status',
        },
      ];

  let lastAssistantIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      lastAssistantIdx = i;
      break;
    }
  }

  return (
    <>
      <main ref={containerRef} className="ag-canvas" onScroll={handleScroll}>
        {messages.length === 0 ? (
          <div className="ag-empty">
            <div className="ag-orbit-logo">
              <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
                <circle cx="18" cy="18" r="5.5" fill="url(#agGrad)" />
                <ellipse
                  cx="18"
                  cy="18"
                  rx="14"
                  ry="6.5"
                  transform="rotate(-28 18 18)"
                  stroke="url(#agGrad)"
                  strokeWidth="2.2"
                />
                <ellipse
                  cx="18"
                  cy="18"
                  rx="14"
                  ry="6.5"
                  transform="rotate(32 18 18)"
                  stroke="rgba(255,255,255,0.42)"
                  strokeWidth="1.5"
                />
                <defs>
                  <linearGradient id="agGrad" x1="4" y1="4" x2="32" y2="32">
                    <stop stopColor="#818CF8" />
                    <stop offset="1" stopColor="#38BDF8" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
            <h1>Antigravity Mobile</h1>
            <p>
              {pcOnline
                ? `Conectado ao notebook${activeWorkspace ? ` em ${activeWorkspace}` : ''}. Use / para comandos ou @ para mencionar arquivos reais.`
                : 'Modo Híbrido pronto para iPhone. Use / para comandos, @ para snippets ou conecte a Ponte PC para controlar seus workspaces.'}
            </p>
            <div className="ag-starters">
              {starters.map((s) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.title}
                    type="button"
                    className="ag-starter-btn"
                    onClick={() => onSelectStarter(s.prompt)}
                  >
                    <Icon size={18} style={{ color: 'var(--accent-2)', marginTop: 2, flexShrink: 0 }} />
                    <div>
                      <div className="ag-starter-title">{s.title}</div>
                      <div className="ag-starter-sub">{s.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              isStreaming={isStreaming && idx === messages.length - 1 && msg.role === 'assistant'}
              isLastAssistant={idx === lastAssistantIdx}
              onRegenerate={onRegenerate}
            />
          ))
        )}
      </main>

      {showScrollBtn && (
        <button
          type="button"
          className="ag-scroll-down-btn"
          onClick={() => scrollToBottom(true)}
          aria-label="Ir para o fim da conversa"
        >
          <ArrowDown size={17} />
        </button>
      )}
    </>
  );
}
