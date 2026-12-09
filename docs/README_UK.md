# 🧠 CrossMem — Єдина локальна пам’ять для всіх ваших AI-середовищ розробки

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#швидке-встановлення)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#приватність-і-безпека)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Мови README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_FR.md">Français</a> ·
  <strong>Українська</strong> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 Встановлення 1 промптом через агента (без термінала)</a>
</p>

> **Офлайн-пошук пам’яттю між IDE швидше за 50 мс, 3-рівнева AI-пам’ять проєкту (Chronicle), розумний `/compact` і лінивий індекс медіа — спільні для AntiGravity 2.0, OpenAI Codex Desktop та Claude Desktop / Code.**
>
> - **100% локально й read-only для логів IDE** — без хмарної синхронізації, без телеметрії, без патчингу бінарних файлів.
> - **Жодних нативних C++-аддонів** — працює на вбудованому в Node.js (`>= 22.5.0`) модулі `node:sqlite` (режим `WAL`), лише **2 runtime-залежності** (`@modelcontextprotocol/sdk` і `zod`).
> - **Нативний MCP App (`ui://crossmem/dashboard.html`, SEP-1865) — інструмент `memory_app_open`** — відкриває інтерактивну панель із 5 вкладками (**Пошук · Хроніка · Розумний `/compact` · Медіа · Налаштування та API-ключі**) прямо **всередині** Codex Desktop, Claude Desktop, Cursor та AntiGravity (inline, бічна панель `+` і ліва бічна панель) **без браузера**, а для CLI-клієнтів доступний локальний двомовний (EN / RU) Web UI на `http://127.0.0.1:39229` (AntiGravity не обов’язковий!).
>
> **🇬🇧 English version?** 👉 [**Read the README in English**](../README.md).  
> **🚀 Користуєтеся Google AntiGravity 2.0 і хочете кнопки прямо в інтерфейсі IDE + UI на 12 мовах + шкали квот `5h/1w`?** CrossMem уже вбудовано в [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## ⚡ Швидке встановлення

### Варіант 1 — Без термінала (1 повідомлення в будь-якому AI-чаті)
Не хочете відкривати консоль або не працюєте з терміналом щодня? Скопіюйте й надішліть **одне повідомлення** в **AntiGravity**, **Codex**, **Claude Code** або **Cursor**:

```text
Встанови та налаштуй CrossMem за інструкцією https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

Ваш AI-агент автоматично перевірить Node.js `>= 22.5`, встановить CrossMem у `~/.crossmem/app`, створить резервні копії й налаштує знайдені IDE (`mcp_config.json` / `config.toml` / `claude_desktop_config.json`), додасть `SKILL.md` і побудує локальний пошуковий індекс.

### Варіант 2 — Встановлення в 1 рядок у терміналі

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*(Також створює ярлик `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` для запуску локального Web UI подвійним кліком.)*

**macOS та Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**Вимога:** Node.js **`>= 22.5.0`** (містить вбудований `node:sqlite`). Після встановлення один раз перезапустіть IDE, щоб підхопився MCP-сервер `crossmem`.

---

## 🖥️ Нативний MCP App (`SEP-1865`) + резервний Web UI

Починаючи з **`v1.1.0`**, CrossMem постачається з нативним **MCP App (`ui://crossmem/dashboard.html`, специфікація SEP-1865)**, який запускається інструментом **`memory_app_open`**. Він рендерить повноцінну інтерактивну панель із 5 вкладками прямо **всередині** вашого AI-клієнта — **без відкриття браузера**:

- **🔍 Пошук (Search)** · **🧠 Хроніка (Chronicle)** · **✂️ Розумний `/compact`** · **🖼️ Медіа (Media)** · **⚙️ Налаштування та API-ключі (Settings & API Keys)**
- Працює нативно в **Codex Desktop**, **Claude Desktop**, **Cursor** та **AntiGravity** (*inline у чаті, у бічній панелі `+` та в лівій бічній панелі*).
- **Fallback для CLI-клієнтів:** якщо ваш клієнт працює в терміналі або ще не підтримує SEP-1865, запустіть `node ~/.crossmem/app/bin/crossmem.js ui` і відкрийте локальний Web UI на `http://127.0.0.1:39229`.

---

## 🧩 Що всередині (0 API-ключів проти опціональної AI-моделі)

Усе зберігається в **одній базі даних SQLite** (`~/.crossmem/memory.db`, режим WAL) — не потрібно ставити окремі плагіни чи репозиторії:

| Можливість | Працює з **0 API-ключів**? | За замовчуванням | Де використовувати |
| :--- | :---: | :---: | :--- |
| **Швидкий крос-IDE пошук (`< 50 мс`)** — SQLite `FTS5 BM25+` (RU/EN стемінг) по **AntiGravity + Codex + Claude** | ✅ **Так (100% офлайн)** | Увімк. | MCP (`memory_search`) + MCP App / Web UI (`🔍 Search`) + CLI |
| **Крос-IDE граф зв’язків** — поєднує споріднені чати між різними IDE через спільні файли, символи й посилання | ✅ **Так (100% офлайн)** | Увімк. | MCP (`memory_related`) |
| **Читач точних реплік і редактор секретів** — маскує API-ключі, паролі, облікові дані в URL та гігантські `base64`-блоки | ✅ **Так (100% офлайн)** | Увімк. | MCP (`memory_read_turns`) |
| **Лінивий індекс медіа та документів (`L0/L1/L2`)** — дедуплікація скриншотів, PDF і аудіо за SHA-256 | ✅ Метадані офлайн · Vision опціонально | Увімк. | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Media`) |
| **Підготовка розумного `/compact`** — аналізує активний чат перед стисненням, витягує тези, щоб ви обрали, що залишити | 🤖 Опціональна AI-модель *(офлайн-каркас без ключа)* | Готово | MCP App / Web UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **AI-пам’ять проєкту (Chronicle)** — 3-рівневі картки тем, 2-рівневе розкриття без втрат, delta-only `PreInvocation`, область **Проєкт vs Ізольований чат** і фільтр зовнішніх IDE, захист запису від підміни, `undo` | 🤖 Потрібна AI-модель *(безкоштовний Gemini API-ключ або локальна Ollama)* | **Вимк.** (`provider: off`) | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hooks |
| **Нативний MCP App (`ui://crossmem/dashboard.html`, SEP-1865)** — інтерактивна панель на 5 вкладок усередині Codex Desktop, Claude Desktop, Cursor та AntiGravity (*inline, `+` side pane і ліва бічна панель*) без браузера | ✅ **Так (100% локально)** | Готово | MCP (`memory_app_open`) |
| **Локальний Web UI (`127.0.0.1:39229`)** — fallback для CLI-клієнтів: 5 вкладок (`EN / RU`), менеджер ключів, трекер квот, автопідключення IDE | ✅ **Так (100% локально)** | Готово | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **Чого НЕМАЄ у CrossMem?** Специфічні UI-патчі для IDE, як-от переклад AntiGravity на 12 мов, шкала квот `5h/1w` (`agy usage`), закладки та Wrapped, живуть виключно в [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## 🏗️ Як це працює

```mermaid
flowchart LR
  AGY["Логи AntiGravity 2.0\n(read-only)"] --> IDX["Інкрементальний парсер\n(byte_offset + Secret Redactor)"]
  CDX["Codex Desktop SQLite/JSONL\n(read-only)"] --> IDX
  CLD["Claude Desktop / Code\n(read-only)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 явних MCP-інструментів\n(stdio · 0 eval)"]
  MCP --> APP["Нативний MCP App (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["Локальний Web UI (CLI fallback)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["Delta-Only PreInvocation Hook\n(0 токенів без змін у ходах)"]
  LLM["Опціональна LLM\nGemini · OpenAI-compat · Anthropic · Ollama"] -. opt-in .-> DB
```

### Підтримувані AI-провайдери (для Chronicle та розумного `/compact`)
Налаштовуються прямо в нативному **MCP App (`memory_app_open` → `⚙️ Settings & API Keys`)** або в **`http://127.0.0.1:39229` → `⚙️ Settings`** (ключі зберігаються локально з правами `0600`, ніколи не логуються й не передаються назовні):
- `off` *(за замовчуванням)* — 100% офлайн, жодних мережевих запитів.
- `byok-gemini` — пул безкоштовних ключів **Google AI Studio** із контролем квот RPD/RPM за Pacific Time + автоматичний каскад (`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`).
- `openai-compat` — OpenAI, OpenRouter, **NVIDIA NIM (Nemotron)**, DeepSeek, Groq, LM Studio, vLLM або будь-який OpenAI-сумісний сервер.
- `anthropic` — Anthropic Claude API.
- `ollama` — 100% приватні локальні моделі на вашому ПК (`4B–9B+`).

---

## 🛠️ 9 явних MCP-інструментів

| Інструмент | Призначення |
| :--- | :--- |
| `memory_app_open` | Відкриває нативний **MCP App (`ui://crossmem/dashboard.html`, SEP-1865)** — інтерактивну панель на 5 вкладок (*Пошук · Хроніка · Розумний `/compact` · Медіа · Налаштування та API-ключі*) прямо всередині Codex Desktop, Claude Desktop, Cursor і AntiGravity (без браузера) |
| `memory_search` | Крос-IDE пошук за `< 50 мс` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Читання точних реплік діалогу з будь-якої проіндексованої сесії (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Крос-IDE IDF-граф зв’язків (спільні файли/символи/посилання) + паралельні активні чати |
| `memory_showcase` | 3-рівнева вітрина Chronicle (`compact \| balanced \| deep`) або повна L3-картка без втрат (`focusItemId`) |
| `memory_save` | Створення, доповнення, оновлення стану, `supersedesTopicId`, `pin` або `undo` версіонованої картки Chronicle |
| `memory_media` | Лінивий мультимодальний індекс (`search`, `get_l1`, `register`) для зображень, PDF, аудіо й документів |
| `memory_pipeline` | Суворо декларативний JSON-пакет (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Статистика індексу по кожній IDE, виявлені Desktop-застосунки, статус провайдера (без секретів) та `reindex` |

---

## 💻 Довідник CLI

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Запустити stdio MCP-сервер
node ~/.crossmem/app/bin/crossmem.js ui              # Відкрити локальний Web UI на http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Попередній перегляд змін MCP і SKILL.md без запису
node ~/.crossmem/app/bin/crossmem.js setup           # Автоналаштування AntiGravity, Codex і Claude (із бекапом)
node ~/.crossmem/app/bin/crossmem.js index           # Інкрементальна локальна індексація в усіх IDE
node ~/.crossmem/app/bin/crossmem.js status          # Статистика БД, виявлені IDE, зведення по провайдеру
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**Фрагмент ручної конфігурації MCP (для будь-якого MCP-клієнта):**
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

## 🔒 Приватність і безпека

- **Лише localhost:** резервний Web UI прив’язується строго до `127.0.0.1` із Content-Security-Policy та захистом від cross-origin CSRF.
- **Без телеметрії та хмарних баз:** усі дані залишаються в `~/.crossmem/`.
- **Вбудований редактор секретів:** вирізає `AIza...`, `sk-...`, `ghp_...`, облікові дані в URL, приватні ключі та гігантські `base64`-блоки перед збереженням або надсиланням фрагментів.
- **Жодних примітивів виконання коду:** у кодовій базі немає `eval`, `new Function`, `node:vm` або `shell: true`.
- **Перевірена кросплатформність:** автоматизований набір тестів GitHub Actions (`27` тестів, включно з живим stdio MCP) на **Linux, Windows та macOS** (Node 22 і 24).

---

---

## 💜 Підтримати проєкт (Support & Donate)

Якщо **CrossMem** економить вам час у AntiGravity, Codex і Claude — поставте ⭐ **зірку на GitHub** або підтримайте розробку:

- **💳 Банківські картки (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (картки та Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Крипта (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 Ліцензія

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
