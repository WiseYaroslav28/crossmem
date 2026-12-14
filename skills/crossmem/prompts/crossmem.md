---
description: Open the interactive CrossMem memory dashboard (search, Chronicle memory, Smart /compact, wizard, chat-settings & AI settings)
argument-hint: [chronicle|search|compact|media|settings|wizard|chat-settings]
---
Call the `memory_app_open` MCP tool with `tab: "$ARGUMENTS"` (default `"chronicle"` if empty or invalid) and pass your current workspace `cwd` (and `sessionUid` if known) so CrossMem binds immediately to the active multi-folder project and chat.
In MCP App hosts (Claude Desktop, Codex, AntiGravity) the dashboard opens inline; in terminal hosts (Claude Code, Kiro CLI) `memory_app_open` automatically starts the local Core Daemon and opens `http://127.0.0.1:39229` in the user's browser (also available via `crossmem ui`).
