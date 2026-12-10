# 🧠 CrossMem v1.8 — Um único cérebro local para todos os seus apps de código com IA

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-instalação-rápida)
[![Languages](https://img.shields.io/badge/idiomas%20UI-12-8b5cf6.svg)](#-principais-recursos-na-v18)
[![Zero Binary Patching](https://img.shields.io/badge/Binários%20IDE-Somente%20leitura%20(Zero%20patching)-8b5cf6.svg)](#-privacidade-e-segurança)
[![Donate Tribute](https://img.shields.io/badge/💜_Apoiar-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Idiomas do README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <strong>Português (BR)</strong> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 Instalador em 1 prompt para agentes (zero terminal)</a>
</p>

> **Busca offline multi-IDE em `<50 ms`, Memória de Projeto IA em 3 planos («Chronicle»), Entidades Nativas de Projeto, Branches de chat com mesclagem de conflitos, Smart `/compact` e indexação preguiçosa de mídia — compartilhados entre AntiGravity 2.0, OpenAI Codex Desktop e Claude Desktop / Code.**
>
> - **100% local e somente leitura nos logs das IDEs** — zero sincronização na nuvem, zero telemetria, zero patching de binários.
> - **Interface unificada 1:1 em todas as IDEs** — exatamente a mesma barra superior fixa do [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2), incorporada nativamente no **Codex Desktop**, **Claude Desktop**, **Cursor** (SEP-1865 MCP App `ui://`), **AntiGravity Sidecar** e WebUI local (`127.0.0.1:39229`), em **12 idiomas**.
> - **Vínculo estrito ao chat ativo** — abrir o CrossMem no Codex ou no Claude vincula-se estritamente ao chat e projeto ativos daquela IDE (zero vazamento de sessões do AntiGravity).
>
> **🚀 Usa Google AntiGravity 2.0 e também quer tradução da IDE para 12 idiomas + barras de cota `5h/1w`?** O CrossMem v1.8 já vem integrado dentro do [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## 🖼️ Prévias da interface unificada 1:1 (v1.8)

*(Renderizadas ao vivo em workspaces de demonstração sintéticos e limpos — zero dados pessoais.)*

### Barra superior fixa + Memória do projeto, projetos nativos e branches do chat (dentro do Codex)
![Interface unificada do CrossMem v1.7](../assets/previews/pt-BR/unified.webp)

### Busca multi-IDE flexível (`Todos / Projeto / Chat atual` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (pt-BR)](../assets/previews/pt-BR/search.webp)

### Central de modelos, descoberta CLI ao vivo, pool de chaves Gemini API e tooltips ricos `?`
<table><tr><td width="50%"><img src="../assets/previews/pt-BR/search-settings.webp" alt="CrossMem v1.8 Search Settings (pt-BR)" /></td><td width="50%"><img src="../assets/previews/pt-BR/models.webp" alt="Modelos e tooltips do CrossMem v1.7" /></td></tr></table>

---

## ⚡ Instalação rápida

### Opção 1 — Sem terminal (1 mensagem em qualquer chat de IA)
Cole isto no **Codex**, **Claude Code**, **Cursor** ou **AntiGravity**:
```text
Instale e configure o CrossMem seguindo https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Opção 2 — Instalação em 1 linha no terminal
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS e Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Requisito:** Node.js **`>= 22.5.0`** (usa o `node:sqlite` nativo, zero addons C++ nativos, apenas 2 dependências de runtime: `@modelcontextprotocol/sdk` e `zod`). Reinicie sua IDE uma vez após a instalação.

### ⚡ Abertura em 1 clique dentro da IDE
- **Codex Desktop / CLI:** clique no card da skill **`$crossmem`**, digite `/prompts:crossmem` ou peça *«abra o CrossMem»*.
- **Claude Code / Desktop:** digite **`/crossmem`** ou escolha o prompt MCP `crossmem`.
- **Alternativa no navegador (qualquer cliente):** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`.

---

## 🧩 O que vem dentro (0 chaves API vs. motor de IA opcional)

Tudo fica em um único banco SQLite local (`~/.crossmem/memory.db`, modo WAL):

| Recurso | Funciona com **0 chaves API**? | Padrão | Onde você usa |
| :--- | :---: | :---: | :--- |
| **Busca flexível multi-IDE (`<50 ms`)** — `Todos / Projeto / Chat atual` + multisseleção `AGY · Codex · Claude` + `Você / IA` + Subagentes + **Narrow-First** `SKILL.md` | ✅ **Sim (100% offline)** | Ativado | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **Vetores semânticos e Rerank de precisão** — índice compartilhado no PC (**ONNX CPU / Ollama GPU / Gemini API**) + Rerank por IDE (**Gemini Decision / Ollama offline / API LLM**) | ✅ **ONNX / Ollama 100% offline** | Opt-in | Configurações (`🔍 Buscar`) · MCP · UI |
| **Grafo de relações entre IDEs** — conecta sessões por arquivos editados, símbolos de código e citações em comum | ✅ **Sim (100% offline)** | Ativado | MCP (`memory_related`) |
| **Leitor exato de turnos e redator de segredos** — mascara chaves, senhas, credenciais em URLs e blobs `base64` | ✅ **Sim (100% offline)** | Ativado | MCP (`memory_read_turns`) |
| **Índice preguiçoso de mídia e docs (`L0/L1/L2`)** — prints, PDFs e áudios deduplicados por SHA-256 | ✅ Metadados offline · Vision opcional | Ativado | MCP (`memory_media`) · UI (`🖼️`) |
| **UI unificada 1:1 (12 idiomas)** — barra superior fixa, vínculo estrito ao chat da IDE e tooltips `?` detalhados | ✅ **Sim (100% local)** | Ativado | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **Memória de Projeto IA «Chronicle» (BETA)** — projetos nativos AGY/Codex, isolamento autônomo, **Branches do chat e «↗ Mesclar branch»**, hooks delta | 🤖 Gemini API grátis (`0%` cota IDE), CLI ou Ollama | **Desativado** *(opt-in)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · Hooks |
| **Smart `/compact` (BETA)** — extrai teses atômicas + mídia `L0` para você escolher `Completo / 1 linha / Remover` | 🤖 Gemini API grátis, CLI, Ollama, OpenAI ou Claude | Pronto | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 Principais recursos na `v1.8`

### 1. Busca flexível multi-IDE, perfis por IDE e Embeddings / Rerank plugáveis
- **Escopo exato e combinações multi-IDE direto na UI de busca:** filtre na hora por **`Todos os chats | Projeto | Chat atual`**, combine qualquer conjunto de IDEs (**`AGY · Codex · Claude`**) e refine por autor (**`Todos | Você | IA`**) ou **`☑ Subagentes`**.
- **Skill de agente Narrow-First (`SKILL.md`):** os agentes buscam automaticamente do mais restrito ao mais amplo (`sessionUid` → `scope: "project"` + `sources` direcionados → `scope: "all"`), evitando ruído de chats sem relação.
- **Perfis de busca por IDE + índice vetorial compartilhado no PC:** ative ou desative `BM25+`, `Grafo`, `Vetores IA` e `Rerank` separadamente por IDE (`profiles.agy | codex | claude`) com um botão de 1 clique **`Aplicar a todas as IDEs`**, mantendo um único índice físico de embeddings em toda a máquina (zero modelos duplicados ou picos de RAM via trava entre processos).
- **3 provedores de Embeddings e 3 motores de Rerank:** escolha **`ONNX · CPU`** (`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`** (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`) ou **`Gemini API`** (`gemini-embedding-001`, 768d); reordene os 12 melhores resultados via **`Gemini Decision (~0.3s)`**, **`Ollama` 100% offline** ou **`API LLM`** rápido (sem nunca consumir cotas CLI `5h/1w`).

### 2. Entidades Nativas de Projeto e vínculo automático entre IDEs
- Lê entidades reais de projeto pelo ID nativo do **AntiGravity** (`agy:<uuid>` via `~/.gemini/config/projects/*.json`) e do **Codex** (`codex:<uuid>` via `.codex-global-state.json`).
- Suporta **projetos com 0 pastas**, **projetos com várias pastas** e **projetos distintos na mesma pasta** (nunca mescla dois projetos separados dentro da mesma IDE).
- Oculta diretórios temporários efêmeros do Codex (`new-chat-*`, UUIDs puros) e consolida duplicatas legadas de caminhos em entradas limpas de projetos nativos.
- Vincula automaticamente projetos correspondentes estritamente **entre IDEs diferentes** (`AGY ↔ Codex ↔ Claude`) por caminhos sobrepostos ou Git remote — além de controles manuais **Vincular / Desvincular** na interface.

### 3. Isolamento autônomo estrito, Branches do chat e «↗ Mesclar branch»
- **Chats sem projeto (`🔒 Chat autônomo`)** ficam estritamente isolados por conversa por padrão — zero vazamento entre chats. Vincule qualquer chat autônomo a um projeto real ou personalizado de 0 pastas (`manual_project_lock = 1`) ou migre-o sem perdas via brief Handoff.
- **Branch do chat** permite experimentar em privado dentro de qualquer projeto real sem poluir a memória compartilhada; quando estiver pronto, clique em **«↗ Mesclar branch (N)»** para revisar conflitos e decidir por card (`Substituir card do projeto`, `Manter ambos`, `Manter card do projeto`, `Pular`) com histórico de revisões e vínculos `supersedes`.

### 4. Interface unificada 1:1 com barra superior fixa e 12 idiomas
- Um único motor de interface (`src/unified_ui.js`) alimenta **MCP App (Codex/Claude/Cursor)**, **AntiGravity Sidecar** e **Localhost WebUI** — 1:1 idêntico ao AntiGravity Features.
- A barra superior fixa nunca some ao rolar (`🔍 Buscar · 📝 Memória · ✂️ /compact · 🖼️ Mídia · ⚙️ Menu (Buscar / Modelos / IDEs / Info) · ✨ · 12 idiomas`).
- Cada opção do Chronicle e da CLI traz um tooltip **`?`** ao passar o mouse ou focar explicando o que faz, impacto na cota e requisitos.

### 5. Motores de IA flexíveis, descoberta CLI ao vivo e SSE Heartbeat
- **Google Gemini API grátis (`0%` cota IDE):** pool com várias chaves, controle de RPD/RPM no horário do Pacífico, streaming `:streamGenerateContent?alt=sse` com heartbeat ao vivo, cooldown automático de modelos em `408/503` e radar `gemini-decision-1` com 0 tokens de saída.
- **Compatíveis com OpenAI / Ollama / Anthropic:** OpenRouter, NVIDIA NIM, DeepSeek, Ollama / LM Studio local, Claude API.
- **CLIs da assinatura (`agy`, `codex`, `claude`, `gemini`):** descoberta dinâmica de modelos ao vivo + pool de broker aquecido + **Combo Tandem** (radar gratuito Gemini Decision + CLI/API forte apenas nos turnos decisivos).

---

## 🏗️ Arquitetura e 9 ferramentas MCP

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 logs e projetos\n(somente leitura)"] --> IDX["Parser incremental\n(IDs nativos + Redator de segredos)"]
  CDX["Codex Desktop SQLite e state\n(somente leitura)"] --> IDX
  CLD["Claude Desktop / Code\n(somente leitura)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Grafo · Chronicle · Mídia")]
  DB --> MCP["9 ferramentas MCP explícitas + SEP-1865 UI\n(isolamento estrito da IDE hospedeira)"]
  DB --> WEB["UI unificada 1:1\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks delta PreInvocation e Stop\n(0 tokens em turnos sem alterações)"]
  LLM["IA opcional\nGemini SSE · Pool CLI · Ollama · OpenAI · Claude"] -. opt-in .-> DB
```

| Ferramenta MCP | Finalidade |
| :--- | :--- |
| `memory_app_open` | Abre a UI nativa 1:1 do CrossMem MCP App (`ui://crossmem/dashboard.html`) vinculada estritamente à sua IDE e chat atuais |
| `memory_search` | Busca multi-IDE `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Lê turnos exatos de diálogo de qualquer sessão indexada (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Grafo de relações IDF entre IDEs (arquivos/símbolos/citações compartilhados) + chats ativos paralelos |
| `memory_showcase` | Vitrine do Chronicle em 3 planos (`compact \| balanced \| deep`) ou card individual L3 sem perdas via `focusItemId` |
| `memory_save` | Cria, enriquece, atualiza estado, `supersedesTopicId`, `pin` ou `undo` de um card versionado do Chronicle |
| `memory_media` | Índice multimodal preguiçoso (`search`, `get_l1`, `register`) para prints, PDFs, áudios e documentos |
| `memory_pipeline` | Lote JSON estritamente declarativo (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Estatísticas do índice por IDE, apps Desktop detectados, status dos provedores (zero segredos) e `reindex` |

<details>
<summary>💻 Referência da CLI e configuração manual do MCP</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Iniciar servidor MCP stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Abrir Web UI local em http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Pré-visualizar alterações de MCP e SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Autoconfigurar AntiGravity, Codex e Claude (com backup)
node ~/.crossmem/app/bin/crossmem.js index           # Indexação local incremental em todas as IDEs
node ~/.crossmem/app/bin/crossmem.js status          # Estatísticas do BD, IDEs detectadas e resumo de provedores
node ~/.crossmem/app/bin/crossmem.js search "consulta" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

```json
{
  "mcpServers": {
    "crossmem": {
      "command": "node",
      "args": ["/absolute/path/to/.crossmem/app/bin/crossmem.js"]
    }
  }
}
```

</details>

---

## 🔒 Privacidade e segurança

- **Somente localhost:** a WebUI vincula-se estritamente a `127.0.0.1` com Content-Security-Policy e proteção contra CSRF cross-origin.
- **Sem telemetria e sem banco na nuvem:** tudo permanece em `~/.crossmem/` (chaves de API em `providers.json` com permissão `0600`, nunca retornadas nas respostas).
- **Redator de segredos integrado:** mascara `AIza...`, `sk-...`, `ghp_...`, credenciais em URLs, chaves privadas e payloads gigantes em `base64`.
- **Zero primitivas de execução de código:** sem `eval`, `new Function`, `node:vm` ou `shell: true`.
- **Verificado entre plataformas:** `55+` testes unitários automatizados + E2E de UI em Chromium headless + auditoria de vazamento de recursos no **Linux, Windows e macOS** (Node 22 e 24).

---

## 💜 Apoiar e doar

Se o **CrossMem** economiza seu tempo todos os dias no AntiGravity, Codex e Claude, deixe uma ⭐ **GitHub Star** no repositório ou apoie o desenvolvimento:

[![Doar via Tribute Web](https://img.shields.io/badge/💳_Cartões_(Global)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Doar via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_e_cartões-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Cartões bancários (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (cartões e Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Cripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licença

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
