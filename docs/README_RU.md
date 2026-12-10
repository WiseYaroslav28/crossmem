# 🧠 CrossMem v1.8 — Единый локальный мозг для всех ваших ИИ-сред разработки

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-быстрая-установка)
[![Languages](https://img.shields.io/badge/языки%20UI-12-8b5cf6.svg)](#-ключевые-возможности-v18)
[![Zero Binary Patching](https://img.shields.io/badge/Файлы%20IDE-Только%20чтение%20(без%20патчинга)-8b5cf6.svg)](#-приватность-и-безопасность)
[![Donate Tribute](https://img.shields.io/badge/💜_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Языки README (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <strong>Русский</strong> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 Установка в 1 сообщение (без терминала)</a>
</p>

> **Офлайн-поиск `<50 мс` по всем IDE, 3-плановая ИИ-память проекта («Летописец»), нативные проекты, ветки чатов со слиянием конфликтов, Умное сжатие `/compact` и ленивый индекс медиа — общая память между AntiGravity 2.0, OpenAI Codex Desktop и Claude Desktop / Code.**
>
> - **100% локально и только чтение логов IDE** — никаких облаков, никакой телеметрии, никакого патчинга бинарников IDE.
> - **Единый интерфейс 1-в-1 в каждой IDE** — точно такая же липкая верхняя панель, как в [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2), встроенная прямо внутрь **Codex Desktop**, **Claude Desktop**, **Cursor** (SEP-1865 MCP App `ui://`), **AntiGravity Sidecar** и локального WebUI (`127.0.0.1:39229`), на **12 языках**.
> - **Жёсткая привязка к активному чату** — в Codex и Claude CrossMem привязывается строго к текущему открытому диалогу и проекту этой IDE (ноль утечек сессий AntiGravity).
>
> **🚀 Пользуетесь Google AntiGravity 2.0 и хотите также перевод IDE на 12 языков и шкалы квот `5h/1w`?** CrossMem v1.8 уже встроен внутрь [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## 🖼️ Скриншоты единого интерфейса 1-в-1 (v1.8)

*(Все скриншоты отрендерены в реальном Chromium на чистых демо-проектах — 0 личных данных.)*

### Липкая верхняя панель + Память проекта, нативные проекты и ветки чатов (внутри Codex)
![Единый UI CrossMem v1.7](../assets/previews/ru/unified.webp)

### Гибкий кросс-IDE поиск (`Все / Проект / Текущий чат` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (ru)](../assets/previews/ru/search.webp)

### Центр моделей, живые CLI-подписки, ключи Gemini API и подробные подсказки `?`
<table><tr><td width="50%"><img src="../assets/previews/ru/search-settings.webp" alt="CrossMem v1.8 Search Settings (ru)" /></td><td width="50%"><img src="../assets/previews/ru/models.webp" alt="Модели и подсказки CrossMem v1.7" /></td></tr></table>

---

## ⚡ Быстрая установка

### Вариант 1 — Без терминала (1 сообщение в любой ИИ-чат)
Вставьте в чат **Codex**, **Claude Code**, **Cursor** или **AntiGravity**:
```text
Установи и настрой CrossMem по инструкции https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Вариант 2 — Установка в 1 строку в терминале
**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS и Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Требование:** Node.js **`>= 22.5.0`** (встроенный `node:sqlite`, 0 нативных C++ аддонов, всего 2 зависимости: `@modelcontextprotocol/sdk` и `zod`). После установки один раз перезапустите IDE.

### ⚡ Запуск в 1 клик внутри IDE
- **Codex Desktop (нативная Zero-Patch шапка + шкала квот `5h/1w` в панели ввода):** на Windows установщик `install.ps1` автоматически создаёт **отдельный** ярлык **`Codex (CrossMem)`** (Рабочий стол и «Пуск» — ваш штатный ярлык и файлы Codex в `WindowsApps` **никогда** не изменяются!). Запуск через `Codex (CrossMem)` открывает ваш же официальный Codex (все те же чаты и аккаунт) с шапкой 1-в-1 (`[🔍][📝][🔖][██%][i]`) и полосками лимитов `5h/1w` рядом с моделью (ширина чата сохраняется на 100%). Обычный ярлык Codex остаётся чистым, а память, поиск и панель по **`$crossmem`** работают и там через MCP. *(Вручную: `crossmem shortcut codex`, `crossmem launch codex`, а для пользователей Codex++ — `crossmem setup --codexpp`.)*
- **Codex CLI / боковая панель:** нажмите карточку скилла **`$crossmem`**, введите `/prompts:crossmem` или напишите *«открой CrossMem»*.
- **Claude Code / Desktop:** введите **`/crossmem`** или выберите MCP-промпт `crossmem`.
- **Единый демон CrossMem Core и WebUI:** `node ~/.crossmem/app/bin/crossmem.js daemon start` (или `ui`) → `http://127.0.0.1:39229` (один общий движок для AntiGravity Features, Codex Desktop, Codex++, Claude, общих закладок и централизованного автообновления).

---

## 🧩 Что внутри (0 ключей vs опциональный ИИ)

Всё хранится в одной локальной базе SQLite (`~/.crossmem/memory.db`, режим WAL):

| Функция | Работает с **0 ключей**? | По умолчанию | Где используется |
| :--- | :---: | :---: | :--- |
| **Гибкий кросс-IDE поиск (`<50 мс`)** — `Все / Проект / Текущий чат` + мульти-выбор `AGY · Codex · Claude` + `Вы / ИИ` + Субагенты + скилл **Narrow-First** | ✅ **Да (100% офлайн)** | Вкл | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **Семантические векторы и Точный Rerank** — общий индекс ПК (**ONNX CPU / Ollama GPU / Gemini API**) + per-IDE Rerank (**Decision / Ollama офлайн / API LLM**) | ✅ **ONNX / Ollama 100% офлайн** | По желанию | Настройки (`🔍 Поиск`) · MCP · UI |
| **Кросс-IDE граф связей** — связывает чаты между IDE по общим файлам, символам и ссылкам | ✅ **Да (100% офлайн)** | Вкл | MCP (`memory_related`) |
| **Точное чтение реплик и маскировка секретов** — скрывает ключи, пароли и base64 | ✅ **Да (100% офлайн)** | Вкл | MCP (`memory_read_turns`) |
| **Ленивый индекс медиа и документов (`L0/L1/L2`)** — дедупликация по SHA-256 | ✅ Метаданные офлайн · Vision по желанию | Вкл | MCP (`memory_media`) · UI (`🖼️`) |
| **Единый UI 1-в-1 (12 языков)** — липкий топбар, строгая привязка к чату, подсказки `?` | ✅ **Да (100% локально)** | Вкл | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **Память проекта «Летописец» (BETA)** — нативные проекты, автономные чаты, **ветки и «↗ Влить ветку»**, дельта-хуки | 🤖 Бесплатный Gemini API (`0%` квоты IDE), CLI или Ollama | **Выкл** *(включается по желанию)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · Хуки |
| **Умное сжатие `/compact` (BETA)** — вытаскивает тезисы + медиа `L0`, выбор `Оставить / 1 строка / Убрать` | 🤖 Бесплатный Gemini API, CLI, Ollama, OpenAI или Claude | Готово | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 Ключевые возможности `v1.8`

### 1. Гибкий кросс-IDE поиск, per-IDE профили и провайдеры эмбеддингов / Rerank
- **Выбор области и комбинации IDE прямо в окне поиска:** мгновенная фильтрация **`Все чаты | Проект | Текущий чат`**, произвольный мульти-выбор IDE (**`AGY · Codex · Claude`**), роли (**`Все | Вы | ИИ`**) и галочка **`☑ Субагенты`**.
- **Стратегия Narrow-First в `SKILL.md`:** агенты сначала ищут в текущем чате (`sessionUid`), затем в текущем проекте (`scope: "project"` + нужные `sources`), и только потом глобально (`scope: "all"`), исключая лишний шум из соседних диалогов.
- **Независимые per-IDE профили поиска + общий индекс на ПК:** переключайте `BM25+`, `Граф`, `AI-векторы` и `Rerank` отдельно для каждой IDE (`profiles.agy | codex | claude`) с кнопкой **«Применить ко всем IDE»**, используя при этом единую физическую базу векторов без дублей моделей и скачков RAM (межпроцессная блокировка).
- **3 провайдера эмбеддингов и 3 движка Rerank:** **`ONNX · CPU`** (`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`** (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`) или **`Gemini API`** (`gemini-embedding-001`, 768d); переранжирование топ-12 через **`Gemini Decision (~0.3 с)`**, **100% офлайн `Ollama`** или быстрый **`API LLM`** (никогда не тратит CLI-квоты `5h/1w`).

### 2. Нативные проекты по ID и кросс-IDE автосвязи
- Читает реальные проекты по их внутренним ID из **AntiGravity** (`agy:<uuid>` из `~/.gemini/config/projects/*.json`) и **Codex** (`codex:<uuid>` из `.codex-global-state.json`).
- Поддерживает проекты с **0 папок**, **несколькими папками** и **разные проекты на одной папке** (никогда не сливает два проекта внутри одной IDE).
- Скрывает временные папки Codex (`new-chat-*`, UUID) и сворачивает старые legacy-дубли в чистые нативные проекты.
- Автоматически связывает проекты строго **между разными IDE** (`AGY ↔ Codex ↔ Claude`) по пересечению папок или Git remote — плюс ручная связка/отвязка в интерфейсе.

### 3. Изоляция автономных чатов, ветки чатов и «↗ Влить ветку»
- **Автономные чаты (`🔒 Автономный чат`)** без проекта жёстко изолированы каждый в себе — ноль утечек. Можно привязать чат к реальному или новому 0-папочному проекту (`manual_project_lock = 1`) или перенести через Handoff-промпт.
- **Ветка чата** позволяет проверять гипотезы приватно внутри проекта, не засоряя общую память; когда готовы — нажмите **«↗ Влить ветку (N)»**, проверьте конфликты и выберите действие по каждой карточке (`Заменить проектную`, `Добавить рядом`, `Оставить проектную`, `Пропустить`) с историей ревизий и связями `supersedes`.

### 4. Единый интерфейс 1-в-1 с липкой шапкой и 12 языками
- Один общий движок (`src/unified_ui.js`) работает в **MCP App (Codex/Claude/Cursor)**, **AntiGravity Sidecar** и **WebUI** — визуально и логически 1-в-1 с AntiGravity Features.
- Липкая шапка всегда под рукой (`🔍 Поиск · 📝 Память · ✂️ /compact · 🖼️ Медиа · ⚙️ Меню (Поиск / Модели / IDE / Инфо) · ✨ · 12 языков`).
- На каждой настройке Летописца и CLI есть объёмная hover/focus-подсказка **`?`**, объясняющая простыми словами смысл опции и влияние на квоты.

### 5. Гибкие ИИ-движки, живые модели CLI и SSE heartbeat
- **Бесплатный Google Gemini API (`0%` квоты IDE):** пул ключей, учёт RPD/RPM по Pacific Time, SSE-стриминг с живым heartbeat, авто-cooldown при `408/503` и радар `gemini-decision-1` (0 выходных токенов).
- **OpenAI-совм. / Ollama / Anthropic:** OpenRouter, NVIDIA NIM, DeepSeek, локальная Ollama / LM Studio, Claude API.
- **Подписочные CLI (`agy`, `codex`, `claude`, `gemini`):** живое обнаружение актуальных моделей + горячий пул + **Комбо-тандем** (бесплатный радар + сильный CLI/API только на значимых ходах).

---

## 🏗️ Архитектура и 9 MCP-инструментов

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 логи и проекты\n(только чтение)"] --> IDX["Инкрементальный парсер\n(нативные ID + маскировка секретов)"]
  CDX["Codex Desktop SQLite и state\n(только чтение)"] --> IDX
  CLD["Claude Desktop / Code\n(только чтение)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Граф · Летописец · Медиа")]
  DB --> MCP["9 явных MCP-инструментов + SEP-1865 UI\n(строгая изоляция хост-IDE)"]
  DB --> WEB["Единый UI 1-в-1\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Дельта-хуки PreInvocation и Stop\n(0 токенов без изменений)"]
  LLM["Опциональный ИИ\nGemini SSE · CLI-пул · Ollama · OpenAI · Claude"] -. по желанию .-> DB
```

| MCP-инструмент | Назначение |
| :--- | :--- |
| `memory_app_open` | Открывает нативный 1-в-1 MCP App UI (`ui://crossmem/dashboard.html`), жёстко привязанный к текущему чату и IDE |
| `memory_search` | Кросс-IDE поиск `<50 мс` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Читает точные реплики любого диалога (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Кросс-IDE граф связей (общие файлы/символы/ссылки) + параллельные активные чаты |
| `memory_showcase` | 3-плановая витрина Летописца (`compact \| balanced \| deep`) или полная L3 карточка по `focusItemId` |
| `memory_save` | Создание, обновление, смена статуса, `supersedesTopicId`, `pin` или `undo` версионированной карточки |
| `memory_media` | Ленивый мультимодальный индекс (`search`, `get_l1`, `register`) для скринов, PDF, аудио и документов |
| `memory_pipeline` | Строго декларативный JSON-пайплайн (`search → related → read_turns → filter`, **0 `eval`**) |
| `memory_status` | Статистика БД по IDE, обнаруженные приложения, статус провайдеров (без секретов) и `reindex` |

<details>
<summary>💻 Справочник CLI и ручная настройка MCP</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Запуск stdio MCP-сервера
node ~/.crossmem/app/bin/crossmem.js ui              # Локальный Web UI на http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Предпросмотр изменений MCP и SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Автонастройка AntiGravity, Codex и Claude (с бэкапом)
node ~/.crossmem/app/bin/crossmem.js index           # Инкрементальная индексация всех IDE
node ~/.crossmem/app/bin/crossmem.js status          # Статистика БД, IDE и провайдеров
node ~/.crossmem/app/bin/crossmem.js search "запрос" --scope all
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

## 🔒 Приватность и безопасность

- **Только `127.0.0.1`:** локальный WebUI защищён Content-Security-Policy и проверкой cross-origin CSRF.
- **Без телеметрии и облака:** всё хранится в `~/.crossmem/` (ключи в `0600` `providers.json`, никогда не отдаются наружу).
- **Встроенный редактор секретов:** маскирует `AIza...`, `sk-...`, `ghp_...`, пароли в URL, приватные ключи и большие `base64`.
- **Ноль опасных примитивов:** никакого `eval`, `new Function`, `node:vm` или `shell: true`.
- **Кроссплатформенная проверка:** `55+` автотестов + реальный headless Chromium UI E2E + аудит утечек памяти на **Linux, Windows и macOS** (Node 22 и 24).

---

## 💜 Поддержать проект

Если **CrossMem** каждый день экономит вам время в AntiGravity, Codex и Claude — поставьте ⭐ **звезду на GitHub** или поддержите разработку:

[![Поддержать через Tribute Web](https://img.shields.io/badge/💳_Банковские_карты_(РФ_и_мир)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Поддержать через Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Звёзды_и_карты-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Банковские карты (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (карты и Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Крипта (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Лицензия

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
