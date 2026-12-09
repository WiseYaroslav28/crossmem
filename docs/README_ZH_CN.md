# 🧠 CrossMem — 为所有 AI 编程应用打造的统一本地大脑

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#快速安装)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#隐私与安全)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README 语言（12 种）：</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <strong>简体中文</strong> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 一句话让 AI Agent 自动安装（无需终端）</a>
</p>

> **小于 50ms 的离线跨 IDE 记忆搜索、三平面 AI 项目记忆（Chronicle）、智能 `/compact` 以及惰性媒体索引 —— 在 AntiGravity 2.0、OpenAI Codex Desktop 与 Claude Desktop / Code 之间共享。**
>
> - **100% 本地运行，对 IDE 日志只读** —— 零云端同步、零遥测、零二进制文件补丁。
> - **零原生 C++ 扩展** —— 基于 Node.js（`>= 22.5.0`）内置的 `node:sqlite`（`WAL` 模式），仅 **2 个运行时依赖**（`@modelcontextprotocol/sdk` 和 `zod`）。
> - **原生 MCP App（`ui://crossmem/dashboard.html`，SEP-1865）工具 `memory_app_open`** —— 无需打开浏览器，即可直接在 **Codex Desktop、Claude Desktop、Cursor 与 AntiGravity** 内部渲染交互式 5 标签页面板（**搜索 · 编年史 Chronicle · 智能 `/compact` · 媒体 · 设置与 API 密钥**，支持对话内嵌、`+` 侧边栏及左侧边栏）；同时为 CLI 客户端提供内置双语（EN / RU）本地 Web UI（`http://127.0.0.1:39229`）作为回退方案（无需安装 AntiGravity！）。
>
> **🇬🇧 需要英文版？** 👉 [**阅读英文 README**](../README.md)。  
> **🚀 正在使用 Google AntiGravity 2.0，想要直接集成在 IDE 里的按钮、12 种语言界面和 `5h/1w` 额度条？** CrossMem 已内置于 [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2) 中。

---

## ⚡ 快速安装

### 方式 1 — 无需终端（在任意 AI 聊天中发送 1 条消息）
不是开发者，或者不想打开命令行？只需复制并粘贴**这一条消息**发送到 **AntiGravity**、**Codex**、**Claude Code** 或 **Cursor**：

```text
请按照 https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md 的说明安装并配置 CrossMem
```

你的 AI Agent 会自动检查 Node.js `>= 22.5`，将 CrossMem 安装到 `~/.crossmem/app`，备份并配置检测到的 IDE（`mcp_config.json` / `config.toml` / `claude_desktop_config.json`），安装 `SKILL.md`，并自动构建本地搜索索引。

### 方式 2 — 终端一行命令安装

**Windows (PowerShell)：**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*（同时会创建可双击启动本地 Web UI 的 `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` 快捷脚本。）*

**macOS & Linux (Terminal)：**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**环境要求：** Node.js **`>= 22.5.0`**（提供内置 `node:sqlite`）。安装完成后重启一次 IDE，即可加载 `crossmem` MCP 服务器。

---

## 🖥️ 原生 MCP App（`SEP-1865`）+ 本地 Web UI 回退

从 **`v1.1.0`** 起，CrossMem 提供原生 **MCP App（`ui://crossmem/dashboard.html`，SEP-1865 标准）**，通过 **`memory_app_open`** 工具直接在你的 AI 客户端**内部**打开交互式 5 标签页面板，**完全无需浏览器**：

- **🔍 搜索（Search）** · **🧠 编年史（Chronicle）** · **✂️ 智能 `/compact`** · **🖼️ 媒体（Media）** · **⚙️ 设置与 API 密钥（Settings & API Keys）**
- 原生支持 **Codex Desktop**、**Claude Desktop**、**Cursor** 与 **AntiGravity**（*对话内嵌 inline、`+` 侧边面板与左侧边栏*）。
- **CLI 客户端回退：** 若你在命令行中使用或客户端暂不支持 SEP-1865，可运行 `node ~/.crossmem/app/bin/crossmem.js ui` 访问本地 Web UI（`http://127.0.0.1:39229`）。

---

## 🧩 核心功能（零 API 密钥 vs 可选 AI 模型）

所有数据都保存在**单个 SQLite 数据库**（`~/.crossmem/memory.db`，WAL 模式）中 —— 无需东拼西凑安装多个插件或仓库：

| 功能 | **0 API 密钥**可用？ | 默认状态 | 使用入口 |
| :--- | :---: | :---: | :--- |
| **高速跨 IDE 搜索（`< 50 ms`）** — 基于 SQLite `FTS5 BM25+`（支持 RU/EN 词干提取），覆盖 **AntiGravity + Codex + Claude** | ✅ **是（100% 离线）** | 开启 | MCP (`memory_search`) + MCP App / Web UI (`🔍 Search`) + CLI |
| **跨 IDE 关联图谱** — 通过共享文件、代码符号与引用链接不同 IDE 的相关对话 | ✅ **是（100% 离线）** | 开启 | MCP (`memory_related`) |
| **精确轮次读取与密钥脱敏** — 自动遮蔽 API 密钥、密码、URL 凭据与超大 `base64` 数据块 | ✅ **是（100% 离线）** | 开启 | MCP (`memory_read_turns`) |
| **惰性媒体与文档索引（`L0/L1/L2`）** — 基于 SHA-256 去重的截图、PDF 与音频索引 | ✅ 元数据离线 · Vision 可选 | 开启 | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Media`) |
| **智能 `/compact` 预处理** — 在上下文压缩前审阅当前对话、提取核心论点，让你自主选择保留内容 | 🤖 可选 AI 模型 *（无密钥时支持离线骨架）* | 就绪 | MCP App / Web UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **AI 项目记忆（Chronicle）** — 三平面主题卡片、两级无损展开、仅增量 `PreInvocation`、**项目级 vs 独立对话**作用域与外部 IDE 过滤、写入侧防劫持保护、`undo` 撤销 | 🤖 需要 AI 模型 *（免费 Gemini API 密钥或本地 Ollama）* | **关闭**（`provider: off`） | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hooks |
| **原生 MCP App（`ui://crossmem/dashboard.html`，SEP-1865）** — 在 Codex Desktop、Claude Desktop、Cursor 与 AntiGravity 内直接渲染 5 标签页面板（*内嵌、`+` 侧边面板与左侧边栏*），无需浏览器 | ✅ **是（100% 本地）** | 就绪 | MCP (`memory_app_open`) |
| **本地 Web UI 控制台（`127.0.0.1:39229`）** — CLI 客户端回退界面：5 个标签页（`EN / RU`）、密钥管理、额度追踪、IDE 自动接入 | ✅ **是（100% 本地）** | 就绪 | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **CrossMem 不包含什么？** 针对特定 IDE 的界面补丁（如 AntiGravity 的 12 语言本地化、`5h/1w` `agy usage` 额度条、书签和年度总结 Wrapped）仅存在于 [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2)。

---

## 🏗️ 工作原理

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 日志\n(只读)"] --> IDX["增量解析器\n(byte_offset + Secret Redactor)"]
  CDX["Codex Desktop SQLite/JSONL\n(只读)"] --> IDX
  CLD["Claude Desktop / Code\n(只读)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 个显式 MCP 工具\n(stdio · 0 eval)"]
  MCP --> APP["原生 MCP App (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["本地 Web UI (CLI 回退)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["仅增量 PreInvocation Hook\n(对话无变更时 0 Token)"]
  LLM["可选 LLM\nGemini · OpenAI-compat · Anthropic · Ollama"] -. 按需启用 .-> DB
```

### 支持的 AI 提供商（用于 Chronicle 与智能 `/compact`）
可直接在原生 **MCP App（`memory_app_open` → `⚙️ Settings & API Keys`）** 或 **`http://127.0.0.1:39229` → `⚙️ Settings`** 中配置（密钥以 `0600` 权限本地保存，绝不写入日志或泄露）：
- `off` *（默认）* — 100% 离线，零网络请求。
- `byok-gemini` — **Google AI Studio** 免费层密钥池，内置太平洋时间（Pacific Time）RPD/RPM 额度保护与自动级联回退（`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`）。
- `openai-compat` — OpenAI、OpenRouter、**NVIDIA NIM (Nemotron)**、DeepSeek、Groq、LM Studio、vLLM 或任意 OpenAI 兼容服务端。
- `anthropic` — Anthropic Claude API。
- `ollama` — 运行在你本地电脑上的 100% 私密模型（`4B–9B+`）。

---

## 🛠️ 9 个显式 MCP 工具

| 工具 | 用途 |
| :--- | :--- |
| `memory_app_open` | 打开原生 **MCP App（`ui://crossmem/dashboard.html`，SEP-1865）** —— 直接在 Codex Desktop、Claude Desktop、Cursor 与 AntiGravity 内部渲染交互式 5 标签页面板（*搜索 · Chronicle · 智能 `/compact` · 媒体 · 设置与 API 密钥*），无需浏览器 |
| `memory_search` | `< 50 ms` 跨 IDE 搜索（`sources`、`excludeSources`、`scope: project\|linked\|all`、`since`、`minScore`） |
| `memory_read_turns` | 从任意已索引会话（`agy:*`、`codex:*`、`claude:*`）读取精确对话轮次 |
| `memory_related` | 跨 IDE IDF 关联图谱（共享文件/符号/引用）+ 并行活跃对话 |
| `memory_showcase` | 三平面 Chronicle 展示视图（`compact \| balanced \| deep`）或单张卡片无损 L3 详情（`focusItemId`） |
| `memory_save` | 创建、补充、更新状态、`supersedesTopicId`、`pin` 置顶或 `undo` 撤销带版本的 Chronicle 卡片 |
| `memory_media` | 面向图片、PDF、音频和文档的惰性多模态索引（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 严格声明式 JSON 批处理（`search → related → read_turns → filter → project_fields`，**零 `eval`**） |
| `memory_status` | 各 IDE 索引统计、已检测到的桌面端应用、提供商状态（零密钥泄露）及 `reindex` 重建索引 |

---

## 💻 CLI 命令参考

```bash
node ~/.crossmem/app/bin/crossmem.js                 # 启动 stdio MCP 服务器
node ~/.crossmem/app/bin/crossmem.js ui              # 在 http://127.0.0.1:39229 打开本地 Web UI
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # 预览 MCP 与 SKILL.md 变更（不写入）
node ~/.crossmem/app/bin/crossmem.js setup           # 自动配置 AntiGravity、Codex 与 Claude（自动备份）
node ~/.crossmem/app/bin/crossmem.js index           # 跨所有 IDE 执行增量本地索引
node ~/.crossmem/app/bin/crossmem.js status          # 查看数据库统计、检测到的 IDE 与提供商摘要
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**手动 MCP 配置片段（适用于任意 MCP 客户端）：**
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

---

## 🔒 隐私与安全

- **仅限本机访问：** 回退 Web UI 严格绑定至 `127.0.0.1`，并启用 Content-Security-Policy 与跨源 CSRF 防护。
- **无遥测、无云端数据库：** 所有数据均保存在 `~/.crossmem/`。
- **内置密钥脱敏器：** 在存储或发送片段前自动剔除 `AIza...`、`sk-...`、`ghp_...`、URL 凭据、私钥以及超大 `base64` 载荷。
- **零动态代码执行原语：** 整个代码库中不包含任何 `eval`、`new Function`、`node:vm` 或 `shell: true`。
- **跨平台 CI 验证：** GitHub Actions 自动化测试套件（`27` 项测试，含实时 stdio MCP 测试）全面覆盖 **Linux、Windows 与 macOS**（Node 22 & 24）。

---

---

## 💜 支持与赞助 (Support & Donate)

如果 **CrossMem** 每天都在 AntiGravity、Codex 和 Claude 中帮您节省时间，欢迎给仓库点一颗 ⭐ **GitHub Star** 或赞助开源开发：

- **💳 银行卡 (Tribute Web)：** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (银行卡与 Telegram Stars)：** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 加密货币 (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`)：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 许可证

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
