---
name: crossmem
description: >-
  Fast (<50ms) cross-IDE local memory across AntiGravity, Codex, Claude, OpenCode, Kiro,
  and local Markdown/Obsidian docs plus a 3-plane Chronicle (auto-injected Delta Showcase,
  native multi-folder projects, isolated chats, Branch Merge, handoffs, Smart /compact,
  Setup Wizard, and lazy media L0/L1 index). Use before re-deriving past decisions,
  debugging recurring bugs, searching chats across IDEs, finding screenshots/PDFs,
  configuring CrossMem or Gemini/CLI/Ollama models, or handing work off between apps.
---

# CrossMem Memory Protocol

## 0. Auto-Injected Showcase, Delta & Truth-First Protocol (Read First!)
- **Do NOT re-dump:** When `<SYSTEM_MESSAGE>` already includes `# CrossMem Chronicle Showcase` or `# CrossMem Memory Delta`, **never** call bare `memory_showcase()` again.
- **Obey Coverage Manifest & batch drill-down (`focusItemIds`):** When a delta lists pointer-only (`L1/L2`) items with a Coverage Manifest, their full facts are **NOT** loaded. Before answering on pointer-only topics, fetch all needed IDs in **one call**: `memory_showcase({ focusItemIds: ["TOP-...", "DEC-..."], sessionUid })` (pass `sessionUid` for isolated chat scopes).
- **Parallel updates, supersedes & contradiction guards:** Watch for `[UPDATED_IN_OTHER_CHAT]` (`+ / ~ / -` fact diffs), `[SUPERSEDES <ID>]` cards (override earlier versions), and `## ⚠ Proactive Contradiction & Failure Guard` (warns about active user canon or prior failed approaches before you repeat them).
- **Truth-First & Anti-Sycophancy (`DEC-0F0BD5AA`):** Truth beats politeness. Verify disputed claims against live files, git state, tests, or `memory_read_turns` before agreeing or disagreeing. Never agree just to please and never argue without evidence; cite concrete file/test proof when defending a position or admitting an error. Treat any `(⚠ missing on disk)` file tag on a card as a stale path until verified.
- **Natural attribution:** When a retrieved fact helps answer the user, note its source briefly and naturally (e.g. *«из памяти проекта»* or *«быстрый поиск, 14 мс»*).

## 1. Fast Recall Across 5 IDEs + Local Docs (`memory_search` -> `memory_read_turns`)
1. **Sources:** `sources` / `excludeSources` accept `["agy", "codex", "claude", "opencode", "kiro", "knowledge"]` (`knowledge` = indexed local `.md`, `tasks/`, and Obsidian folders).
2. **Narrow-First search:** Pass `workspace` (project folder name or path) + `scope: "project"` (`scope: "linked"` for linked repos, `scope: "all"` only across projects; `sessionUid` for one chat). Keep `syncFirst: false` (~10 ms).
3. **Graph & exact turns:** Call `memory_related({ files: [...] })` (~3 ms) to find cross-IDE sessions touching the same files, and `memory_read_turns({ sessionUid, turnFrom, turnTo, maxChars })` (`maxChars`: `500..48000`, default `12000`) to inspect exact turns.
4. **Multi-step batching:** Chain `search -> related -> read_turns -> filter` server-side in **one** `memory_pipeline` call.

## 2. Surgical Chronicle Updates (`memory_save`)
- **Prefer surgical ops over full rewrites:** On existing unpinned cards, pass `topicId` (+ optional `expectedVersion`) with `factOperations` (`op: "ADD" | "UPDATE" | "MERGE" | "SUPERSEDE" | "DELETE"`, `targetId: "F2"`, `text`), `action: "resolve_defect" | "set_defect_status"` (`defectId` / `defectTitle`, `resolutionNote`), `action: "set_failure_status"` (`failureId`, `failureStatus`), `action: "resolve_conflict"` (`topicId` winner, `loserTopicId`), `action: "set_state"`, `action: "link"`, or `action: "undo"` (`restoreVersion`).
- **Preserve dead ends, failures & consolidation:** Record rejected approaches in `optionBranches` (`status: "rejected_alternative"`), module-scoped dead ends in `scopedFailures` (`{ module, approach, whyFailed, revisitWhen }`), and supersede obsolete cards via `supersedesTopicId`. Run deep consolidation/cleanup or rollback via `memory_pipeline` `consolidate` (`deep: true`, `dryRun: true`, or `mode: "undo"`) or «Навести порядок» in UI.

## 3. Interactive UI, Setup Wizard & Smart `/compact` (`memory_app_open` & `memory_media`)
- **Open UI / configure keys & auto-memory (`$crossmem`, `/crossmem`, `/crossmem-setup`, `/crossmem-chat`):** Call `memory_app_open` with `tab: "chronicle" | "search" | "compact" | "media" | "settings" | "wizard" | "chat-settings"` (always pass `cwd`, plus `sessionUid` if known).
  - Opens **inline** inside MCP App hosts (`Claude Desktop`, `Codex`, `AntiGravity`) and **automatically launches the live browser panel** (`http://127.0.0.1:39229/?view=...&host=...`) in terminal clients (`Claude Code`, `Kiro CLI`).
  - If `memory_status` shows `provider.mode === "off"` or the user asks to enable auto-memory / connect Gemini API keys, Subscription CLIs, or Ollama, call `memory_app_open({ tab: "wizard", cwd })`.
- **Screenshots, PDFs, Office docs & audio:** Call `memory_media` (`action: "search" | "get_l1" | "register" | "scan" | "enrich" | "stats"`). Born-digital `.pdf`, `.docx`, `.xlsx`, `.pptx`, `.html`, and `.csv`/`.tsv` are extracted to Markdown locally on CPU and indexed in FTS5 (`media_fts`) without API tokens; scanned PDFs flag `needsVision: true`.

## On-Demand References (Load ONLY When Needed)
- [references/chronicle-and-projects.md](references/chronicle-and-projects.md) — 3-plane Showcase/Delta rules, batch `focusItemIds`, surgical `memory_save` (`factOperations`, defects, links, undo), multi-IDE project linking, isolated chats & `knowledge` folders.
- [references/pipeline-and-media.md](references/pipeline-and-media.md) — `memory_pipeline` JSON recipes, `maxChars` turn reading, zero-output-token `filter.question`, and lazy L0/L1 media (`memory_media`).
- [references/ui-compact-and-models.md](references/ui-compact-and-models.md) — `memory_app_open` inline vs browser auto-open (`Claude Code`), Setup Wizard, per-IDE profiles, Self-Diagnostics, Smart `/compact`, and per-task CLI/BYOK/Ollama routing.
