# 🧠 CrossMem v1.8 — One Local Brain for All Your AI Coding Apps

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-quick-install)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-unified-1-in-1-ui-with-sticky-topbar--12-languages)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-privacy--security)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README Languages (12):</strong><br/>
  <strong>English</strong> ·
  <a href="docs/README_RU.md">Русский</a> ·
  <a href="docs/README_UK.md">Українська</a> ·
  <a href="docs/README_DE.md">Deutsch</a> ·
  <a href="docs/README_ES.md">Español</a> ·
  <a href="docs/README_FR.md">Français</a> ·
  <a href="docs/README_PT_BR.md">Português (BR)</a> ·
  <a href="docs/README_TR.md">Türkçe</a> ·
  <a href="docs/README_ZH_CN.md">简体中文</a> ·
  <a href="docs/README_ZH_TW.md">繁體中文</a> ·
  <a href="docs/README_JA.md">日本語</a> ·
  <a href="docs/README_KO.md">한국어</a><br/>
  <a href="INSTALL.md">🤖 1-Prompt Agent Installer (zero terminal)</a>
</p>

> **Sub-50ms offline cross-IDE search, 3-plane AI Project Memory (Chronicle), Native Project Entities, Chat Branches with Conflict Merge, Smart `/compact`, and lazy media indexing — shared across AntiGravity 2.0, OpenAI Codex Desktop, and Claude Desktop / Code.**
>
> - **100% local & read-only on IDE logs** — zero cloud sync, zero telemetry, zero binary patching.
> - **1-in-1 Unified UI across every IDE** — the exact same sticky-topbar interface as [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2), embedded natively inside **Codex Desktop**, **Claude Desktop**, **Cursor** (SEP-1865 MCP App `ui://`), **AntiGravity Sidecar**, and localhost WebUI (`127.0.0.1:39229`), in **12 languages**.
> - **Strict active chat binding** — opening CrossMem inside Codex or Claude binds strictly to that IDE's active chat & project (never leaking AntiGravity sessions).
>
> **🇷🇺 Нужна инструкция на русском?** 👉 [**Читать полный README на русском**](docs/README_RU.md).  
> **🚀 Using Google AntiGravity 2.0 and also want 12-language IDE translation + `5h/1w` quota bars?** CrossMem v1.8 is already bundled inside [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## 🖼️ Unified 1-in-1 Interface Previews (v1.8)

*(Rendered live on clean synthetic demo workspaces — zero personal data.)*

### Sticky Topbar + Project Memory, Native Projects & Chat Branches (Inside Codex)
![CrossMem v1.7 Unified UI](assets/previews/en/unified.webp)

### Flexible Multi-IDE Search (`All / Project / Current` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (en)](assets/previews/en/search.webp)

### Models Hub, Live CLI Discovery, Gemini API Pool & Rich `?` Tooltips
<table><tr><td width="50%"><img src="assets/previews/en/search-settings.webp" alt="CrossMem v1.8 Search Settings (en)" /></td><td width="50%"><img src="assets/previews/en/models.webp" alt="CrossMem v1.7 Models & CLI Tooltips" /></td></tr></table>

---

## ⚡ Quick Install

### Option 1 — Zero Terminal (1 Message in Any AI Chat)
Paste this into **Codex**, **Claude Code**, **Cursor**, or **AntiGravity**:
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Option 2 — 1-Line Terminal Install
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS & Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Requirement:** Node.js **`>= 22.5.0`** (uses built-in `node:sqlite`, zero C++ native addons, only 2 runtime deps: `@modelcontextprotocol/sdk` and `zod`). Restart your IDE once after install.

### ⚡ 1-Click Launch Inside Your IDE
- **Codex Desktop (Native Zero-Patch Topbar + 5h/1w Quota HUD):** On Windows, `install.ps1` automatically creates a **separate** **`Codex (CrossMem)`** shortcut (Desktop & Start Menu — your original Codex shortcut and `WindowsApps` files are **never** modified!). Launching `Codex (CrossMem)` opens your exact official Codex with the 1-in-1 header (`[🔍][📝][🔖][██%][i]`) and bottom composer `5h/1w` Quota HUD (100% chat width preserved). Launching regular Codex keeps pure vanilla UI while MCP memory & **`$crossmem`** still work. *(Manual: `crossmem shortcut codex`, `crossmem launch codex`, or `crossmem setup --codexpp` for Codex++ users.)*
- **Codex CLI / Chat Panel:** click the **`$crossmem`** skill card, type `/prompts:crossmem`, or ask *"open CrossMem"*.
- **Claude Code / Desktop:** type **`/crossmem`** or pick the `crossmem` MCP prompt.
- **Unified CrossMem Core Daemon & WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (or `ui`) → `http://127.0.0.1:39229` (one shared engine for AntiGravity Features, Codex Desktop, Codex++, Claude, shared Bookmarks & centralized auto-updates).

---

## 🧩 What's Inside (0 API Keys vs Optional AI Engine)

Everything lives in one local SQLite database (`~/.crossmem/memory.db`, WAL mode):

| Capability | Works with **0 API keys**? | Default | Where you use it |
| :--- | :---: | :---: | :--- |
| **Flexible Cross-IDE Search (`<50 ms`)** — `All / Project / Current chat` + multi-select `AGY · Codex · Claude` + `You / AI` + Subagents + **Narrow-First** `SKILL.md` | ✅ **Yes (100% offline)** | On | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **Semantic Vectors & Precision Rerank** — shared PC index (**ONNX CPU / Ollama GPU / Gemini API**) + per-IDE Rerank (**Gemini Decision / Ollama offline / API LLM**) | ✅ **ONNX / Ollama 100% offline** | Opt-in | Settings (`🔍 Search`) · MCP · UI |
| **Cross-IDE Relation Graph** — links sessions via shared edited files, code symbols & citations | ✅ **Yes (100% offline)** | On | MCP (`memory_related`) |
| **Exact Turn Reader & Secret Redactor** — masks keys, passwords, URL creds & base64 blobs | ✅ **Yes (100% offline)** | On | MCP (`memory_read_turns`) |
| **Lazy Media & Docs Index (`L0/L1/L2`)** — SHA-256 deduplicated screenshots, PDFs & audio | ✅ Metadata offline · Vision optional | On | MCP (`memory_media`) · UI (`🖼️`) |
| **Unified 1-in-1 UI (12 Languages)** — sticky topbar, strict IDE chat binding, rich `?` tooltips | ✅ **Yes (100% local)** | On | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **AI Project Memory «Chronicle» (BETA)** — native AGY/Codex projects, standalone isolation, **Chat branches & Merge branch**, delta hooks | 🤖 Free Gemini API (`0%` IDE quota), CLI or Ollama | **Off** *(opt-in)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · Hooks |
| **Smart `/compact` (BETA)** — extracts atomic theses + media `L0` so you choose `Keep / 1-line / Drop` | 🤖 Free Gemini API, CLI, Ollama, OpenAI or Claude | Ready | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 Key Capabilities in `v1.8`

### 1. Flexible Multi-IDE Search, Per-IDE Profiles & Pluggable Embeddings / Rerank
- **Exact Scope & Multi-IDE Combinations right in the Search UI:** filter instantly by **`All chats | Project | Current chat`**, toggle any combination of IDEs (**`AGY · Codex · Claude`**), and narrow by speaker (**`All | You | AI`**) or **`☑ Subagents`**.
- **Narrow-First Agent Skill (`SKILL.md`):** agents automatically search narrow → wide (`sessionUid` → `scope: "project"` + targeted `sources` → `scope: "all"`), preventing noise from unrelated chats.
- **Per-IDE Search Profiles + Shared PC Vector Index:** toggle `BM25+`, `Graph`, `AI Vectors`, and `Rerank` independently per IDE (`profiles.agy | codex | claude`) with a 1-click **`Apply to all IDEs`** button, while sharing a single physical embedding index across the entire machine (zero duplicate models or RAM spikes via cross-process lock).
- **3 Embedding Providers & 3 Rerank Engines:** choose **`ONNX · CPU`** (`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`** (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`), or **`Gemini API`** (`gemini-embedding-001`, 768d); re-rank top-12 hits via **`Gemini Decision (~0.3s)`**, **100% offline `Ollama`**, or fast **`API LLM`** (strictly never burning `5h/1w` CLI quotas).

### 2. Native Project Entities & Cross-IDE Auto-Linking
- Reads real project entities by native ID from **AntiGravity** (`agy:<uuid>` via `~/.gemini/config/projects/*.json`) and **Codex** (`codex:<uuid>` via `.codex-global-state.json`).
- Supports **0-folder projects**, **multi-folder projects**, and **distinct projects sharing the same folder** (never merges two separate projects within the same IDE).
- Hides ephemeral Codex scratch directories (`new-chat-*`, bare UUIDs) and folds legacy path duplicates into clean native project entries.
- Auto-links matching projects strictly **across different IDEs** (`AGY ↔ Codex ↔ Claude`) via overlapping paths or Git remote — plus manual **Link / Unlink** controls in the UI.

### 3. Strict Standalone Isolation, Chat Branches & «↗ Merge branch»
- **Projectless chats (`🔒 Standalone chat`)** are strictly isolated per conversation by default — zero cross-chat leaks. Bind any standalone chat to a real or custom 0-folder project (`manual_project_lock = 1`) or migrate it via lossless Handoff brief.
- **Chat branch (`Ветка чата`)** lets you experiment privately inside any real project without polluting shared memory; when ready, click **«↗ Merge branch (N)»** to inspect conflicts and choose per card (`Replace project card`, `Keep both`, `Keep project card`, `Skip`) with revision history and `supersedes` links.

### 4. Unified 1-in-1 UI with Sticky Topbar & 12 Languages
- One shared UI engine (`src/unified_ui.js`) drives **MCP App (Codex/Claude/Cursor)**, **AntiGravity Sidecar**, and **Localhost WebUI** — matching AntiGravity Features 1-in-1.
- Sticky topbar never scrolls away (`🔍 Search · 📝 Memory · ✂️ /compact · 🖼️ Media · ⚙️ Menu (Search / Models / IDEs / Info) · ✨ · 12 langs`).
- Every Chronicle & CLI option includes a hover/focus **`?` tooltip** explaining what it does, quota impact, and requirements.

### 5. Flexible AI Engines, Live CLI Discovery & SSE Heartbeat
- **Free Google Gemini API (`0%` IDE quota):** multi-key pool, Pacific Time RPD/RPM tracking, `:streamGenerateContent?alt=sse` live heartbeat streaming, automatic `408/503` model cooldown, and 0-output-token `gemini-decision-1` radar.
- **OpenAI-compatible / Ollama / Anthropic:** OpenRouter, NVIDIA NIM, DeepSeek, local Ollama/LM Studio, Claude API.
- **Subscription CLIs (`agy`, `codex`, `claude`, `gemini`):** live dynamic model discovery + warm broker pool + **Combo Tandem** (free Gemini Decision radar + strong CLI/API only on key turns).

---

## 🏗️ Architecture & MCP Tools

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 logs & projects\n(read-only)"] --> IDX["Incremental Parser\n(Native IDs + Secret Redactor)"]
  CDX["Codex Desktop SQLite & state\n(read-only)"] --> IDX
  CLD["Claude Desktop / Code\n(read-only)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 Explicit MCP Tools + SEP-1865 UI\n(strict IDE host isolation)"]
  DB --> WEB["Unified 1-in-1 UI\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Delta-Only PreInvocation & Stop Hooks\n(0 tokens on unchanged turns)"]
  LLM["Optional AI\nGemini SSE · CLI Pool · Ollama · OpenAI · Claude"] -. opt-in .-> DB
```

| MCP Tool | Purpose |
| :--- | :--- |
| `memory_app_open` | Open the native 1-in-1 CrossMem MCP App UI (`ui://crossmem/dashboard.html`) bound strictly to your current IDE & chat |
| `memory_search` | `<50 ms` cross-IDE search (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Read exact dialogue turns from any indexed session (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Cross-IDE IDF Relation Graph (shared files/symbols/citations) + parallel active chats |
| `memory_showcase` | 3-plane Chronicle showcase (`compact \| balanced \| deep`) or single-card lossless L3 `focusItemId` |
| `memory_save` | Create, enrich, update state, `supersedesTopicId`, `pin`, or `undo` a versioned Chronicle card |
| `memory_media` | Lazy multimodal index (`search`, `get_l1`, `register`) for screenshots, PDFs, audio, and docs |
| `memory_pipeline` | Strictly declarative JSON batch (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Index stats per IDE, detected Desktop apps, provider status (zero secrets), and `reindex` |

<details>
<summary>💻 CLI Reference & Manual MCP Config</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Start stdio MCP server
node ~/.crossmem/app/bin/crossmem.js ui              # Open local Web UI on http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Preview MCP & SKILL.md changes
node ~/.crossmem/app/bin/crossmem.js setup           # Auto-configure AntiGravity, Codex & Claude (with backup)
node ~/.crossmem/app/bin/crossmem.js index           # Incremental local index across all IDEs
node ~/.crossmem/app/bin/crossmem.js status          # DB stats, detected IDEs, provider summary
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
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

## 🔒 Privacy & Security

- **Localhost-only:** WebUI binds strictly to `127.0.0.1` with Content-Security-Policy and cross-origin CSRF protection.
- **No telemetry, no cloud database:** everything stays in `~/.crossmem/` (API keys in `0600` `providers.json`, never echoed back).
- **Built-in secret redactor:** masks `AIza...`, `sk-...`, `ghp_...`, URL credentials, private keys, and giant `base64` payloads.
- **Zero code execution primitives:** no `eval`, `new Function`, `node:vm`, or `shell: true`.
- **Verified cross-platform:** `55+` automated unit tests + headless Chromium UI E2E + resource leak audit across **Linux, Windows, and macOS** (Node 22 & 24).

---

## 💜 Support & Donate

If **CrossMem** saves you time across AntiGravity, Codex, and Claude every day, please give the repo a ⭐ **GitHub Star** or support development:

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Bank Cards (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (Cards & Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Crypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 License

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
