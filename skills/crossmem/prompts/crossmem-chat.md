---
description: Open per-chat CrossMem memory settings (project binding, isolated chat branch, cross-IDE visibility & injection mode) for the current conversation
---
Call the `memory_app_open` MCP tool with `tab: "chat-settings"` (and pass your current workspace `cwd` and `sessionUid` if known) so the user can configure memory settings specifically for this conversation.
If this client cannot render MCP Apps inline, inform the user they can open the exact same screen at `http://127.0.0.1:39229/?view=chat-settings` or run `crossmem chat-settings`.
