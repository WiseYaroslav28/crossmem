# 🧠 CrossMem v1.8 — Єдиний локальний мозок для всіх ваших ШІ-середовищ розробки

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-швидке-встановлення)
[![Languages](https://img.shields.io/badge/мови%20UI-12-8b5cf6.svg)](#-ключові-можливості-v18)
[![Zero Binary Patching](https://img.shields.io/badge/Файли%20IDE-Лише%20читання%20(без%20патчингу)-8b5cf6.svg)](#-приватність-та-безпека)
[![Donate Tribute](https://img.shields.io/badge/💜_Підтримати-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Мови README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <strong>Українська</strong> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 Встановлення в 1 повідомлення (без термінала)</a>
</p>

> **Офлайн-пошук `<50 мс` по всіх IDE, 3-планова ШІ-пам’ять проєкту («Хроніка»), нативні проєкти, гілки чатів зі злиттям конфліктів, Розумне стиснення `/compact` та лінива індексація медіа — спільна пам’ять для AntiGravity 2.0, OpenAI Codex Desktop і Claude Desktop / Code.**
>
> - **100% локально й лише читання логів IDE** — без хмарної синхронізації, без телеметрії та без патчингу бінарників IDE.
> - **Єдиний інтерфейс 1-в-1 у кожній IDE** — точно така сама липка верхня панель, як в [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2), нативно вбудована всередину **Codex Desktop**, **Claude Desktop**, **Cursor** (SEP-1865 MCP App `ui://`), **AntiGravity Sidecar** та локального WebUI (`127.0.0.1:39229`), **12 мовами**.
> - **Жорстка прив’язка до активного чату** — відкриття CrossMem у Codex чи Claude прив’язує його строго до поточного чату та проєкту цієї IDE (нуль витоків сесій AntiGravity).
>
> **🚀 Користуєтесь Google AntiGravity 2.0 і хочете також переклад IDE на 12 мов та індикатори квот `5h/1w`?** CrossMem v1.8 уже вбудований у [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## 🖼️ Скриншоти єдиного інтерфейсу 1-в-1 (v1.8)

*(Усі скриншоти відрендерено наживо на чистих синтетичних демо-проєктах — 0 особистих даних.)*

### Липка верхня панель + Пам’ять проєкту, нативні проєкти та гілки чатів (усередині Codex)
![Єдиний UI CrossMem v1.7](../assets/previews/uk/unified.webp)

### Гнучкий крос-IDE пошук (`Усі / Проєкт / Поточний чат` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (uk)](../assets/previews/uk/search.webp)

### Центр моделей, живе виявлення CLI-моделей, пул ключів Gemini API та докладні підказки `?`
<table><tr><td width="50%"><img src="../assets/previews/uk/search-settings.webp" alt="CrossMem v1.8 Search Settings (uk)" /></td><td width="50%"><img src="../assets/previews/uk/models.webp" alt="Моделі та підказки CrossMem v1.7" /></td></tr></table>

---

## ⚡ Швидке встановлення

### Варіант 1 — Без термінала (1 повідомлення в будь-який ШІ-чат)
Вставте це в чат **Codex**, **Claude Code**, **Cursor** або **AntiGravity**:
```text
Встанови та налаштуй CrossMem за інструкцією https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Варіант 2 — Встановлення в 1 рядок через термінал
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS і Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Вимога:** Node.js **`>= 22.5.0`** (використовує вбудований `node:sqlite`, 0 нативних C++ аддонів, лише 2 runtime-залежності: `@modelcontextprotocol/sdk` і `zod`). Після встановлення один раз перезапустіть IDE.

### ⚡ Запуск в 1 клік усередині IDE
- **Codex Desktop / CLI:** натисніть картку скіла **`$crossmem`**, введіть `/prompts:crossmem` або напишіть *«відкрий CrossMem»*.
- **Claude Code / Desktop:** введіть **`/crossmem`** або оберіть MCP-промпт `crossmem`.
- **Запасний варіант у браузері (для будь-якого клієнта):** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`.

---

## 🧩 Що всередині (0 API-ключів vs опціональний ШІ-движок)

Усе зберігається в одній локальній базі SQLite (`~/.crossmem/memory.db`, режим WAL):

| Можливість | Працює з **0 API-ключів**? | За замовчуванням | Де використовується |
| :--- | :---: | :---: | :--- |
| **Гнучкий крос-IDE пошук (`<50 мс`)** — `Усі / Проєкт / Поточний чат` + мультивибір `AGY · Codex · Claude` + `Ви / ШІ` + Субагенти + **Narrow-First** `SKILL.md` | ✅ **Так (100% офлайн)** | Увімк | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **Семантичні вектори та точний Rerank** — спільний індекс ПК (**ONNX CPU / Ollama GPU / Gemini API**) + per-IDE Rerank (**Gemini Decision / Ollama офлайн / API LLM**) | ✅ **ONNX / Ollama 100% офлайн** | За бажанням | Налаштування (`🔍 Пошук`) · MCP · UI |
| **Крос-IDE граф зв’язків** — пов’язує сесії за спільними редагованими файлами, символами коду та посиланнями | ✅ **Так (100% офлайн)** | Увімк | MCP (`memory_related`) |
| **Точне читання реплік і маскування секретів** — приховує ключі, паролі, облікові дані в URL та великі `base64` | ✅ **Так (100% офлайн)** | Увімк | MCP (`memory_read_turns`) |
| **Лінивий індекс медіа та документів (`L0/L1/L2`)** — дедуплікація скриншотів, PDF та аудіо за SHA-256 | ✅ Метадані офлайн · Vision за бажанням | Увімк | MCP (`memory_media`) · UI (`🖼️`) |
| **Єдиний UI 1-в-1 (12 мов)** — липка верхня панель, сувора прив’язка до чату IDE, докладні підказки `?` | ✅ **Так (100% локально)** | Увімк | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **ШІ-пам’ять проєкту «Хроніка» (BETA)** — нативні проєкти AGY/Codex, автономна ізоляція, **Гілки чату та «↗ Влити гілку»**, дельта-хуки | 🤖 Безкоштовний Gemini API (`0%` квоти IDE), CLI або Ollama | **Вимк** *(вмикається за бажанням)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · Хуки |
| **Розумне стиснення `/compact` (BETA)** — витягує атомарні тези + медіа `L0` із вибором `Повністю / 1 рядком / Прибрати` | 🤖 Безкоштовний Gemini API, CLI, Ollama, OpenAI або Claude | Готово | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 Ключові можливості `v1.8`

### 1. Гнучкий крос-IDE пошук, профілі per-IDE та змінні провайдери ембедингів / Rerank
- **Точна область пошуку та комбінації IDE прямо у вікні пошуку:** миттєва фільтрація **`Усі чати | Проєкт | Поточний чат`**, будь-яка комбінація IDE (**`AGY · Codex · Claude`**), вибір автора (**`Усі | Ви | ШІ`**) або прапорець **`☑ Субагенти`**.
- **Скіл агента Narrow-First (`SKILL.md`):** агенти автоматично шукають від вузького до широкого (`sessionUid` → `scope: "project"` + цільові `sources` → `scope: "all"`), відсіюючи шум із непов’язаних діалогів.
- **Незалежні per-IDE профілі пошуку + спільний векторний індекс на ПК:** перемикайте `BM25+`, `Граф`, `AI-вектори` та `Rerank` окремо для кожної IDE (`profiles.agy | codex | claude`) із кнопкою **`Застосувати до всіх IDE`** в 1 клік, використовуючи єдину фізичну базу ембедингів на всій машині (без дублювання моделей і стрибків RAM завдяки міжпроцесному блокуванню).
- **3 провайдери ембедингів і 3 рушії Rerank:** обирайте **`ONNX · CPU`** (`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`** (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`) або **`Gemini API`** (`gemini-embedding-001`, 768d); переранжування топ-12 результатів через **`Gemini Decision (~0.3 с)`**, **100% офлайн `Ollama`** або швидкий **`API LLM`** (суворо без витрати CLI-квот `5h/1w`).

### 2. Нативні проєкти за ID та крос-IDE автозв’язування
- Читає реальні сутності проєктів за їхніми нативними ID з **AntiGravity** (`agy:<uuid>` через `~/.gemini/config/projects/*.json`) та **Codex** (`codex:<uuid>` через `.codex-global-state.json`).
- Підтримує **проєкти з 0 папок**, **багатопапкові проєкти** та **різні проєкти на одній папці** (ніколи не об’єднує два окремі проєкти в межах однієї IDE).
- Приховує тимчасові робочі папки Codex (`new-chat-*`, голі UUID) і згортає застарілі дублікати шляхів у чисті нативні записи проєктів.
- Автоматично пов’язує відповідні проєкти строго **між різними IDE** (`AGY ↔ Codex ↔ Claude`) за спільними шляхами або Git remote — плюс ручне керування **Пов’язати / Відв’язати** в інтерфейсі.

### 3. Сувора автономна ізоляція, гілки чатів та «↗ Влити гілку»
- **Чати без проєкту (`🔒 Автономний чат`)** за замовчуванням жорстко ізольовані в межах кожного діалогу — нуль перехресних витоків. Будь-який автономний чат можна прив’язати до реального чи власного проєкту з 0 папок (`manual_project_lock = 1`) або перенести без втрат через Handoff-промпт.
- **Гілка чату** дає змогу приватно перевіряти гіпотези всередині будь-якого реального проєкту, не засмічуючи спільну пам’ять; коли будете готові, натисніть **«↗ Влити гілку (N)»**, перегляньте конфлікти та оберіть дію для кожної картки (`Замінити картку проєкту`, `Додати поруч`, `Залишити картку проєкту`, `Пропустити`) зі збереженням історії ревізій та зв’язків `supersedes`.

### 4. Єдиний інтерфейс 1-в-1 із липкою шапкою та 12 мовами
- Один спільний UI-движок (`src/unified_ui.js`) керує **MCP App (Codex/Claude/Cursor)**, **AntiGravity Sidecar** та **Localhost WebUI** — 1-в-1 відповідно до AntiGravity Features.
- Липка верхня панель ніколи не прокручується за межі екрана (`🔍 Пошук · 📝 Пам’ять · ✂️ /compact · 🖼️ Медіа · ⚙️ Меню (Пошук / Моделі / IDE / Інфо) · ✨ · 12 мов`).
- Кожен параметр Хроніки та CLI містить hover/focus-підказку **`?`**, яка пояснює принцип роботи, вплив на квоти та вимоги.

### 5. Гнучкі ШІ-движки, живе виявлення CLI-моделей та SSE heartbeat
- **Безкоштовний Google Gemini API (`0%` квоти IDE):** пул із кількох ключів, облік RPD/RPM за Pacific Time, живий SSE-стримінг `:streamGenerateContent?alt=sse` із heartbeat, автоматичний cooldown моделей при `408/503` та радар `gemini-decision-1` із 0 вихідних токенів.
- **OpenAI-сумісні / Ollama / Anthropic:** OpenRouter, NVIDIA NIM, DeepSeek, локальна Ollama / LM Studio, Claude API.
- **Підписні CLI (`agy`, `codex`, `claude`, `gemini`):** живе динамічне виявлення моделей + гарячий брокерний пул + **Комбо-тандем** (безкоштовний радар Gemini Decision + потужний CLI/API лише на ключових ходах).

---

## 🏗️ Архітектура та 9 MCP-інструментів

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 логи та проєкти\n(лише читання)"] --> IDX["Інкрементальний парсер\n(нативні ID + маскування секретів)"]
  CDX["Codex Desktop SQLite і state\n(лише читання)"] --> IDX
  CLD["Claude Desktop / Code\n(лише читання)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Граф · Хроніка · Медіа")]
  DB --> MCP["9 явних MCP-інструментів + SEP-1865 UI\n(сувора ізоляція хост-IDE)"]
  DB --> WEB["Єдиний UI 1-в-1\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Дельта-хуки PreInvocation і Stop\n(0 токенів без змін)"]
  LLM["Опціональний ШІ\nGemini SSE · CLI-пул · Ollama · OpenAI · Claude"] -. за бажанням .-> DB
```

| MCP-інструмент | Призначення |
| :--- | :--- |
| `memory_app_open` | Відкриває нативний 1-в-1 UI CrossMem MCP App (`ui://crossmem/dashboard.html`), строго прив’язаний до поточної IDE та чату |
| `memory_search` | Крос-IDE пошук `<50 мс` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Читає точні репліки діалогу з будь-якої проіндексованої сесії (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Крос-IDE IDF-граф зв’язків (спільні файли/символи/посилання) + паралельні активні чати |
| `memory_showcase` | 3-планова вітрина Хроніки (`compact \| balanced \| deep`) або повна L3-картка без втрат за `focusItemId` |
| `memory_save` | Створення, доповнення, зміна статусу, `supersedesTopicId`, `pin` або `undo` версіонованої картки Хроніки |
| `memory_media` | Лінивий мультимодальний індекс (`search`, `get_l1`, `register`) для скриншотів, PDF, аудіо й документів |
| `memory_pipeline` | Суворо декларативний JSON-пайплайн (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Статистика індексу по IDE, знайдені Desktop-застосунки, статус провайдерів (без секретів) та `reindex` |

<details>
<summary>💻 Довідник CLI та ручне налаштування MCP</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Запуск stdio MCP-сервера
node ~/.crossmem/app/bin/crossmem.js ui              # Відкрити локальний Web UI на http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Попередній перегляд змін MCP і SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Автоналаштування AntiGravity, Codex і Claude (з бекапом)
node ~/.crossmem/app/bin/crossmem.js index           # Інкрементальна локальна індексація всіх IDE
node ~/.crossmem/app/bin/crossmem.js status          # Статистика БД, виявлені IDE, зведення провайдерів
node ~/.crossmem/app/bin/crossmem.js search "запит" --scope all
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

## 🔒 Приватність та безпека

- **Лише localhost:** WebUI прив’язується строго до `127.0.0.1` із заголовком Content-Security-Policy та захистом від cross-origin CSRF.
- **Без телеметрії та хмарних баз:** усе зберігається в `~/.crossmem/` (API-ключі у файлі `providers.json` із правами `0600`, ніколи не повертаються назовні).
- **Вбудований редактор секретів:** маскує `AIza...`, `sk-...`, `ghp_...`, облікові дані в URL, приватні ключі та великі `base64`-фрагменти.
- **Нуль примітивів виконання коду:** жодного `eval`, `new Function`, `node:vm` чи `shell: true`.
- **Кросплатформна перевірка:** `55+` автоматизованих юніт-тестів + headless Chromium UI E2E + аудит витоків ресурсів на **Linux, Windows та macOS** (Node 22 і 24).

---

## 💜 Підтримати проєкт

Якщо **CrossMem** щодня економить вам час в AntiGravity, Codex і Claude — поставте репозиторію ⭐ **GitHub Star** або підтримайте розробку:

[![Підтримати через Tribute Web](https://img.shields.io/badge/💳_Банківські_картки_(Світ_%26_СНД)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Підтримати через Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Зірки_та_картки-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Банківські картки (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (картки та Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Крипта (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Ліцензія

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
