# 🧠 CrossMem v1.8 — 适用于所有 AI 编程应用的统一本地大脑

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-快速安装)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-v18-核心功能)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-隐私与安全)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README 语言 (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <strong>简体中文</strong> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 一句话代理安装（零终端操作）</a>
</p>

> **低于 50 ms 的离线跨 IDE 搜索、三平面 AI 项目记忆（Chronicle）、原生项目实体、支持冲突合并的对话分支、智能 `/compact` 与惰性媒体索引 — 在 AntiGravity 2.0、OpenAI Codex Desktop 与 Claude Desktop / Code 之间共享。**
>
> - **100% 本地运行且仅只读访问 IDE 日志** — 无云端同步、无遥测上报、零二进制补丁。
> - **跨 IDE 一比一统一界面** — 与 [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) 完全一致的吸顶导航栏界面，原生嵌入 **Codex Desktop**、**Claude Desktop**、**Cursor**（SEP-1865 MCP App `ui://`）、**AntiGravity Sidecar** 及本地 WebUI（`127.0.0.1:39229`），支持 **12 种语言**。
> - **严格绑定当前活跃对话** — 在 Codex 或 Claude 中打开 CrossMem 时，严格绑定至该 IDE 当前打开的对话与项目（绝不串入 AntiGravity 会话）。
>
> **🚀 正在使用 Google AntiGravity 2.0，还想要 12 语言 IDE 界面翻译 + `5h/1w` 配额进度条？** CrossMem v1.8 已内置于 [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) 中。

---

## 🖼️ 一比一统一界面预览 (v1.8)

*(基于干净的合成演示工作区实时渲染 — 零个人数据。)*

### 吸顶顶栏 + 项目记忆、原生项目与对话分支（Codex 内部）
![CrossMem v1.7 统一界面](../assets/previews/zh-CN/unified.webp)

### 灵活跨 IDE 搜索（`全部 / 当前项目 / 当前对话` + `AGY · Codex · Claude`）
![CrossMem v1.8 Search (zh-CN)](../assets/previews/zh-CN/search.webp)

### 模型中心、实时 CLI 发现、Gemini API 密钥池与详细 `?` 提示
<table><tr><td width="50%"><img src="../assets/previews/zh-CN/search-settings.webp" alt="CrossMem v1.8 Search Settings (zh-CN)" /></td><td width="50%"><img src="../assets/previews/zh-CN/models.webp" alt="CrossMem v1.7 模型与 CLI 提示" /></td></tr></table>

---

## ⚡ 快速安装

### 方式 1 — 零终端操作（在任意 AI 聊天中发送 1 条消息）
将其粘贴到 **Codex**、**Claude Code**、**Cursor** 或 **AntiGravity** 中：
```text
请按照以下说明安装并配置 CrossMem：https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### 方式 2 — 终端单行安装
**Windows (PowerShell)：**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS 与 Linux (Bash)：**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**环境要求：** Node.js **`>= 22.5.0`**（使用内置 `node:sqlite`，零 C++ 原生扩展，仅 2 个运行时依赖：`@modelcontextprotocol/sdk` 与 `zod`）。安装完成后重启一次 IDE。

### ⚡ 在 IDE 内一键启动
- **Codex Desktop / CLI：** 点击 **`$crossmem`** 技能卡片、输入 `/prompts:crossmem`，或直接发送 *“打开 CrossMem”*。
- **Claude Code / Desktop：** 输入 **`/crossmem`** 或选择 `crossmem` MCP 提示词。
- **浏览器备用入口（任意客户端）：** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`。

---

## 🧩 核心组成（0 API 密钥 vs 可选 AI 引擎）

全部数据均保存在单个本地 SQLite 数据库中（`~/.crossmem/memory.db`，WAL 模式）：

| 功能 | **0 API 密钥**可用？ | 默认状态 | 使用入口 |
| :--- | :---: | :---: | :--- |
| **灵活跨 IDE 搜索（`<50 ms`）** — `全部 / 项目 / 当前对话` + 多选 `AGY · Codex · Claude` + `你 / AI` + 子代理 + **Narrow-First** `SKILL.md` | ✅ **支持（100% 离线）** | 开启 | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **语义向量与精准重排（Rerank）** — 本机共享索引（**ONNX CPU / Ollama GPU / Gemini API**）+ 按 IDE 独立重排（**Gemini Decision / Ollama 离线 / API LLM**） | ✅ **ONNX / Ollama 100% 离线** | 按需启用 | 设置 (`🔍 搜索`) · MCP · UI |
| **跨 IDE 关联图谱** — 通过共同编辑的文件、代码符号与引用关联不同会话 | ✅ **支持（100% 离线）** | 开启 | MCP (`memory_related`) |
| **精确对话轮次读取与敏感信息脱敏** — 自动遮蔽密钥、密码、URL 凭据与超大 base64 | ✅ **支持（100% 离线）** | 开启 | MCP (`memory_read_turns`) |
| **惰性媒体与文档索引（`L0/L1/L2`）** — 基于 SHA-256 去重的截图、PDF 与音频索引 | ✅ 元数据离线 · Vision 可选 | 开启 | MCP (`memory_media`) · UI (`🖼️`) |
| **一比一统一界面（12 种语言）** — 吸顶导航栏、严格 IDE 对话绑定、详细 `?` 提示 | ✅ **支持（100% 本地）** | 开启 | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **AI 项目记忆「Chronicle」（BETA）** — 原生 AGY/Codex 项目、独立隔离、**对话分支与「↗ 合并分支」**、增量钩子 | 🤖 免费 Gemini API（`0%` IDE 配额）、CLI 或 Ollama | **关闭** *（按需启用）* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · 钩子 |
| **智能 `/compact`（BETA）** — 提取原子要点 + 媒体 `L0`，支持逐条选择 `保留完整 / 1 行 / 移除` | 🤖 免费 Gemini API、CLI、Ollama、OpenAI 或 Claude | 就绪 | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 `v1.8` 核心功能

### 1. 灵活多 IDE 搜索、独立 IDE 配置与可插拔向量 / 重排引擎
- **在搜索界面直接精确筛选范围与 IDE 组合：** 一键切换 **`全部对话 | 项目 | 当前对话`**，自由多选任意 IDE 组合（**`AGY · Codex · Claude`**），并按发言角色（**`全部 | 你 | AI`**）或 **`☑ 子代理`** 缩小范围。
- **由窄到宽的代理技能（Narrow-First `SKILL.md`）：** 代理会自动按由窄到宽的顺序检索（`sessionUid` → `scope: "project"` + 目标 `sources` → `scope: "all"`），避免无关对话带来噪音。
- **按 IDE 独立配置搜索 + 本机共享向量索引：** 为每个 IDE 独立开关 `BM25+`、`图谱`、`AI 向量` 与 `Rerank`（`profiles.agy | codex | claude`），支持一键 **`应用到所有 IDE`**；同时整机共享同一份物理向量索引，通过跨进程锁避免模型重复加载与内存飙升。
- **3 大向量提供方与 3 大重排引擎：** 可选 **`ONNX · CPU`**（`e5-small` / `EmbeddingGemma 300M`）、**`Ollama · GPU`**（`bge-m3`、`qwen3-embedding`、`nomic-embed-text`、`mxbai-embed-large`）或 **`Gemini API`**（`gemini-embedding-001`，768 维）；支持通过 **`Gemini Decision (~0.3s)`**、**100% 离线 `Ollama`** 或高速 **`API LLM`** 对前 12 条命中结果精准重排（绝不消耗 `5h/1w` CLI 配额）。

### 2. 原生项目实体与跨 IDE 自动关联
- 按原生 ID 直接读取 **AntiGravity**（来自 `~/.gemini/config/projects/*.json` 的 `agy:<uuid>`）和 **Codex**（来自 `.codex-global-state.json` 的 `codex:<uuid>`）的真实项目实体。
- 原生支持 **0 文件夹项目**、**多文件夹项目**以及**共享同一文件夹的不同项目**（绝不合并同一 IDE 内的两个独立项目）。
- 自动隐藏 Codex 临时草稿目录（`new-chat-*`、裸 UUID），并将旧版路径重复项折叠为干净的原生项目条目。
- 严格仅在**不同 IDE 之间**（`AGY ↔ Codex ↔ Claude`）根据路径重叠或 Git remote 自动关联匹配项目 — 同时提供 UI 手动**关联 / 取消关联**控制。

### 3. 严格独立隔离、对话分支与「↗ 合并分支」
- **无项目对话（`🔒 独立对话`）** 默认按会话严格隔离 — 零跨对话泄漏。你可以随时将任意独立对话绑定到真实项目或自定义 0 文件夹项目（`manual_project_lock = 1`），或通过无损交接摘要（Handoff）迁移。
- **对话分支**让你在真实项目内私密探索方案而不污染共享记忆；准备就绪后点击 **「↗ 合并分支 (N)」** 检查冲突，并逐卡片选择处理方式（`替换项目卡片`、`两者保留`、`保留项目卡片`、`跳过`），完整保留修订历史与 `supersedes` 关联。

### 4. 带吸顶顶栏的 12 语言一比一统一界面
- 单一共享 UI 引擎（`src/unified_ui.js`）同时驱动 **MCP App（Codex/Claude/Cursor）**、**AntiGravity Sidecar** 与 **本地 WebUI** — 与 AntiGravity Features 保持 1:1 一致。
- 吸顶顶栏始终可见不随滚动消失（`🔍 搜索 · 📝 记忆 · ✂️ /compact · 🖼️ 媒体 · ⚙️ 菜单 (搜索 / 模型 / IDE / 信息) · ✨ · 12 种语言`）。
- Chronicle 与 CLI 的每一项配置均配有悬停/聚焦 **`?` 提示**，清晰说明作用、配额影响与前置条件。

### 5. 灵活的 AI 引擎、实时 CLI 模型发现与 SSE 心跳
- **免费 Google Gemini API（`0%` IDE 配额）：** 多密钥池、按 Pacific Time 统计 RPD/RPM、`:streamGenerateContent?alt=sse` 实时心跳流式传输、`408/503` 自动模型冷却以及零输出 token 的 `gemini-decision-1` 雷达。
- **OpenAI 兼容 / Ollama / Anthropic：** 支持 OpenRouter、NVIDIA NIM、DeepSeek、本地 Ollama / LM Studio 以及 Claude API。
- **订阅制 CLI（`agy`、`codex`、`claude`、`gemini`）：** 实时动态模型发现 + 常驻预热代理池 + **组合协同（Combo Tandem）**（免费 Gemini Decision 雷达筛选 + 仅在关键轮次调用强力 CLI/API）。

---

## 🏗️ 架构与 MCP 工具

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 日志与项目\n（只读）"] --> IDX["增量解析器\n（原生 ID + 敏感信息脱敏）"]
  CDX["Codex Desktop SQLite 与状态\n（只读）"] --> IDX
  CLD["Claude Desktop / Code\n（只读）"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · 图谱 · Chronicle · 媒体")]
  DB --> MCP["9 个显式 MCP 工具 + SEP-1865 UI\n（严格 IDE 宿主隔离）"]
  DB --> WEB["一比一统一界面\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["仅增量 PreInvocation 与 Stop 钩子\n（无变化轮次消耗 0 token）"]
  LLM["可选 AI 引擎\nGemini SSE · CLI 池 · Ollama · OpenAI · Claude"] -. 按需启用 .-> DB
```

| MCP 工具 | 用途 |
| :--- | :--- |
| `memory_app_open` | 打开原生一比一 CrossMem MCP App 界面（`ui://crossmem/dashboard.html`），严格绑定至当前 IDE 与对话 |
| `memory_search` | `<50 ms` 跨 IDE 搜索（`sources`、`excludeSources`、`scope: project\|linked\|all`、`since`、`minScore`） |
| `memory_read_turns` | 读取任意已索引会话（`agy:*`、`codex:*`、`claude:*`）的精确对话轮次 |
| `memory_related` | 跨 IDE IDF 关联图谱（共享文件/符号/引用）+ 并行活跃对话检测 |
| `memory_showcase` | 三平面 Chronicle 展板（`compact \| balanced \| deep`）或按 `focusItemId` 查看单张卡片的无损 L3 全文 |
| `memory_save` | 创建、丰富、更新状态、`supersedesTopicId`、`pin` 或 `undo` 版本化 Chronicle 卡片 |
| `memory_media` | 面向截图、PDF、音频与文档的惰性多模态索引（`search`、`get_l1`、`register`） |
| `memory_pipeline` | 严格声明式 JSON 批处理管道（`search → related → read_turns → filter → project_fields`，**0 `eval`**） |
| `memory_status` | 各 IDE 索引统计、已检测桌面应用、提供方状态（零密钥泄露）及 `reindex` |

<details>
<summary>💻 CLI 参考与手动 MCP 配置</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # 启动 stdio MCP 服务器
node ~/.crossmem/app/bin/crossmem.js ui              # 在 http://127.0.0.1:39229 打开本地 Web UI
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # 预览 MCP 与 SKILL.md 变更
node ~/.crossmem/app/bin/crossmem.js setup           # 自动配置 AntiGravity、Codex 与 Claude（含备份）
node ~/.crossmem/app/bin/crossmem.js index           # 跨所有 IDE 执行增量本地索引
node ~/.crossmem/app/bin/crossmem.js status          # 查看数据库统计、检测到的 IDE 与提供方摘要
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

## 🔒 隐私与安全

- **仅监听本机回环：** WebUI 严格绑定 `127.0.0.1`，内置 Content-Security-Policy 与跨源 CSRF 防护。
- **无遥测、无云端数据库：** 所有数据均保留在 `~/.crossmem/` 中（API 密钥存放在权限为 `0600` 的 `providers.json` 中，绝不回显）。
- **内置敏感信息脱敏器：** 自动遮蔽 `AIza...`、`sk-...`、`ghp_...`、URL 凭据、私钥及超大 `base64` 载荷。
- **零动态代码执行原语：** 不使用 `eval`、`new Function`、`node:vm` 或 `shell: true`。
- **跨平台自动化验证：** 在 **Linux、Windows 与 macOS**（Node 22 与 24）上通过 `55+` 项自动化单元测试、无头 Chromium UI E2E 测试及资源泄漏审计。

---

## 💜 支持与赞助

如果 **CrossMem** 每天都在 AntiGravity、Codex 和 Claude 中为你节省时间，欢迎点亮 ⭐ **GitHub Star** 或赞助开发：

[![通过 Tribute Web 赞助](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![通过 Telegram 赞助](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 银行卡（Web）：** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram（银行卡与 Telegram Stars）：** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 加密货币（Ethereum `ETH` / `ERC-20` `USDT`、`USDC`）：** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 许可证

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
