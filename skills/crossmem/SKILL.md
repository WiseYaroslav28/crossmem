---
name: crossmem
description: >-
  Fast (<50ms) cross-IDE local memory across AntiGravity, Codex, and Claude plus a
  3-plane Chronicle (native multi-folder projects, isolated chats, Branch Merge,
  handoffs, Smart /compact, and lazy media L0/L1 index). Use before re-deriving past
  decisions, debugging recurring bugs, searching chats across IDEs, finding
  screenshots/PDFs, opening the CrossMem UI ($crossmem / /crossmem), or handing work
  off between apps.
---

# CrossMem — Agent Usage Rules

1. **Read progressively (never dump everything upfront):**
   - **Plane 1** cards in `memory_showcase` already include full Layer 3 depth — do not re-fetch them.
   - **Plane 2** and **Plane 3** rows are a compact radar/index. Drill into full depth via `memory_showcase(focusItemId="...")` **only** when the current task actually touches that topic.
2. **Respect epistemic trust & rejected branches (`epistemicStatus`):**
   - `user_canon` and `verified` are hard constraints; verify `unverified` claims in code before acting.
   - Do **not** re-propose `rejected_verified` / `refuted_myth` option branches unless new evidence invalidates the old reason.
3. **Narrow-First Search & Native Project/IDE Isolation (`memory_search`):**
   - **Always start narrow, widen ONLY if needed** — never dump global hits when the question is local:
     1. *Inside this chat* (*"what did I say earlier here?"*): pass **`sessionUid`** (single-chat search — 0 cross-chat noise).
     2. *Inside this project*: pass **`workspace` + `scope: "project"`** (add **`sources: ["codex"]`** or **`["agy","codex"]`** when the user names specific IDE(s), or **`excludeSources`** to omit one).
     3. *Across projects / global*: expand to **`scope: "all"`** only when narrow search misses or the task explicitly spans projects.
   - Use **`role: "user" | "assistant" | "error"`**, **`since: "7d"`**, and **`includeSubagents: true`** only when filtering by speaker, recency, or subagent logs.
   - Standalone projectless chats (`global-unassigned`) are strictly isolated per chat and never share memory with other chats.
   - If the user uses **Record-only (`on_demand`)** mode, Chronicle is not auto-injected — call `memory_showcase` explicitly when project history is relevant.
4. **Chain multi-step lookups in 1 call (`memory_pipeline`):**
   - Use `memory_pipeline` (`search -> related -> read_turns -> filter -> project_fields`) so bulky intermediate excerpts stay server-side out of model context.
5. **Read media lazily (`memory_media`):**
   - Check compact `L0` cards first (`action: "search"`), pull `L1` outline + `file://` path (`action: "get_l1"`) only if needed, and open the original file last.
   - Use `action: "scan"` (0 API calls) to discover new screenshots/PDFs; run `action: "enrich"` only when the user explicitly requests AI descriptions.
6. **Smart `/compact` & cross-IDE handoffs:**
   - Before compacting a long chat or switching IDEs, call `memory_showcase(scope="compact-prep", sessionUid="...")` or open `memory_app_open({ tab: "compact" })` to keep decisions/rules and drop noise cleanly.
7. **Keep Chronicle crisp (`memory_save`):**
   - Enrich an existing open card (`topicId`) instead of creating duplicates; use `supersedesTopicId` when replacing a prior decision; update `kind: "handoff"` at milestones or IDE switches.
8. **Open the native 12-language dashboard (`memory_app_open`):**
   - On `$crossmem`, `/prompts:crossmem`, `/crossmem`, `/crossmem-setup`, `/crossmem-chat`, or requests to run the setup wizard, configure this chat's memory, view/edit memory, run Smart `/compact`, or manage keys, call `memory_app_open({ tab, cwd, workspace, sessionUid })` (`tab`: `chronicle | search | compact | media | settings | wizard | chat-settings`). Always pass your active `cwd` if known so multi-folder projects bind instantly.

## On-Demand References (Load ONLY When Needed)

Read a reference file below **only** when the current task specifically requires its details:
- [references/chronicle-and-projects.md](references/chronicle-and-projects.md) — Native multi-folder projects (`agy:*` / `codex:*` / `manual:*`), isolated chat branches & Branch Merge, Record-only vs Auto-inject modes, and 3-plane lifecycle.
- [references/pipeline-and-media.md](references/pipeline-and-media.md) — Declarative `memory_pipeline` JSON recipes, `gemini-decision-1` zero-output-token reranking (`filter.question`), and Media L0/L1 scan/enrich parameters.
- [references/ui-compact-and-models.md](references/ui-compact-and-models.md) — Native MCP App UI tabs, Smart `/compact` & Handoff workflow, and BYOK + Subscription CLI Hot Pool / task tandem routing.
