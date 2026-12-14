---
description: Open CrossMem Smart /compact to selectively compress chat context while preserving active decisions, tasks & media
argument-hint: [auto]
---
Call the `memory_app_open` MCP tool with `tab: "compact"` and pass your current workspace `cwd` (and `sessionUid` if known) so the user can review extracted theses (`Keep` / `Brief` / `Drop`) and compact the session cleanly without losing decisions or pinned rules.
