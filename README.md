# 🧠 CrossMem v1.12 — One Local Brain for All Your AI Coding Apps

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-590%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-platform--ide-support-honest-status)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-4-chat-bookmarks-zero-patch-codex-topbar-5h1w-quotas--12-languages)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-privacy--security)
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

> **Give AntiGravity 2.0, OpenAI Codex, OpenCode, Claude Code, and Kiro IDE one fast local memory (`~/.crossmem/memory.db`) — `<50 ms` cross-IDE search, structured Project Memory («Chronicle»), interactive Smart `/compact`, and local Chat Bookmarks in one 12-language UI. Zero cloud sync, zero telemetry, zero vendor lock.**
>
> **🇷🇺 Нужна инструкция на русском?** 👉 [**Читать полный README на русском**](docs/README_RU.md)

---

## 🧭 AntiGravity Features vs CrossMem — Which One Should You Install?

- **Working primarily in Google AntiGravity 2.0?** Install [**AntiGravity Features v5.8**](https://github.com/WiseYaroslav28/antigravity-features-v2) — **CrossMem is already bundled inside**, plus 12-language AntiGravity UI translation, dual `5h/1w` quota bars, Chat Width presets, Wrapped 2026, and zero-restart Hot Backend Handoff.
- **Working in OpenAI Codex Desktop / CLI, OpenCode Desktop / CLI, Claude Code / Desktop, Kiro IDE, or Cursor** *(or sharing memory between them and AntiGravity)*? Install **CrossMem v1.12** below. Both tools read and write the exact same local database (`~/.crossmem/memory.db`) and share the identical 1-in-1 interface.

### ✨ What's New in v1.12.9 – v1.12.15 (60-Second Activation, Sleep Consolidation, Contradiction Guard & Offline Docs)
- **60-Second Memory Activation, Unified Key Auto-Enable & 5-Chat Warmup (`v1.12.15`):** Adding a free Gemini API key anywhere (Settings, Wizard, Codex, AntiGravity, or Sidecar) now automatically activates `byok-gemini`, `every_turn` hooks, and 0-output-token `gemini-decision-1` search reranking (preserving manual `on_demand` opt-outs); empty Project Memory tabs show a direct Quick-Start card (inline free Gemini key, 1-click detected IDE CLI with honest quota notice, or Search & widgets only) and a 1-click **"Build from last 5 chats (~20s)"** warmup button when chats already exist; `computeOnboardingState()` is now the single source of truth shared with AntiGravity Features; and Diagnostics cleanly expires recovered `auto_patcher` errors and ignores transient offline `AutoUpdater` network timeouts ([Issue #28](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/28), [Issue #29](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/29)).
- **Sleep Consolidation ("Tidy Memory"), Proactive Contradiction Guard & Local Office/PDF Parsing (`v1.12.11` – `v1.12.12`):** Preview and apply safe memory cleanup (archive completed plans, merge duplicates, tighten summaries, detect missing `linked_files` on disk) with full **1-click Undo** and automatic idle triggers (never burning subscription CLI quotas unless opted in); catch violations of pinned rules and repeated failed approaches via `gemini-decision-1` (`~98–99%` precision); index local **PDF, DOCX, XLSX, HTML, and CSV** files offline on CPU with zero API keys; add an **NVIDIA NIM** preset; enforce a quality guard for Ollama (`>= 8B` recommended) and smooth Smart Compact progress bars; and fix 3 macOS edge cases (`darwin` memory heuristics, `/private/var` realpath keys, and FSEvents WAL watching).
- **Opt-In Diagnostics & Two-Way Anonymous Replies (`v1.12.9` – `v1.12.11`):** Self-healing runs 100% locally offline; diagnostic reports are **strictly opt-in** (double-redacted: zero secrets, paths, or chat text) with anonymous `#reportId` reply delivery straight back into your IDE Settings, plus a 12-language topbar diagnostic alert banner and **Wrapped 2026** multi-IDE summary.
- **Measured Real-World Impact (Blind A/B Benchmarks):** On real multi-IDE codebases, CrossMem Project Memory raised accurate factual recall from **0%** (unassisted hallucinations) to **~90%**, and Smart Compact scored **38.5/40 vs 14/40** (blind quality) against default `/compact` while keeping search latency under **`<50 ms`**.

### ✨ Earlier Highlights from v1.12.1 – v1.12.8
- **EmbeddingGemma 2 (Gemma 4 · 8K), BGE-M3 1024d, Guided Onboarding & Global Usage-Value Star Receipt (`v1.12.8`):** Upgraded default offline CPU semantic search to **EmbeddingGemma 2** (`~180 MB` `q4` text-only on Gemma 4, `768d`, `8,192` tokens, auto-prepared in background) and **BGE-M3 568M** (`~545 MB` `q8`, `1,024d`, `8,192` tokens), retiring obsolete `e5-small`; added visible `Setup` topbar pill, 4-row **Readiness Checklist**, 30-second **Golden Standard Gemini API** wizard recipe, 1-click **AntiGravity Features topbar** installer, 1-time CLI first-run notice, and a single global cross-IDE usage-value receipt prompt.
- **Full-Context Smart Compact, 5-IDE Uniform Buttons & Codex Hook Overflow (`v1.12.7`):** Smart `/compact` now delivers the complete AI-curated `KEEP / BRIEF / SILENTLY OMIT` prompt without script truncation, skips Pre-Turn Radar on `/compact` turns, restores `SILENTLY OMIT` parity in OpenCode, automatically spills oversized Codex post-compact handoffs into `<workspace>/.crossmem/compact-handoff.md` (auto-added to `.git/info/exclude`), unifies footer button order and styling across all 5 IDEs with a 12-language `Recommended` caption and 1-line IDE hint, removes duplicate `smartcompact` skills in GUI IDEs with immediate `pointerdown` slash interception, and stabilizes Windows CI quota cache timing.
- **Semantic Search for Chronicle Cards, Ollama GPU Radar & Unused Model Cleanup (`v1.12.6`, [Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8) by [@Vldmrkh](https://github.com/Vldmrkh)):** AI semantic search now covers **both chats and Chronicle cards** (so synonyms like `"мыло"` find `"email"` cards), local Pre-Turn Radar now supports **Ollama (GPU)** alongside ONNX with arbitrary model dimensions, `qwen3-embedding` uses its asymmetric `Instruct: ... Query:` prompt while filtering out short/slash-command noise (`/clear`, `"ddd"`, tool-call stubs), Settings dynamically displays the active embedding provider (`ONNX` / `Ollama GPU` / `Gemini API`) plus indexed card counts and a **Clear unused models** button, `/smartcompact` & `/smartcompact auto` provide a live slash menu with 1-click concise compaction, and Windows 11 `Codex (CrossMem)` shortcuts use a permanent multi-DPI icon (`~/.crossmem/icons/codex-crossmem.ico`) with automatic healing.
- **Adaptive Chronicle Intelligence, Multi-Session Warm CLI Broker & Per-Task Local Servers (`v1.12.5`):** Single warm `agy acp --stdio` and `codex app-server` processes now multiplex up to 8 isolated concurrent sessions (0 queue blocking across parallel chats), adaptive reasoning scales `Low / Medium / High` by task complexity, named local `OpenAI-compatible` servers (Qwen, LM Studio, Ollama) can be assigned per task (`Chronicle`, `Smart Compact`, `History Sync`, `Radar`) with zero silent cloud fallback, disputed claims undergo targeted 1-shot re-verification without dropping valid cards, and multi-IDE workspaces resolve cleanly across linked native project shards.
- **Codex Desktop Live Context & 1-Click Trust UX (`v1.12.2`):** Fixed `0%` context & idle Smart Compact on fresh Codex threads carrying temporary `local:client-new-thread:` sidebar IDs (reads true `conversationId` from visible transcript React fiber across multi-`<main>` layouts + backend quick-index fallback), upgraded `hooks/list` verification to strict JSON-RPC handshake + direct native `codex.exe` + 0-ms observed-execution fast-path, added a visible amber topbar indicator + 12-language Trust guidance banner when Codex hooks await approval, and auto-enables `every_turn` memory when you connect an AI provider (keeping manual `on_demand` opt-out respected).
- **Built-In Self-Diagnostics, 1-Click Auto-Repair & Anonymized Bug Reports:** Open **Diagnostics** in any IDE topbar or WebUI to inspect 6 live subsystems (daemons, SQLite DB, IDE hooks, models, vectors, recent sanitized errors), run 1-click Auto-Repair, or send a double-redacted report (zero API keys, zero chat text, zero local paths) straight to GitHub Issues — even without a GitHub account.
- **Unified 5-IDE Registry (`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`):** All 5 environments now share one strict parity contract (`ide_registry.js`), synchronized MCP & hook wiring (upgrading **Kiro IDE** from read-only search to full MCP + hooks), and unified persistent settings in `~/.crossmem/memory.db`.
- **Live 4-State Codex Desktop Hook Trust Verification:** The Setup Wizard ("Automatic Memory" step) and Diagnostics now probe `codex app-server` `hooks/list` live (`not_installed` / `awaiting_trust` / `trusted_unverified` / `active_verified`) with strictly idempotent hook writes and stable command paths so updates never reset your one-time Trust approval.
- **Smart Compact Model Display, Codex Bookmarks & Full 12-Language UI:** Smart Compact now displays your real active routed model (instead of a stale fallback label), Codex bookmarks anchor cleanly into native `.turn-action-controls` without overlapping narrow message text, and all 12 UI locales reach 100% coverage.

### ✨ What's New in v1.11 – v1.12 (Onboarding & Community PRs)
- **Kiro IDE Incremental Parser (`source: kiro`, [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2) by [@Vldmrkh](https://github.com/Vldmrkh)):** Read-only incremental indexing of `~/.kiro/sessions/`, `workflow-step` subagent linking, media markers, secret redaction, and full MCP/UI source filtering.
- **Claude Code `Stop` Hook Fix ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1) by [@Vldmrkh](https://github.com/Vldmrkh)):** Properly reads Claude Code's native `session_id` with `claude:` prefix so automatic background Chronicle crystallization runs cleanly after Claude replies.
- **Free 1-Minute Setup Wizard & Per-Chat Guide (`v1.11`):** Auto-opens on fresh install (`/?view=wizard`, `/crossmem-setup`, `crossmem wizard`), plus guided per-chat settings (`/?view=chat-settings`, `/crossmem-chat`), live `fs.watch` auto-reindexing for `.md` / Obsidian folders, and 1-click connect banners whenever a new IDE is detected on your PC.

### ✨ Highlights from v1.10 (Built from Community Feedback)
- **Local Knowledge Folders (`.md` / Obsidian / Tickets):** Point CrossMem at your Obsidian Vault, `docs/`, or ticket folders (`crossmem kb add --dir ...` or Settings → Modules). Files are incrementally indexed with YAML frontmatter, tags & secret redaction into `<50 ms` FTS5 search **and auto-surfaced by Pre-Turn Radar**.
- **Optional Chronicle Git / Obsidian Mirror (`_kb-index.md`):** Export or auto-mirror Chronicle cards into clean Git-friendly Markdown (`cards/*.md` + `_kb-index.md` with Obsidian `[[wikilinks]]`, `crossmem kb mirror --target .crossmem-kb --auto on`) while strictly preserving your handwritten `.md` notes.
- **Explicit "MCP + Web UI Only" Mode (No IDE Overlay):** Toggle off IDE overlays per app in Settings → Chat or run `crossmem config --overlay off` / `crossmem setup --no-patch --no-overlay` to keep pure MCP + `http://127.0.0.1:39229` with zero IDE UI injection.
- **One-Shot Importers + `crossmem mcp` Alias:** Migrate existing memory in one command with `crossmem import --from claude-mem` (read-only SQLite import + redaction) or `crossmem import --from markdown-dir --path <dir> --as-cards`, plus `crossmem mcp` works cleanly as a stdio MCP alias alongside `crossmem` / `crossmem serve`.

## 🖥️ Platform & IDE Support (Honest Status)

| Target | Status | Details |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Verified** | Live-tested daily: Core Daemon, MCP, WebUI, plus `Codex (CrossMem)` Zero-Patch Topbar & `5h/1w` Quota HUD. |
| **macOS** | 🧪 **CI-Tested** | Automated test suite passes on `macos-latest` (Node 22/24). Codex Desktop topbar launches via `crossmem launch codex` CLI *(real-Mac UI clicks welcome!)*. |
| **Linux** | 🧪 **CI-Tested** | Automated test suite passes on `ubuntu-latest` (Node 22/24). MCP, CLI & WebUI work natively *(OpenAI Codex Desktop app is Windows/macOS only)*. |
| **Google AntiGravity 2.0** | ✅ **Primary** | Native project IDs, Sidecar UI, hooks & search live-verified (also bundled in AntiGravity Features). |
| **OpenAI Codex Desktop & CLI** | ✅ **Primary** | Native project IDs, `$crossmem` skill, Zero-Patch sticky topbar + `5h/1w` Quota HUD, native `.turn-action-controls` bookmarks, and live 4-state `hooks/list` Trust verification. |
| **OpenCode Desktop & CLI** | ✅ **Primary** | Native `opencode.db` SQLite parser, `opencode.json` MCP, plugin hook, reversible ASAR live widget (Row-2 topbar + hover bookmarks + live composer limits HUD), and **zero vendor lock** across any of OpenCode's 75+ providers or custom OpenAI-compatible APIs. |
| **Claude Desktop / Claude Code** | 🧪 **Beta** | JSONL session parser, MCP server (`memory_*`), `/crossmem` + `/crossmem-chat` commands, and live-verified `UserPromptSubmit` / `Stop` Chronicle hooks *(Claude `Stop` hook verified & fixed by [@Vldmrkh](https://github.com/Vldmrkh) in [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1))*. |
| **Kiro IDE / CLI** | 🧪 **Beta** | Incremental parser for `~/.kiro/sessions/` (`session.json` + `messages.jsonl`), `workflow-step` subagent parent links, secret redaction, plus unified MCP & hooks setup *(session parser contributed & verified on 143 real sessions by [@Vldmrkh](https://github.com/Vldmrkh) in [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2))*. |

Automatic setup and repair target installed primary clients. Beta integrations are optional and independent of the CrossMem release channel. Existing connections remain in place. To opt in, use **Connections** or run `node ~/.crossmem/app/bin/crossmem.js setup --targets claude-code` with `claude-code`, `claude-desktop` or `kiro` as the target.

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

<details>
<summary>⚡ 1-Click Launch Shortcuts (Codex Desktop, CLI, Claude & WebUI)</summary>

- **Codex Desktop (Windows Zero-Patch Topbar):** `install.ps1` creates a **separate** **`Codex (CrossMem)`** shortcut on Desktop & Start Menu — your original Codex shortcut and `WindowsApps` files are **never modified**. Launching it opens your official Codex with the 1-in-1 header (`[🔍][📝][🔖][██%][i]`) and bottom `5h/1w` Quota HUD (`100%` chat width kept). *(Manual: `crossmem shortcut codex`, `crossmem launch codex`, or `crossmem setup --codexpp` for Codex++ users.)*
- **Codex CLI / Chat Panel:** click the **`$crossmem`** skill card, run `/prompts:crossmem`, or ask *"open CrossMem"*.
- **Claude Code / Desktop *(Beta)*:** type **`/crossmem`** or pick the `crossmem` MCP prompt.
- **Shared Core Daemon & WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (or `ui`) → `http://127.0.0.1:39229`.

</details>

---

## 🔍 1. Flexible Cross-IDE Search (`<50 ms`) — Find Past Decisions Without Burning Quota

**Why it beats built-in search:** Built-in IDE search only sees one app, and letting an AI agent manually grep raw transcript files burns subscription quota and fills your context window with noise. CrossMem indexes your local logs once into SQLite and returns clean, secret-redacted matches in **`<50 ms`**. Even better, its bundled **Narrow-First `SKILL.md`** teaches agents to search **this chat first → this project → selected external IDEs**, keeping results laser-focused.

![CrossMem v1.8 Search (en)](assets/previews/en/search.webp)
*Instant `<50 ms` search with `All / Project / Current chat` scope, multi-select `AGY · Codex · Claude`, speaker filter (`You / AI`), and subagent toggle.*

### How to Enhance & Combine Search Layers
- **Works immediately (`0` keys, `100%` offline):** **SQLite `FTS5 BM25+`** (morphological stemming) + **Relation Graph (`~3 ms`)**, which connects chats that edited the same files, touched the same symbols, or cited each other.
- **Add meaning & synonym recall (Semantic Vectors):** Enable one **shared PC vector index** across all IDEs (zero duplicate models or RAM spikes via cross-process lock):
  - **100% offline CPU:** `ONNX` (`EmbeddingGemma 2` `180 MB` fast or `BGE-M3 1024d` `545 MB` accurate)
  - **100% offline GPU:** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`)
  - **Cloud API:** `Gemini API` (`gemini-embedding-001`, 768d)
- **Add top-12 accuracy boost (Precision Rerank):** Re-order top hits using **free `Gemini Decision` (`~0.3 s`, `0` output tokens)**, **100% offline `Ollama`**, or fast **`API LLM`**. Rerank **never** burns your `5h/1w` CLI subscription quotas.
- **Control privacy & boundaries per IDE:** Toggle each layer independently per app (`profiles.agy | codex | claude`) or click **`Apply to all IDEs`**. Prefer strict isolation? Uncheck external IDEs in Search settings and keep every app inside its own sandbox.

![CrossMem v1.8 Search Settings (en)](assets/previews/en/search-settings.webp)
*Per-IDE search toggles (`BM25+`, `Graph`, `AI Vectors`, `Rerank`), pluggable `ONNX / Ollama / Gemini` shared vector index, and strict project isolation controls.*

---

## 🧠 2. Project Memory «Chronicle» — Stop Repeating Context Across Chats & IDEs

**Why it beats starting every chat from scratch:** New chats forget yesterday's constraints, while giant chats bury critical rules behind thousands of tool logs. **Chronicle** keeps your project's active goals, decisions, bugs, and rejected approaches in **3 compact planes**:
- **`Focus`** — full L3 facts, constraints, and file paths sent clearly to the agent.
- **`Background`** — 1–2 line summary for peripheral context.
- **`Later` & `Archive`** — title-only (`~0` tokens) or `0` tokens, **automatically surfaced right before your prompt** the moment you mention an old topic again.

A delta hook (`PreInvocation` + `Stop`) injects **0 extra tokens** on unchanged turns and updates cards in the background after the final reply (automated crystallizers can never self-pin temporary tasks).

![CrossMem v1.8 Unified Project Memory UI](assets/previews/en/unified.webp)
*1-in-1 sticky-topbar Project Memory inside Codex Desktop — native projects, Focus/Background/Later planes, isolated Chat Branches, and plain-language `?` tooltips.*

### Built for Real Multi-Project & Multi-IDE Workflows
- **Native IDE Project Entities (by Project ID):** Reads real projects from AntiGravity (`agy:<uuid>`) and Codex (`codex:<uuid>`). Handles **0-folder projects**, **multi-folder projects**, and **multiple separate projects sharing one directory** without ever merging unrelated work.
- **Strict Standalone Isolation (`🔒 Standalone chat`):** Projectless chats are strictly isolated per conversation — zero cross-chat leaks. Bind any standalone chat to a real or 0-folder project (`manual_project_lock = 1`) whenever you want.
- **Chat Branches & `↗ Merge branch (N)`:** Switch any chat inside a project to a private **Chat branch** to test risky ideas without polluting shared memory. Ready to land your findings? Click **`↗ Merge branch`** to inspect conflicts and choose per card (`Replace project card`, `Keep both`, `Keep project card`, `Skip`) with full revision history and `supersedes` links.
- **Cross-IDE Sharing or Strict Isolation:** Auto-links matching repos across `AntiGravity ↔ Codex ↔ Claude` (plus manual Link/Unlink), or turn off cross-IDE links whenever a project should stay single-IDE.

### How to Power Chronicle (Pick Your Balance of Cost, Privacy & Quality)
- **Free & `0%` IDE quota:** Connect a free Google Gemini API key pool (`gemini-decision-1` fast radar + SSE live heartbeat streaming + automatic `408/503` model cooldown).
- **100% Private / Air-Gapped:** Point Chronicle at local **`Ollama` / `LM Studio`** — zero prompts leave your computer.
- **No API Keys (Highest Reasoning):** Use your existing **Subscription CLI (`agy`, `codex`, `claude`, `gemini`)** with live dynamic model auto-discovery (no stale hardcoded model lists).
- **Combo Tandem *(Best balance)*:** Let free `gemini-decision-1` filter routine turns in `~0.4 s` (`0%` IDE quota) and wake up your strong CLI or cloud API model only when real decisions happen.

---

## ✂️ 3. Smart `/compact` & Context X-Ray — Compress Long Chats Without Blind Amnesia

**Why it beats default `/compact`:** Built-in IDE compaction is a blind black box — you trigger it and hope it didn't drop the exact API edge case, file path, or rejected approach you'll need five minutes later.
- **Live Context X-Ray:** Always-visible context meter (`██%`) in the sticky topbar shows exact fill level before the IDE hits auto-compact.
- **Interactive Thesis Triage:** Smart `/compact` extracts atomic theses **plus lazy media `L0` descriptions** (screenshots, PDFs, audio deduplicated by SHA-256) so **you choose `Keep full / 1-line / Drop` per topic** with live token-savings preview (**`75–89%`** reduction).
- **Lossless Handoff Option:** Prefer starting a clean fresh session? Copy a structured Handoff brief with your exact selected theses in 1 click.
- **Works with any connected AI engine:** Free Gemini API (`0%` IDE quota), 100% offline Ollama, OpenAI/Anthropic API, or Subscription CLI.

---

## 🔖 4. Chat Bookmarks, Zero-Patch Codex Topbar, `5h/1w` Quotas & 12 Languages

- **Local Per-Chat Bookmarks (`🔖`):** Flag any key prompt or agent answer right inside the dialogue with an inline label next to your cursor — jump straight back to critical code or decisions without endless scrolling. Bookmarks stay strictly local to each chat.
- **1-in-1 Sticky Topbar Everywhere (`12` Languages):** One shared UI engine (`src/unified_ui.js`) drives the **Codex Desktop Zero-Patch Topbar**, **MCP App (SEP-1865)**, **AntiGravity Sidecar**, and **Localhost WebUI** (`127.0.0.1:39229`) with strict active-chat binding and rich `?` tooltips on every control — switch instantly across **12 languages** (`EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`).
- **Always-Visible `5h / 1w` Quota HUD (Codex Desktop):** See real 5-hour and weekly Codex usage bars right next to the chat composer without hunting through settings.

![CrossMem v1.8 Models Hub & Live CLI Discovery](assets/previews/en/models.webp)
*Models Hub with free Gemini API pool, 100% offline Ollama, live Subscription CLI auto-discovery, SSE heartbeat streaming, and plain-language `?` tooltips.*

---

## ⚡ 4 Ready-to-Use Engine Presets (Quick Pick)

| Preset | What You Connect | IDE Quota Used | What You Get |
| :--- | :--- | :---: | :--- |
| **1. Zero-Key Offline** *(Default)* | Nothing | `0%` | `<50 ms` FTS5 + Graph search, ONNX semantic vectors (opt-in), Context X-Ray, Bookmarks, Media metadata, 12-language UI. |
| **2. Free Cloud (`0%` IDE Quota)** | Free Google Gemini API key(s) | **`0%`** | Everything above + Chronicle Project Memory, Smart `/compact`, `~0.3 s` Decision Rerank, SSE live heartbeat & multi-key pool. |
| **3. 100% Private Local PC** | Local `Ollama` / `LM Studio` | `0%` | Full AI memory, GPU semantic vectors (`bge-m3`/`qwen3-embedding`), offline Rerank & Smart `/compact` — **0 bytes leave your machine**. |
| **4. Combo Tandem *(Recommended)*** | Free `Gemini Decision` + Subscription CLI or API | Minimal | Free `0.4 s` radar handles noise & reranking; your strongest CLI/API model fires only on important architectural turns. |

---

## 🏗️ Architecture, 9 MCP Tools & CLI Reference

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 logs & projects\n(read-only)"] --> IDX["Incremental Parser\n(Native IDs + Secret Redactor)"]
  CDX["Codex Desktop SQLite & state\n(read-only)"] --> IDX
  CLD["Claude Desktop / Code (Beta)\n(read-only)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 Explicit MCP Tools + SEP-1865 UI\n(strict IDE host isolation)"]
  DB --> WEB["Unified 1-in-1 UI\nCodex Topbar · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Delta-Only PreInvocation & Stop Hooks\n(0 tokens on unchanged turns)"]
  LLM["Optional AI\nGemini SSE · CLI Pool · Ollama · OpenAI · Claude"] -. opt-in .-> DB
```

| MCP Tool | Purpose |
| :--- | :--- |
| `memory_app_open` | Open the native 1-in-1 CrossMem MCP App UI (`ui://crossmem/dashboard.html`) bound strictly to your current IDE & chat |
| `memory_search` | `<50 ms` cross-IDE search (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Read exact dialogue turns with strict total `maxChars` budget (default `12,000` chars, prevents MCP output overflows) |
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
node ~/.crossmem/app/bin/crossmem.js setup           # Auto-configure AntiGravity, Codex & OpenCode (with backup)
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

- **Localhost-only:** WebUI & Core Daemon bind strictly to `127.0.0.1` with Content-Security-Policy and cross-origin CSRF checks.
- **No telemetry, no cloud database:** everything stays in `~/.crossmem/` (API keys in `0600` `providers.json`, never echoed back).
- **Built-in secret redactor:** masks `AIza...`, `sk-...`, `ghp_...`, URL credentials, private keys, and giant `base64` payloads.
- **Zero code execution primitives:** no `eval`, `new Function`, `node:vm`, or `shell: true`.
- **Verified CI:** `84+` automated unit tests + headless Chromium UI E2E + resource leak audit on **Linux, Windows, and macOS** (Node 22 & 24).

---

## 🤝 Contributors & Community

CrossMem grows thanks to engineers testing it in daily work, sending PRs, and sharing sharp diagnostics:

- **[@Vldmrkh](https://github.com/Vldmrkh)** — first external code contributor to CrossMem: fixed Claude Code's `Stop` hook (`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)) and built the incremental **Kiro IDE** parser ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)).
- **[@DiMaSta16](https://github.com/DiMaSta16)** — root-caused AntiGravity 2.40+ Remote-SSH `remoteWindowSecurity.js` loopback filtering ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)).
- **Community ideas & field diagnostics:** `@KvantMiloserdiya` (OpenCode & zero vendor lock), `ArkadiyShuvaev` (`.md` / Obsidian folders & `_kb-index.md` mirror), `Rub_paul` (overlay-free MCP + Web UI mode), `Kernell` (`claude-mem` importer), `Del137` (OpenCode + Basalt field test, `crossmem mcp` & `--no-patch`), `@Soodoqie` ([Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)) & `Varim` (per-task local `OpenAI / Ollama` pinning & offline Radar routing), `Nilesh Sharma` (`maxChars` turn-reading budget), and **Arseniy** (Wrapped analytics).

Pull requests and new IDE parsers are always welcome!

---

## 💜 Support & Donate

If **CrossMem** saves you time across AntiGravity, Codex, and Claude every day, please give the repo a ⭐ **GitHub Star** or support development:

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Bank Cards (Web):** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Cards & Telegram Stars):** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Crypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 License

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
