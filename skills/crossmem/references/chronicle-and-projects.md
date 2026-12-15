# 3-Plane Chronicle, Auto-Inject Delta & Project Isolation

Read this reference when working with Chronicle project memory (`memory_showcase`, `memory_save`), auto-injected `# CrossMem Memory Delta` blocks, multi-IDE project linking, isolated chats, or local Markdown/Obsidian knowledge folders.

## 1. 3-Plane Chronicle & Auto-Inject Delta Architecture
- **Plane 1 (Foreground Active):** Full Layer 3 depth (goal, rationale, `[F1]..[FN]` canonical facts, option branches, open defects, next steps) for hot topics, pinned (`📌`) cards, and Pre-Turn Radar revivals (`[RADAR_LIFTED]`).
- **Plane 2 (Recent Context & Parents):** Medium Layer 2 summaries + parent context cards (`PARENT_CONTEXT`).
- **Plane 3 (Open Radar — No Open Topic Left Behind):** Compact Layer 1 TOC lines for every remaining open/parked/deferred topic so unfinished tasks never vanish behind a hard card cap.
- **Auto-Inject & Delta Showcase (`every_turn` / `session_start`):**
  - Turn 1 injects the baseline `# CrossMem Chronicle Showcase`. Subsequent turns inject only `# CrossMem Memory Delta` (changed/new/revived cards + `Additional High-Match Pointers`), or `0` tokens when unchanged (including on `claude --resume`).
  - **Never** re-call bare `memory_showcase()` when a Showcase or Delta block is already present in `<SYSTEM_MESSAGE>`.
- **Batch Lazy Drill-Down (`focusItemIds`):**
  - Expand multiple Plane 2/3 items or `Additional High-Match Pointers` in **one** tool call:
    ```json
    { "focusItemIds": ["TOP-A1B2C3D4", "DEC-E5F60718"], "sessionUid": "claude:..." }
    ```
  - Pass `sessionUid` whenever the chat uses isolated (`chat`) memory scope so private branch cards resolve cleanly.
- **Presets & Scopes:** `preset`: `"compact"` (~1.4K tok) | `"balanced"` (~3.5K, default) | `"deep"` (~7K). `scope`: `"project"` | `"chat"` / `"session"` | `"active-chats"` | `"compact-prep"`.

## 2. Surgical `memory_save` Operations & Epistemic Hygiene
- **Card `kind`:** `decision` | `topic` | `fact` | `handoff` | `exploration`.
- **Trust (`epistemicStatus`):**
  - `user_canon`: explicit user decision or constraint.
  - `verified`: confirmed by passing tests, build output, or live runtime check.
  - `unverified`: working hypothesis or automated draft (verify against live files or `memory_read_turns` before acting).
  - `disputed` / `refuted`: contradicted or disproven claim (keep recorded so future sessions avoid repeating dead ends).
- **Surgical Slot Edits (`factOperations`) — preferred over rewriting `canonFacts`:**
  ```json
  {
    "action": "upsert",
    "topicId": "DEC-A1B2C3D4",
    "expectedVersion": 4,
    "factOperations": [
      { "op": "UPDATE", "targetId": "F2", "text": "Port changed from 39220 to 39229 across all 5 IDEs." },
      { "op": "ADD", "text": "Claude Code auto-opens Web UI on 127.0.0.1:39229 when memory_app_open is called." },
      { "op": "DELETE", "targetIds": ["F5"] }
    ],
    "changeReason": "Updated port and Claude Code UI behavior"
  }
  ```
- **Defect Lifecycle (`resolve_defect` / `set_defect_status`):**
  ```json
  {
    "action": "resolve_defect",
    "topicId": "EXP-552EDECE",
    "defectTitle": "Duplicate child cards across multi-page batches",
    "resolutionNote": "Fixed via tokenized matchDuplicate signature in providers.js"
  }
  ```
- **Scoped Failure Memory & Conflict Resolution:**
  - Record module-scoped dead ends inside `memory_save` via `scopedFailures: [{ module, approach, whyFailed, revisitWhen, status: "active" }]`, toggle status via `{ "action": "set_failure_status", "topicId": "DEC-...", "failureId": "FAIL-...", "failureStatus": "resolved" }`.
  - Resolve conflicting cards atomically via `{ "action": "resolve_conflict", "topicId": "DEC-WINNER", "loserTopicId": "DEC-LOSER", "changeReason": "..." }` (supersedes loser card and records `supersedes` edge).
- **Card Linking, State Changes & Safe Undo:**
  - Link related cards: `{ "action": "link", "fromTopicId": "EXP-1", "toTopicId": "TOP-2", "relation": "subtopic_of" }` (`interacts | subtopic_of | depends_on | supersedes | contradicts`).
  - Close or park: `{ "action": "set_state", "topicId": "TOP-2", "state": "completed_archived" }` (`foreground_active | active_defect_subtask | parked_needs_return | deferred_backlog | disputed_awaiting_proof | completed_archived | superseded_archived | rejected_obsolete`).
  - Undo to previous or specific revision: `{ "action": "undo", "topicId": "TOP-2", "expectedVersion": 5, "restoreVersion": 3 }`.
  - Pinned cards (`pinned = 1`) are user-owned canon and protected against automated overwrites and sleep consolidation.

## 3. Multi-IDE Projects, Isolated Chats & Local Knowledge Base
- **5 IDEs + Local Knowledge (`sources`):** `agy` (AntiGravity), `codex` (Codex Desktop/CLI), `claude` (Claude Code/Desktop), `opencode` (OpenCode), `kiro` (Kiro IDE/CLI), and `knowledge` (local Markdown, `tasks/`, and Obsidian folders managed via UI or `crossmem kb add --dir <path> [--project <key>]`).
- **Auto-Linked Multi-IDE Projects:** Workspaces sharing canonical folder paths across AntiGravity, Codex, Claude, OpenCode, and Kiro automatically share `scope: "project"` search and Chronicle visibility unless restricted by per-project source toggles.
- **Projectless & Isolated (`chat`) Scope:** Chats outside a project (`global-unassigned`) or switched to **Only this chat** (`/crossmem-chat` / `tab: "chat-settings"`) keep private cards (`scope_session_uid`) with zero cross-chat leakage, and can later be promoted via **Branch Merge** in the UI.
