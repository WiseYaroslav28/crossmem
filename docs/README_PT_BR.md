# 🧠 CrossMem — Um único cérebro local para todos os seus apps de programação com IA

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#instalação-rápida)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#privacidade-e-segurança)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Idiomas do README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <strong>Português (BR)</strong> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 Instalador por agente em 1 prompt (sem terminal)</a>
</p>

> **Busca de memória offline entre IDEs em `< 50 ms`, Memória de Projeto com IA em 3 planos (Chronicle), Smart `/compact` e índice de mídia sob demanda (lazy) — compartilhados entre AntiGravity 2.0, OpenAI Codex Desktop e Claude Desktop / Code.**
>
> - **100% local e somente leitura nos logs da sua IDE** — zero sincronização na nuvem, zero telemetria, zero patch em binários.
> - **Zero addons nativos em C++** — construído sobre o `node:sqlite` embutido no Node.js (`>= 22.5.0`, modo `WAL`), com apenas **2 dependências de runtime** (`@modelcontextprotocol/sdk` e `zod`).
> - **MCP App nativa (`ui://crossmem/dashboard.html`, SEP-1865) via `memory_app_open`** — renderiza um painel interativo de 5 abas (**Busca · Chronicle · Smart `/compact` · Mídia · Configurações e chaves de API**) direto **dentro** do **Codex Desktop**, **Claude Desktop**, **Cursor** e **AntiGravity** (inline no chat, painel lateral `+` e barra lateral esquerda), **sem precisar de navegador**.
> - **Web UI local integrada (`EN / RU`) como fallback** em `http://127.0.0.1:39229` para clientes CLI e uso independente em **qualquer** IDE (não exige AntiGravity!).
>
> **🇬🇧 Prefere o original em inglês?** 👉 [**Ler o README em inglês**](../README.md) · **🇷🇺 Русская версия:** [**README_RU.md**](README_RU.md).  
> **🚀 Usa o Google AntiGravity 2.0 e quer botões integrados direto na IDE + interface em 12 idiomas + barras de cota `5h/1w`?** O CrossMem já vem embutido no [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## ⚡ Instalação rápida

### Opção 1 — Sem terminal (1 mensagem em qualquer chat de IA)
Não é desenvolvedor ou não quer abrir um terminal? Copie e cole **uma única mensagem** no **AntiGravity**, **Codex**, **Claude Code** ou **Cursor**:

```text
Instale e configure o CrossMem seguindo as instruções em https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

Seu agente de IA verifica o Node.js `>= 22.5`, instala o CrossMem em `~/.crossmem/app`, faz backup e configura as IDEs detectadas (`mcp_config.json` / `config.toml` / `claude_desktop_config.json`), instala o `SKILL.md` e monta o índice local de busca automaticamente.

### Opção 2 — Instalação em 1 linha no terminal

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*(Também cria o atalho de clique duplo `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` para abrir a Web UI local.)*

**macOS e Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**Requisito:** Node.js **`>= 22.5.0`** (traz o `node:sqlite` integrado). Depois, reinicie sua IDE uma vez para carregar o servidor MCP `crossmem`.

---

## 🧩 O que vem incluído (0 chaves de API vs. modelo de IA opcional)

Tudo fica salvo em **um único banco SQLite** (`~/.crossmem/memory.db`, modo `WAL`) — sem precisar instalar plugins ou repositórios separados:

| Recurso | Funciona com **0 chaves de API**? | Padrão | Onde usar |
| :--- | :---: | :---: | :--- |
| **MCP App nativa (`ui://crossmem/dashboard.html`, SEP-1865)** — painel interativo de 5 abas (**Busca · Chronicle · Smart `/compact` · Mídia · Configurações e chaves de API**) direto **dentro** do Codex Desktop, Claude Desktop, Cursor e AntiGravity (inline, painel lateral `+` e barra lateral esquerda) — **sem navegador** | ✅ **Sim (100% local)** | Pronta | MCP (`memory_app_open`) |
| **Busca rápida entre IDEs (`< 50 ms`)** — SQLite `FTS5 BM25+` (stemming RU/EN) em **AntiGravity + Codex + Claude** | ✅ **Sim (100% offline)** | Ativa | MCP (`memory_search`) + MCP App / Web UI (`🔍 Busca`) + CLI |
| **Grafo de relações entre IDEs** — conecta conversas relacionadas entre IDEs via arquivos, símbolos e citações compartilhadas | ✅ **Sim (100% offline)** | Ativa | MCP (`memory_related`) |
| **Leitor exato de turnos e redator de segredos** — mascara chaves de API, senhas, credenciais em URL e blocos `base64` gigantes | ✅ **Sim (100% offline)** | Ativa | MCP (`memory_read_turns`) |
| **Índice lazy de mídia e documentos (`L0/L1/L2`)** — capturas de tela, PDFs e áudios deduplicados por SHA-256 | ✅ Metadados offline · Visão opcional | Ativa | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Mídia`) |
| **Preparação Smart `/compact`** — analisa o chat ativo antes da compactação e extrai teses para você escolher o que manter | 🤖 Modelo de IA opcional *(esqueleto offline sem chave)* | Pronta | MCP App / Web UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **Memória de Projeto com IA (Chronicle)** — cartões de tópico em 3 planos, exibição sem perdas em 2 camadas, `PreInvocation` delta-only, escopo **Projeto vs. Chat isolado** e filtro de IDEs externas, proteções anti-hijack na escrita, `undo` | 🤖 Requer modelo de IA *(chave gratuita da Gemini API ou Ollama local)* | **Desativada** (`provider: off`) | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hooks |
| **Painel Web UI local (`127.0.0.1:39229`)** — fallback para clientes CLI, 5 abas (`EN / RU`), gerenciador de chaves, controle de cotas e autoconexão de IDEs | ✅ **Sim (100% local)** | Pronta | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **O que NÃO está no CrossMem?** Ajustes visuais específicos da IDE — como a tradução do AntiGravity em 12 idiomas, a barra de cota `5h/1w` (`agy usage`), favoritos e Wrapped — ficam exclusivamente em [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2).

### 🖥️ MCP App nativa (SEP-1865) — dentro da sua IDE, sem abrir navegador

Na **v1.1.0**, o CrossMem traz a ferramenta `memory_app_open` com o recurso nativo `ui://crossmem/dashboard.html` (**SEP-1865**):

- **Integrada onde você já programa:** Abre inline no chat, no **painel lateral `+`** e na **barra lateral esquerda** do **Codex Desktop**, **Claude Desktop**, **Cursor** e **AntiGravity** — zero navegador necessário.
- **5 abas interativas:** **Busca · Chronicle · Smart `/compact` · Mídia · Configurações e chaves de API**.
- **Fallback para clientes CLI:** Em clientes de terminal (como o Claude Code CLI), abra a Web UI local em `http://127.0.0.1:39229` usando `node ~/.crossmem/app/bin/crossmem.js ui`.

---

## 🏗️ Como funciona

```mermaid
flowchart LR
  AGY["Logs do AntiGravity 2.0\n(somente leitura)"] --> IDX["Parser incremental\n(byte_offset + redator de segredos)"]
  CDX["Codex Desktop SQLite/JSONL\n(somente leitura)"] --> IDX
  CLD["Claude Desktop / Code\n(somente leitura)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 ferramentas MCP explícitas\n(stdio · 0 eval)"]
  MCP --> APP["MCP App nativa (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["Web UI local (fallback CLI)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["Hook PreInvocation delta-only\n(0 tokens em turnos inalterados)"]
  LLM["LLM opcional\nGemini · OpenAI-compat · Anthropic · Ollama"] -. opt-in .-> DB
```

### Provedores de IA suportados (para Chronicle e Smart `/compact`)
Configure diretamente na **MCP App nativa (`memory_app_open`)** ou em **`http://127.0.0.1:39229` → `⚙️ Configurações e chaves de API`** (chaves salvas localmente com permissão `0600`, nunca registradas em logs nem vazadas):
- `off` *(padrão)* — 100% offline, zero chamadas de rede.
- `byok-gemini` — Pool de chaves gratuitas do **Google AI Studio** com proteção de cota RPD/RPM no fuso Pacific Time + cascata automática (`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`).
- `openai-compat` — OpenAI, OpenRouter, **NVIDIA NIM (Nemotron)**, DeepSeek, Groq, LM Studio, vLLM ou qualquer servidor compatível com OpenAI.
- `anthropic` — API Anthropic Claude.
- `ollama` — Modelos locais 100% privados no seu PC (`4B–9B+`).

---

## 🛠️ 9 ferramentas MCP explícitas

| Ferramenta | Finalidade |
| :--- | :--- |
| `memory_app_open` | Abre a **MCP App nativa (`ui://crossmem/dashboard.html`, SEP-1865)**: painel interativo de 5 abas (**Busca · Chronicle · Smart `/compact` · Mídia · Configurações e chaves de API**) direto dentro do Codex Desktop, Claude Desktop, Cursor e AntiGravity (inline, painel lateral `+` e barra lateral esquerda), sem navegador |
| `memory_search` | Busca entre IDEs em `< 50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Lê turnos exatos de diálogo de qualquer sessão indexada (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Grafo de relações IDF entre IDEs (arquivos/símbolos/citações compartilhadas) + chats ativos em paralelo |
| `memory_showcase` | Vitrine Chronicle em 3 planos (`compact \| balanced \| deep`) ou cartão individual L3 sem perdas (`focusItemId`) |
| `memory_save` | Cria, enriquece, atualiza status, `supersedesTopicId`, `pin` ou `undo` de um cartão Chronicle versionado |
| `memory_media` | Índice multimodal lazy (`search`, `get_l1`, `register`) para imagens, PDFs, áudios e documentos |
| `memory_pipeline` | Lote JSON estritamente declarativo (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Estatísticas do índice por IDE, apps desktop detectados, status do provedor (zero segredos) e `reindex` |

---

## 💻 Referência da CLI

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Iniciar o servidor MCP via stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Abrir a Web UI local em http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Pré-visualizar alterações de MCP e SKILL.md sem gravar
node ~/.crossmem/app/bin/crossmem.js setup           # Autoconfigurar AntiGravity, Codex e Claude (com backup)
node ~/.crossmem/app/bin/crossmem.js index           # Índice local incremental em todas as IDEs
node ~/.crossmem/app/bin/crossmem.js status          # Estatísticas do banco, IDEs detectadas e resumo do provedor
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**Trecho de configuração MCP manual (qualquer cliente MCP):**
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

---

## 🔒 Privacidade e segurança

- **Somente localhost:** A Web UI escuta estritamente em `127.0.0.1` com Content-Security-Policy e proteção CSRF cross-origin; a MCP App nativa (`ui://crossmem/dashboard.html`) roda localmente dentro da IDE hospedeira.
- **Sem telemetria, sem banco na nuvem:** Tudo permanece em `~/.crossmem/`.
- **Redator de segredos integrado:** Remove `AIza...`, `sk-...`, `ghp_...`, credenciais em URLs, chaves privadas e payloads `base64` gigantes antes de salvar ou enviar trechos.
- **Zero primitivas de execução de código:** Sem `eval`, `new Function`, `node:vm` ou `shell: true` em todo o código.
- **Verificado em múltiplas plataformas:** Suíte automatizada no GitHub Actions (`27` testes, incluindo MCP stdio ao vivo) em **Linux, Windows e macOS** (Node 22 e 24).

---

---

## 💜 Apoiar o projeto (Support & Donate)

Se o **CrossMem** economiza seu tempo todos os dias, deixe uma ⭐ **estrela no GitHub** ou apoie o desenvolvimento:

- **💳 Cartões (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (Cartões e Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Cripto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 Licença

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
