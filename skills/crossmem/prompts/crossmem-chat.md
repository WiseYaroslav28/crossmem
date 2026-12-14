---
description: Open per-chat CrossMem memory settings (bind to project, isolate only this chat, toggle cross-IDE visibility & injection mode)
---
Call the `memory_app_open` MCP tool with `tab: "chat-settings"` (and pass your current workspace `cwd` and `sessionUid` if known) to open per-chat CrossMem memory settings for this conversation.
In GUI MCP App hosts it opens inline; in terminal hosts like Claude Code `memory_app_open` automatically opens `http://127.0.0.1:39229/?view=chat-settings` bound to this session in the user's browser (also available via `crossmem chat-settings`).
