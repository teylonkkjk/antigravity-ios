# Antigravity Mobile for iOS

Interface móvel estilo **Antigravity 2.0** para iPhone (React 19 + TypeScript + Vite + Capacitor 8), com arquitetura **híbrida**:

1. **Modo Ponte PC (Wi-Fi ou Tailscale 4G/5G):** Conecta ao seu notebook Windows via `bridge/server.py`, dando ao agente acesso real aos seus workspaces, arquivos (`@arquivo`, `@git-status`), terminal PowerShell (`/shell`) e ferramentas autônomas (`list_workspace_files`, `read_workspace_file`, `search_in_workspace`, `write_workspace_file`, `run_powershell`).
2. **Modo Direto no iPhone (Standalone):** Quando o notebook estiver desligado, alterna automaticamente para a **Gemini Interactions API** direto do iPhone, com streaming de raciocínio (`thinking_summaries`), Google Search, Code Execution, envio de fotos/prints e **Antigravity Cloud Agent** (`antigravity-preview-09-2026`).

---

## 1. Gerar e instalar o `.ipa` no iPhone

O repositório já inclui a workflow `.github/workflows/build-ios-ipa.yml` configurada para compilar um `.ipa` sem necessidade de Mac local:

1. Crie um repositório no GitHub e faça `git push` desta pasta para a branch `main`.
2. No GitHub, abra **Actions → Build iOS Unsigned IPA** (ou aguarde o build automático).
3. Baixe o artefato **`Antigravity-iOS-ipa`** (`Antigravity-iOS.ipa`).
4. Instale no iPhone usando **Sideloadly**, **AltStore** ou **SideStore**.

### Desenvolvimento local (Web / Safari)

```bash
npm install
npm run typecheck
npm run test
npm run build
npx cap sync ios
```

---

## 2. Iniciar a Ponte PC no Windows

1. Dê duplo clique em `bridge/Iniciar-Antigravity-Bridge.bat`.
2. Copie a **URL Wi-Fi Local** (`http://192.168.x.x:8787`) ou **URL Tailscale** (`http://100.x.x.x:8787`) e o **PIN de 6 dígitos**.
3. No app **Antigravity** no iPhone, toque no badge de status no topo (ou em **Menu → Ajustes & Ponte PC**), cole a URL e o PIN e toque em **Testar Ponte PC**.
4. Na primeira execução no Windows, permita o acesso no Firewall para redes privadas.

### Acessar fora de casa (4G/5G)
- Instale o **Tailscale** gratuito no Windows e no iPhone com a mesma conta.
- Use o IP `100.x.x.x:8787` exibido na janela da Ponte PC.

---

## 3. Modelos suportados

- `gemini-4-hydrogen` (Padrão)
- `gemini-4-argon` (Programação interativa)
- `gemini-4-carbon` (Arquitetura e bugs complexos)
- `gemini-3.5-flash-lite` (Ultra-rápido)
- `antigravity-preview-09-2026` (Antigravity Cloud Agent em VM remota)
