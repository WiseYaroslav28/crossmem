# 🧠 CrossMem — One Local Brain for All Your AI Coding Apps

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-platform--ide-support-honest-status)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-5-bookmarks-zero-patch-codex-topbar-5h1w-quotas--diagnostics)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-privacy--security)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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

> **Stop re-explaining your project to Claude Code, Codex, AntiGravity, OpenCode, and Kiro. One free, 100% local SQLite memory that survives new chats, IDE switches, and `/compact`.**
>
> **🇷🇺 Нужна инструкция на русском?** 👉 [**Читать полный README на русском**](docs/README_RU.md)

<p align="center">
  <img src="docs/assets/crossmem_hero_demo.gif" alt="CrossMem 10-Second Demo" width="900" />
</p>
<p align="center">
  ▶ <a href="https://youtu.be/TemWvYrYZrA"><strong>Watch 5-min demo on YouTube</strong></a> ·
  <a href="https://www.youtube.com/playlist?list=PLdIic9-xUGHQ">Full 10-guide playlist</a> ·
  Zero cloud database · Zero telemetry · MIT
</p>

## ⚡ Install in 10 Seconds

**Option 1 — Paste 1 message into any AI chat** *(Codex, Claude Code, OpenCode, Cursor, or AntiGravity)*:
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

**Option 2 — 1-line terminal command** *(Node.js `>= 22.5`, built-in `node:sqlite`, zero C++ addons — restart your IDE once after install)*:
```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
```bash
# macOS & Linux (Bash)
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

### What changes right after install
- **1 shared memory across 5 AI IDEs:** Decisions, pinned rules, and rejected dead-ends carry over automatically between `AntiGravity`, `Codex`, `Claude Code`, `OpenCode`, and `Kiro` (`~/.crossmem/memory.db`).
- **Smart `/compact` without losing rules:** Pick exact `Keep / Brief / Drop` cards before compressing long threads — cut `~83%` of context noise while keeping critical architectural rules.
- **`<50 ms` offline recall across chats & docs:** Search past sessions, memory cards, and local `PDF / DOCX / XLSX / Markdown / Obsidian` folders locally with `0` API keys.

---

## 🧭 CrossMem vs AntiGravity Features — Which One Should You Install?

| If you work primarily in... | Install | Why |
| :--- | :--- | :--- |
| **OpenAI Codex, Claude Code / Desktop, OpenCode, Kiro IDE, or Cursor** *(or share memory between them and AntiGravity)* | **CrossMem** *(this repo)* | Standalone local brain (`~/.crossmem/memory.db`), MCP server, hooks, Zero-Patch Codex Topbar (`5h/1w` quotas), and unified 12-language UI. |
| **Google AntiGravity 2.0** | [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) | **CrossMem is already bundled inside**, plus 12-language AntiGravity UI (127 Marketplace plugins & 71 READMEs), Native IDE Theme switcher, `5h/1w` quota bars, Chat Width presets, Wrapped 2026, and zero-restart Hot Handoff. |

Both tools share the exact same `~/.crossmem/memory.db` database and 1-in-1 interface.

<details>
<summary>✨ Latest Highlights & Blind A/B Benchmarks (Gemini Decision 2, ONNX Broker, Wrapped 2026 & Earlier Milestones)</summary>

*(See full changelog in [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases))*

- **Day-1 `Gemini Decision 2` + Dual 20K Free RPD & Per-IDE Controls:** Upgrades Radar, Search Rerank (top-24), Smart `/compact` (`choice` + calibrated `confidence`), multimodal **Media Gate**, and Sleep contradiction/stale-defect audits to **`gemini-decision-2`** (`665 ms` vs `1,175 ms` on 106 live cards, `1.77x` faster) with automatic fallback to **`gemini-decision-1`** (up to **20,000 free req/day per key**); adds per-IDE module toggles + 12-language **`Off`** option per task ([Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12) by [@Vldmrkh](https://github.com/Vldmrkh)), tray window restore on shortcut re-click, and `vectors.db` auto-heal.
- **macOS `ChatGPT.app` Codex Detection & Native Shortcuts ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) by [@MrRay57](https://github.com/MrRay57)):** Detects and launches newer macOS OpenAI Codex builds bundled inside `ChatGPT.app`, hardens AppleScript app-name escaping, displays native `⌘⇧F` search shortcuts on macOS across all 5 IDEs, and adds a 12-language widget theme preference (`IDE theme / CrossMem default`) synced with AntiGravity Features.
- **Local ONNX Inference Broker, Streaming CLI Watchdog & 100% Unified 12-Language UI:** Parallel semantic search requests across all 5 IDEs share one FIFO queue inside Core Daemon (`127.0.0.1:39229`, 64-item cap, paused queue timers so queued queries never time out), CLI providers use streaming activity heartbeats instead of blind wall-clock timeouts, Claude Code/Desktop is promoted out of Beta to Primary, and CI linters guard 100% coverage across all 12 UI languages.
- **60-Second Activation, Sleep Consolidation («Tidy Memory»), Contradiction Guard & Offline PDF/Office Search:** Adding a free Gemini API key anywhere auto-enables `every_turn` memory and `gemini-decision-2` reranking; empty Project Memory shows a Quick-Start card + 1-click **"Build from last 5 chats (~20s)"**; **Tidy Memory** safely archives stale plans, merges duplicates, audits contradictions/stale defects, and flags missing `linked_files` with **1-click Undo**; **Contradiction Guard** catches violations of pinned rules (`~98–99%` precision); and offline CPU parsing indexes **PDF, DOCX, XLSX, HTML, CSV, and Markdown/Obsidian** files with zero API keys.
- **Measured Real-World Impact (Blind A/B Benchmarks):** On real multi-IDE projects, CrossMem Project Memory raised accurate factual recall from **0%** (unassisted hallucinations) to **~90%**, and Smart `/compact` scored **38.5/40 vs 14/40** against default `/compact` while keeping search latency under **`<50 ms`**.
- **EmbeddingGemma 2 (Gemma 4 · 8K) & BGE-M3 1024d:** Upgraded default offline CPU semantic search to `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, `8,192` tokens, auto-prepared in background) and `BGE-M3 568M` (`~545 MB` `q8`, `1,024d`), retiring `e5-small`.
- **Full-Context Smart `/compact` & Live `/smartcompact` Slash Menu:** Delivers the complete AI-curated `KEEP / BRIEF / SILENTLY OMIT` prompt without truncation, automatically spills oversized Codex handoffs into `.crossmem/compact-handoff.md`, and supports Ollama GPU vector search on Chronicle cards ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8) by [@Vldmrkh](https://github.com/Vldmrkh)).
- **Opt-In Self-Diagnostics, Wrapped 2026 & Two-Way Anonymous Replies:** Offline 6-subsystem self-healing + 100% local multi-IDE Wrapped 2026 + strictly opt-in double-redacted bug reports with anonymous `#reportId` developer replies inside IDE Settings.
- **5-IDE Parity, Kiro Parser & Local Knowledge Mirror:** Kiro IDE incremental parser ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) and Claude `Stop` hook fix ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)) by [@Vldmrkh](https://github.com/Vldmrkh), live 4-state Codex `hooks/list` Trust verification, Obsidian `.md` live watching + optional Git/Obsidian mirror (`_kb-index.md`), overlay-free MCP + WebUI mode (`--no-overlay`), and 1-shot `claude-mem` / Markdown importers.

</details>

---

## 🚦 First-Run Algorithm (What Works Immediately vs 60-Second AI Setup)

To keep expectations 100% transparent, CrossMem splits cleanly into **two layers**:

| Layer | Needs API Key / AI? | What Works |
| :--- | :---: | :--- |
| **Out of the Box (Immediate)** | **No (`0` keys)** | `<50 ms` Cross-IDE Search (`FTS5 BM25+` + Relation Graph + local CPU `EmbeddingGemma 2` vectors), local **PDF/DOCX/XLSX/Markdown** indexing, live Context X-Ray (`%`), Local Chat Bookmarks, Codex `5h/1w` Quota HUD, 12-language UI, Wrapped 2026, and offline Self-Diagnostics. |
| **AI Memory & Compaction (60s Setup)** | **Yes** *(Free Gemini API, IDE CLI, or local Ollama)* | **Automatic Project Memory («Chronicle»)** capturing & injecting project cards, **Sleep Consolidation («Tidy Memory»)**, **Proactive Contradiction Guard**, **Interactive Smart `/compact`**, and `~0.3 s` **Precision Search Rerank** (`gemini-decision-2` + `gemini-decision-1` reserve). |

### Step-by-Step First Launch
1. **Run the installer once:** It auto-detects installed IDEs (`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`), writes read-only MCP configs + hooks (with backups), builds the initial offline SQLite index, starts the local Core Daemon (`127.0.0.1:39229`), and opens the **Setup Wizard** on a fresh install.
2. **Choose your workflow in the Setup Wizard:**
   - **Automatic memory *(Recommended)*:** Paste a **free Google Gemini API key** (`0%` IDE quota, unlocks auto-memory + up to `20,000 req/day` free via `gemini-decision-2` + `gemini-decision-1` reserve for reranking, `When2Call` Radar & contradiction guard in 30 seconds), OR pick your detected **IDE CLI subscription** (`agy`, `codex`, `claude`, `gemini`), OR connect **local Ollama / LM Studio** (`>= 8B` recommended, 100% offline).
   - **On demand:** Memory never injects automatically; your agent reads cards only when explicitly asked via MCP.
   - **Search & widgets only (`0` keys):** Keeps local CPU `EmbeddingGemma 2` search and topbar widgets active while hiding AI memory alerts so nothing nags you.

![CrossMem First-Run Setup Wizard (en)](assets/previews/en/wizard.webp)
*Step 1 of the 3-step Setup Wizard: select your IDE, pick your language, and choose between Automatic memory, On demand, or Search & widgets only.*

3. **Warm up an existing project in 1 click:** Open **Project Memory** and click **«Build from last 5 chats (~20s)»** so your agent immediately inherits prior decisions, or simply start chatting and watch cards form automatically after each reply.
4. **Navigate everything from one clean Menu:** Open the **CrossMem Menu** (`i` / sliders icon in your IDE topbar or `http://127.0.0.1:39229`) to check live auto-memory status, manage IDE connections, tweak widgets, inspect Diagnostics, or launch Wrapped 2026.

![CrossMem Unified Menu (en)](assets/previews/en/menu.webp)
*The redesigned CrossMem Menu: live connection status («Auto-memory active»), Buttons & widgets, Language, Models & keys, Search & sources, Diagnostics, Updates, Wrapped 2026, and Setup Wizard.*

<details>
<summary>⚡ 1-Click Launch Shortcuts (Codex Desktop, CLI, Claude, OpenCode & WebUI)</summary>

- **Codex Desktop (Windows Zero-Patch Topbar):** `install.ps1` creates a **separate** **`Codex (CrossMem)`** shortcut on Desktop & Start Menu — your original Codex shortcut and `WindowsApps` files are **never modified**. On macOS, launch via `crossmem launch codex` (supports both standalone `Codex.app` and `ChatGPT.app`).
- **Codex CLI / Chat Panel:** click the **`$crossmem`** skill card, run `/prompts:crossmem`, or ask *"open CrossMem"*.
- **Claude Code / Desktop:** type **`/crossmem`** or **`/crossmem-chat`**, or pick the `crossmem` MCP prompt.
- **OpenCode Desktop / CLI:** native row-2 topbar widget + hover bookmarks + composer limits HUD.
- **Shared Core Daemon & WebUI:** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229` (or disable IDE overlays completely with `crossmem config --overlay off`).

</details>

---

## 🔍 1. Cross-IDE Search (`<50 ms`) & Local Document Indexing

**Why you need it:** Built-in IDE search only sees one app, and letting an AI agent grep raw transcripts burns subscription quota and floods your context with noise. CrossMem indexes chats, Project Memory cards, and local **PDF, DOCX, XLSX, HTML, CSV, and Markdown / Obsidian** folders into SQLite (`~/.crossmem/memory.db`) and returns clean, secret-redacted hits in **`<50 ms`**. Its bundled **Narrow-First `SKILL.md`** teaches agents to search **this chat → this project → selected external IDEs**.

![CrossMem Search Across 5 IDEs and Local Docs (en)](assets/previews/en/search.webp)
*`<50 ms` search spanning Memory cards, multi-IDE chat turns (`AntiGravity · Codex · Claude · OpenCode · Kiro`), and local `PDF / DOCX / Markdown` files with scope, speaker, and source filters.*

<details>
<summary>🔬 Deep Dive: 4 Composable Search Layers (FTS5 + Graph + ONNX Broker + Decision 2 Rerank)</summary>

- **Layer 1 — SQLite `FTS5 BM25+` (`0` keys, instant):** Morphological keyword matching across all indexed conversations, cards, and documents.
- **Layer 2 — Relation Graph (`~3 ms`, `0` keys):** Links chats that edited the same files, touched the same symbols, or cited each other.
- **Layer 3 — Shared Semantic AI Vectors (1 PC index via ONNX Broker):** Finds ideas by meaning & synonyms (e.g. `"email"` matches `"mail"` / `"мыло"`) without duplicate RAM spikes:
  - **100% Offline CPU (Default):** `EmbeddingGemma 2` (`~180 MB` `q4`, `768d`, `8K` context, auto-prepared) or `BGE-M3 568M` (`~545 MB` `q8`, `1,024d`).
  - **100% Offline GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`).
  - **Cloud API:** `Gemini API` (`gemini-embedding-001`, `768d`).
- **Layer 4 — Precision Rerank (Top-24 Boost):** Re-ranks top-24 candidates via **free `gemini-decision-2` (`~0.3 s`, `0` output tokens, auto-fallback to `gemini-decision-1`)**, **offline `Ollama`**, or fast **API LLM** — strictly never burning `5h/1w` CLI quotas.

</details>

---

## 🧠 2. Project Memory «Chronicle», Sleep Consolidation & Chat Branches

**Why you need it:** New chats forget yesterday's architectural rules, while long threads bury critical constraints under thousands of lines of tool output. **Chronicle** keeps live, versioned knowledge cards across **3 token-efficient planes**:
- **`Focus`** — full L3 facts, constraints, rationale, and file paths sent clearly to the agent.
- **`Background`** — compact 1–2 line summary for peripheral context.
- **`Later` & `Archive`** — title-only (`~0` tokens) or `0` tokens, **automatically surfaced right before your turn** the moment you mention an older topic again.

Delta hooks (`PreInvocation` + `Stop`) inject **0 extra tokens** on unchanged turns and update cards in the background after the final reply.

![CrossMem Project Memory Chronicle (en)](assets/previews/en/memory.webp)
*Redesigned Project Memory: live «Auto-memory» status, «What AI sees» preview, `Project / This chat` toggle, `Focus / Background / Later / Archive` plane counters, 5-IDE source filter, pinned rules, and «Merge branch».*

<details>
<summary>⚙️ Deep Dive: Multi-Project Isolation, Tidy Memory, Contradiction Guard & Obsidian Mirror</summary>

- **Native IDE Project Entities & Strict Standalone Isolation:** Reads real project IDs across `AntiGravity`, `Codex`, `Claude`, `OpenCode`, and `Kiro` (handling 0-folder, multi-folder, and shared-folder projects). Projectless chats stay strictly isolated (`🔒 Standalone chat`) until you explicitly bind them.
- **Sleep Consolidation («Tidy Memory») with 1-Click Undo:** Safely previews and cleans memory (archives finished plans, merges duplicate cards, tightens verbose summaries, detects missing `linked_files` on disk) manually or automatically during idle time without touching subscription CLI quotas.
- **Proactive Contradiction Guard:** Uses `gemini-decision-2` (`~98–99%` precision, automatic `gemini-decision-1` reserve) to warn when a new decision conflicts with a pinned rule or repeats a previously failed approach.
- **Private Chat Branches & `↗ Merge branch`:** Experiment in a private **Chat branch** without polluting shared memory; when ready, review conflicts card-by-card (`Replace`, `Keep both`, `Keep project`, `Skip`) with full revision history.
- **Optional Git / Obsidian Mirror:** Auto-mirror cards into clean Markdown (`cards/*.md` + `_kb-index.md` with `[[wikilinks]]`, `crossmem kb mirror --target .crossmem-kb --auto on`) without ever overwriting your handwritten notes.

</details>

---

## ✂️ 3. Interactive Smart `/compact` & Live Context X-Ray

**Why you need it:** Built-in IDE compaction is a blind black box that often drops the exact bug detail, file path, or rule you still need.
- **Live Context X-Ray:** Always-visible context meter (`42%`) in the topbar shows fill level and category breakdown (`Base / Chat / Tools / Media`) before auto-compact fires.
- **Interactive Thesis Triage (`/smartcompact`) & Rationale (`i`):** Extracts atomic theses **plus lazy media `L0` descriptions** (screenshots, PDFs, audio deduplicated by SHA-256), shows an **`i` rationale badge** explaining *why* each item is recommended as `Keep / Brief / Drop` (with 1-click **"Incorrect recommendation"** feedback), and previews live token savings (**`75–89%`** reduction).
- **1-Click Transfer or Compact:** Start a fresh session with your curated Handoff brief, or send the concise `/compact` command cleanly (oversized Codex handoffs spill safely into `<workspace>/.crossmem/compact-handoff.md`, auto-ignored in `.git/info/exclude`).

![CrossMem Interactive Smart Compact (en)](assets/previews/en/compact.webp)
*Interactive Smart `/compact`: live `84.2k → 14.2k (≈−83%)` reduction meter, active routed model, colored `Decision / Rule / Active / Noise` tags, per-topic `Keep / Brief / Drop` buttons, and 1-click transfer.*

---

## 🤖 4. Models Hub & 4 Ready-to-Use Engine Presets

Open **Models & keys** to mix and match engines per IDE or across all 5 IDEs at once, toggle background modules per IDE profile, or set any individual task to **`Off`** (12 languages). All API keys stay strictly local (`0600` permissions in `~/.crossmem/providers.json`).

![CrossMem Models and Keys Hub (en)](assets/previews/en/models.webp)
*Models & keys hub: «Shared settings for all IDEs / Only Codex» toggle, free Gemini API auto-cascade, local Ollama GPU server, and warm multiplexed Subscription CLI pool (`agy`, `codex`, `claude`, `gemini`).*

| Preset | What You Connect | IDE Quota Used | What You Get |
| :--- | :--- | :---: | :--- |
| **1. Zero-Key Offline** *(Default)* | Nothing | `0%` | `<50 ms` FTS5 + Graph + CPU `EmbeddingGemma 2` search, local PDF/DOCX/XLSX/Markdown indexing, Context X-Ray, Bookmarks, 12-language UI. |
| **2. Free Cloud (`0%` IDE Quota)** | Free Google Gemini API key(s) | **`0%`** | Everything above + Chronicle Project Memory, Tidy Memory, Contradiction Guard, Smart `/compact`, `~0.3 s` `gemini-decision-2` rerank (up to `20,000 req/day` with `gemini-decision-1` reserve), SSE live heartbeat & multi-key rotation. |
| **3. 100% Private Local PC** | Local `Ollama` / `LM Studio` (`>= 8B`) | `0%` | Full AI memory, GPU semantic vectors (`bge-m3` / `qwen3-embedding`), offline Rerank & Smart `/compact` — **0 bytes leave your machine**. |
| **4. Combo Tandem *(Recommended)*** | Free `Gemini Decision` + Subscription CLI (`agy`/`codex`/`claude`) or API (`NVIDIA NIM` / OpenAI / Anthropic) | Minimal | Free `0.4 s` radar handles filtering & reranking; your strongest model fires only on real architectural turns via a warm multiplexed CLI broker (up to 8 concurrent sessions). |

---

## 🔖 5. Bookmarks, Zero-Patch Codex Topbar, `5h/1w` Quotas & Diagnostics

- **Local Per-Chat Bookmarks (`🔖`):** Flag any key prompt or reply right inside the conversation to jump straight back in 1 click (strictly per-chat, with instant Undo).
- **Zero-Patch Codex Topbar & `5h/1w` Quota HUD:** Identical sticky topbar (`[🔍][📝][🔖][██%][i]`) and live 5-hour / weekly Codex usage bars right next to the chat composer without ever patching Codex binaries.
- **Built-In Self-Diagnostics, Auth Checks & Opt-In Bug Reports:** Check all 6 subsystems live (daemons, SQLite DB, IDE hooks, honest CLI sign-in / Ollama / API key auth status, vectors with 1-click `vectors.db` auto-heal, sanitized logs), run **1-click Auto-Repair** locally offline, or optionally submit a double-redacted report (zero keys, paths, or chat text) and receive anonymous `#reportId` replies right inside Settings.
- **12 Native UI Languages (`100%` CI-Guarded):** Instant switching across `EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`.

---

## 🖥️ Platform & IDE Support (Honest Status)

| Target | Status | Details |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Verified** | Live-tested daily: Core Daemon, MCP, WebUI, plus `Codex (CrossMem)` Zero-Patch Topbar & `5h/1w` Quota HUD. |
| **macOS** | ✅ **Verified & CI-Tested** | CI passes on `macos-15` (Node 24). Supports both standalone `Codex.app` and `ChatGPT.app` via `crossmem launch codex` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) by [@MrRay57](https://github.com/MrRay57)). |
| **Linux** | ✅ **CI-Tested** | Full automated suite passes on `ubuntu-latest` (Node 22 & 24). MCP, CLI, Hooks & WebUI work natively *(Codex Desktop app is Win/macOS only)*. |
| **Google AntiGravity 2.0** | ✅ **Primary** | Native project IDs, Sidecar UI, hooks, search & Remote-SSH `plugin://` MCP App support (bundled in AntiGravity Features). |
| **OpenAI Codex Desktop & CLI** | ✅ **Primary** | Native project IDs, `$crossmem` skill, Zero-Patch topbar + `5h/1w` Quota HUD, `.turn-action-controls` bookmarks, and live 4-state `hooks/list` Trust verification. |
| **Claude Code / Claude Desktop** | ✅ **Primary** | JSONL session parser, MCP server (`memory_*`), `/crossmem` + `/crossmem-chat` commands, and live-verified `UserPromptSubmit` / `Stop` hooks ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1) by [@Vldmrkh](https://github.com/Vldmrkh)). |
| **OpenCode Desktop & CLI** | ✅ **Primary** | Native `opencode.db` SQLite parser, `opencode.json` MCP, plugin hook, reversible live topbar widget + bookmarks + limits HUD, and **zero vendor lock** across 75+ providers. |
| **Kiro IDE / CLI** | 🧪 **Beta** | Incremental parser for `~/.kiro/sessions/`, `workflow-step` subagent links, secret redaction, plus MCP & hooks setup ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2) by [@Vldmrkh](https://github.com/Vldmrkh)). |

---

## 🏗️ Architecture, 9 MCP Tools & CLI Reference

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(read-only)"] --> IDX["Incremental Parser\n(Native IDs + Secret Redactor)"]
  CDX["Codex Desktop / CLI\n(read-only)"] --> IDX
  CLD["Claude Code / Desktop\n(read-only)"] --> IDX
  OC["OpenCode / Kiro / Local Docs\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 Explicit MCP Tools + SEP-1865 UI\n(strict IDE host isolation)"]
  DB --> WEB["Unified 1-in-1 UI & ONNX Broker\nCodex Topbar · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Delta-Only PreInvocation & Stop Hooks\n(0 tokens on unchanged turns)"]
  LLM["Optional AI\nGemini SSE · Warm CLI Pool · Ollama · NVIDIA NIM · OpenAI · Claude"] -. opt-in .-> DB
```

<details>
<summary>🛠️ 9 MCP Tools, CLI Reference & Manual MCP Config</summary>

| MCP Tool | Purpose |
| :--- | :--- |
| `memory_app_open` | Open the native 1-in-1 CrossMem MCP App UI (`ui://crossmem/dashboard.html`) bound strictly to your current IDE & chat |
| `memory_search` | `<50 ms` cross-IDE search (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Read exact dialogue turns with strict total `maxChars` budget (default `12,000` chars) |
| `memory_related` | Cross-IDE IDF Relation Graph (shared files/symbols/citations) + parallel active chats |
| `memory_showcase` | 3-plane Chronicle showcase (`compact \| balanced \| deep`) or single-card lossless L3 `focusItemId` |
| `memory_save` | Create, enrich, update state, `supersedesTopicId`, `pin`, or `undo` a versioned Chronicle card |
| `memory_media` | Lazy multimodal index (`search`, `get_l1`, `register`) for screenshots, PDFs, audio, and docs |
| `memory_pipeline` | Strictly declarative JSON batch (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Index stats per IDE, detected Desktop apps, provider status (zero secrets), and `reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Start stdio MCP server
node ~/.crossmem/app/bin/crossmem.js ui              # Open local Web UI on http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js wizard          # Re-open the 60-second Setup Wizard
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Preview MCP & SKILL.md changes
node ~/.crossmem/app/bin/crossmem.js setup           # Auto-configure installed IDEs (with backup)
node ~/.crossmem/app/bin/crossmem.js index           # Incremental local index across all IDEs & docs
node ~/.crossmem/app/bin/crossmem.js status          # DB stats, detected IDEs, provider summary
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js kb add --dir ~/notes
node ~/.crossmem/app/bin/crossmem.js import --from claude-mem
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

- **Localhost-only:** WebUI & Core Daemon bind strictly to `127.0.0.1` with Content-Security-Policy and cross-origin CSRF checks.
- **No telemetry, no cloud database:** everything stays in `~/.crossmem/` (API keys in `0600` `providers.json`, never echoed back).
- **Built-in secret redactor:** masks `AIza...`, `sk-...`, `ghp_...`, URL credentials, private keys, and giant `base64` payloads.
- **Zero code execution primitives:** no `eval`, `new Function`, `node:vm`, or `shell: true`.
- **Verified CI:** `610+` automated unit tests + 6 headless Chromium Playwright E2E suites + resource leak audit on **Linux, Windows, and macOS** (Node 22 & 24).

---

## 🤝 Contributors & Community

CrossMem grows thanks to engineers testing it in daily work, sending PRs, and sharing sharp diagnostics:

- **[@Vldmrkh](https://github.com/Vldmrkh)** — first external code contributor to CrossMem: fixed Claude Code's `Stop` hook (`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), built the incremental **Kiro IDE** parser ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)), and drove semantic card search + Ollama GPU Radar ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)).
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** — macOS Codex Desktop detection inside `ChatGPT.app` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)), native AntiGravity theme palette & macOS `⌘⇧F` shortcuts ([Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)), and Wrapped 2026 spark.
- **[@DiMaSta16](https://github.com/DiMaSta16)** — root-caused AntiGravity 2.40+ Remote-SSH `remoteWindowSecurity.js` loopback filtering ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)).
- **Community ideas & field diagnostics:** `@KvantMiloserdiya` (OpenCode & zero vendor lock), `ArkadiyShuvaev` (`.md` / Obsidian folders & `_kb-index.md` mirror), `Rub_paul` (overlay-free MCP + Web UI mode), `Kernell` (`claude-mem` importer), `Del137` (OpenCode + Basalt field test, `crossmem mcp` & `--no-patch`), `@Soodoqie` ([Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)) & `Varim` (per-task local `OpenAI / Ollama` pinning & offline Radar routing), and `Nilesh Sharma` (`maxChars` turn-reading budget).

Pull requests and new IDE parsers are always welcome!

---

## 💜 Support & Donate

If **CrossMem** saves you time across AntiGravity, Codex, Claude, OpenCode, and Kiro every day, please give the repo a ⭐ **GitHub Star** or support development:

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Bank Cards (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Cards & Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Crypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 License

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
