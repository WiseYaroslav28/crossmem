# Chronicle Planes, Native Projects & Branch Merge

Read this reference when managing project boundaries, cross-IDE links, isolated chat branches, or Chronicle memory modes.

## 1. Three-Plane Memory Architecture
- **Plane 1 (Focus):** Active tasks, bugs, hard rules, and recently touched topics (`<= 3` turns). Delivered with full Layer 3 depth (canon facts, adopted/rejected option branches, known defects, file anchors).
- **Plane 2 (Background):** Warm medium summaries (`4..8` turns). Shown as concise 2-line radar entries; drill down with `memory_showcase(focusItemId="<topicId>")` only if touched.
- **Plane 3 (Deferred Radar):** Older open topics (`9..15` turns) kept as 1-line anchors so forgotten requirements stay discoverable at minimal token cost.
- **Quarantine & Archive:** Completed/superseded topics cool into quarantine (`10` steps) then deep archive. Non-mutating Pre-Turn Radar can temporarily resurface an archived topic if the user mentions it again.

## 2. Native Multi-Folder Projects & Isolation
- CrossMem recognizes native project entities from both **AntiGravity** (`agy:<projectId>`) and **Codex Desktop** (`codex:<projectId>`, including modern `.codex-global-state.sqlite` multi-folder projects) plus user-created **`manual:<slug>`** projects.
- **Cross-IDE Auto-Linking:** Projects across *different* IDEs that share overlapping canonical folders or matching git remotes auto-link so AntiGravity and Codex share one project Chronicle seamlessly. Distinct projects inside the *same* IDE are never merged automatically.
- **Strict Projectless Isolation:** Standalone chats outside any project (`global-unassigned`) are strictly isolated per `sessionUid` by default — unrelated standalone chats never share cards.
- **Project vs Isolated Chat Scope:** Users can toggle any chat between **Whole Project** (with optional per-IDE toggles for `+ Codex` / `+ Claude` / `+ AntiGravity`) and **Chat Only** (private branch isolated to this conversation).
- **Branch Merge:** When work in an isolated chat branch finishes, the user can merge branch cards back into the shared project Chronicle via the UI (with conflict preview & per-topic resolution).

## 3. Memory Modes & Agent Behavior
- **Record + Auto-inject (`every_turn` / `session_start`):** Background Stop hook crystallizes facts after completed turns; PreInvocation hook injects only compact deltas when topics change.
- **Record-only (`on_demand`):** Chronicle still records cards after turns, but nothing is auto-injected into prompts. In this mode, call `memory_showcase(workspace="...", sessionUid="...")` explicitly whenever prior project context would help.
- **Anti-Spam Write Rules (`memory_save`):**
  - Prefer updating an existing `topicId` over spawning near-duplicate topics.
  - Set `supersedesTopicId` when a new decision replaces an older one so the rejected option stays traceable.
  - Never request or assume automated pinning — only humans pin cards.
