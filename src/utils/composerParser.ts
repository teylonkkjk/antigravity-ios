export interface SlashCommandDef {
  command: string;
  label: string;
  description: string;
  requiresPc?: boolean;
  localOnly?: boolean;
  insertTemplate: string;
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  {
    command: '/plan',
    label: 'Planejar tarefa',
    description: 'Cria plano passo a passo antes de implementar.',
    insertTemplate: '/plan ',
  },
  {
    command: '/review',
    label: 'Code Review',
    description: 'Revisa código buscando bugs, segurança e edge cases.',
    insertTemplate: '/review ',
  },
  {
    command: '/debug',
    label: 'Investigar bug',
    description: 'Analisa causa raiz e sugere correção objetiva.',
    insertTemplate: '/debug ',
  },
  {
    command: '/refactor',
    label: 'Refatorar',
    description: 'Melhora clareza e estrutura mantendo comportamento.',
    insertTemplate: '/refactor ',
  },
  {
    command: '/explain',
    label: 'Explicar código',
    description: 'Explica fluxo, arquitetura ou trecho selecionado.',
    insertTemplate: '/explain ',
  },
  {
    command: '/shell',
    label: 'Executar PowerShell',
    description: 'Roda comando direto no workspace ativo do PC.',
    requiresPc: true,
    localOnly: true,
    insertTemplate: '/shell ',
  },
  {
    command: '/files',
    label: 'Listar arquivos',
    description: 'Lista arquivos do workspace conectado no PC.',
    requiresPc: true,
    localOnly: true,
    insertTemplate: '/files ',
  },
  {
    command: '/status',
    label: 'Status do sistema',
    description: 'Mostra diagnóstico da Ponte PC, modelo e tokens.',
    localOnly: true,
    insertTemplate: '/status',
  },
  {
    command: '/clear',
    label: 'Nova conversa',
    description: 'Limpa o canvas abrindo uma nova sessão.',
    localOnly: true,
    insertTemplate: '/clear',
  },
];

export interface ComposerTrigger {
  type: 'slash' | 'mention';
  query: string;
  startIndex: number;
  endIndex: number;
}

export function detectComposerTrigger(text: string, cursorPos: number): ComposerTrigger | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safeCursor);

  // Leading slash command (must start at beginning of text with no spaces yet)
  const slashMatch = before.match(/^(\/[a-zA-Z0-9_-]*)$/);
  if (slashMatch) {
    return {
      type: 'slash',
      query: slashMatch[1].slice(1).toLowerCase(),
      startIndex: 0,
      endIndex: safeCursor,
    };
  }

  // @mention anywhere after start or whitespace
  const mentionMatch = before.match(/(?:^|\s)(@[^\s@]*)$/);
  if (mentionMatch) {
    const token = mentionMatch[1];
    const startIndex = safeCursor - token.length;
    return {
      type: 'mention',
      query: token.slice(1).toLowerCase(),
      startIndex,
      endIndex: safeCursor,
    };
  }

  return null;
}

export interface ExpandedSlashPrompt {
  command: string | null;
  argument: string;
  expandedPrompt: string;
}

export function expandSlashCommand(rawText: string): ExpandedSlashPrompt {
  const trimmed = rawText.trim();
  const match = trimmed.match(/^(\/[a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
  if (!match) {
    return { command: null, argument: trimmed, expandedPrompt: trimmed };
  }

  const command = match[1].toLowerCase();
  const argument = (match[2] ?? '').trim();

  switch (command) {
    case '/plan':
      return {
        command,
        argument,
        expandedPrompt: `[MODO PLANEJAMENTO ANTIGRAVITY]\nAntes de escrever código final, estruture um plano claro por etapas (arquitetura, arquivos afetados, riscos e verificação) para:\n${argument || 'a tarefa atual'}`,
      };
    case '/review':
      return {
        command,
        argument,
        expandedPrompt: `[MODO CODE REVIEW]\nFaça uma revisão rigorosa procurando bugs, falhas de segurança, race conditions, duplicação e casos de borda. Liste achados por severidade:\n${argument || 'analisar os arquivos anexados'}`,
      };
    case '/debug':
      return {
        command,
        argument,
        expandedPrompt: `[MODO DEBUG]\nInvestigue a causa raiz passo a passo, valide hipóteses e apresente a correção exata com explicação curta:\n${argument || 'analisar erro atual'}`,
      };
    case '/refactor':
      return {
        command,
        argument,
        expandedPrompt: `[MODO REFATORAÇÃO]\nRefatore o código para melhorar legibilidade, modularidade e tipagem sem alterar o comportamento esperado:\n${argument || 'refatorar arquivos anexados'}`,
      };
    case '/explain':
      return {
        command,
        argument,
        expandedPrompt: `[MODO EXPLICAÇÃO]\nExplique de forma didática e técnica a arquitetura, fluxo de dados e decisões do código:\n${argument || 'explicar arquivos anexados'}`,
      };
    default:
      return {
        command,
        argument,
        expandedPrompt: trimmed,
      };
  }
}
