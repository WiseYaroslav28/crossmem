# 🧠 CrossMem — Ein lokales Gehirn für alle deine KI-Coding-Apps

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#schnellinstallation)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#datenschutz--sicherheit)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 README-Sprachen (12):</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <strong>Deutsch</strong> ·
  <a href="README_FR.md">Français</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 1-Prompt-Agenten-Installer (ohne Terminal)</a>
</p>

> **Offline-Suche über alle IDEs hinweg in `< 50 ms`, 3-Ebenen-KI-Projektgedächtnis (Chronicle), Smart `/compact` und ein Lazy-Medienindex — gemeinsam genutzt von AntiGravity 2.0, OpenAI Codex Desktop und Claude Desktop / Code.**
>
> - **100 % lokal & ausschließlich lesend (read-only) auf deinen IDE-Logs** — kein Cloud-Sync, keine Telemetrie, kein Patchen von Binärdateien.
> - **Keine nativen C++-Addons** — basiert auf dem integrierten `node:sqlite` von Node.js (`>= 22.5.0`, `WAL`-Modus) mit nur **2 Laufzeitabhängigkeiten** (`@modelcontextprotocol/sdk` und `zod`).
> - **Native MCP App (`ui://crossmem/dashboard.html`, SEP-1865) über `memory_app_open`** — rendert ein interaktives 5-Tab-Panel (**Suche · Chronicle · Smart `/compact` · Medien · Einstellungen & API-Schlüssel**) direkt **in** **Codex Desktop**, **Claude Desktop**, **Cursor** und **AntiGravity** (inline im Chat, `+`-Seitenleiste & linke Sidebar) — **ganz ohne Browser**!
> - **Integrierte lokale Web-UI (`EN / RU`) als Fallback** unter `http://127.0.0.1:39229` für CLI-Clients und eigenständige Nutzung — in **jeder** IDE (kein AntiGravity erforderlich!).
>
> **🇬🇧 Originalversion auf Englisch?** 👉 [**English README lesen**](../README.md) · **🇷🇺 Русская версия:** [**README_RU.md**](README_RU.md).  
> **🚀 Du nutzt Google AntiGravity 2.0 und möchtest Schaltflächen direkt in der IDE + 12-Sprachen-UI + `5h/1w`-Kontingentbalken?** CrossMem ist bereits fest in [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2) enthalten.

---

## ⚡ Schnellinstallation

### Option 1 — Ganz ohne Terminal (1 Nachricht in einem beliebigen KI-Chat)
Du bist kein Entwickler oder möchtest keine Shell öffnen? Kopiere einfach **eine Nachricht** in **AntiGravity**, **Codex**, **Claude Code** oder **Cursor**:

```text
Installiere und konfiguriere CrossMem gemäß der Anleitung unter https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

Dein KI-Agent prüft Node.js `>= 22.5`, installiert CrossMem in `~/.crossmem/app`, erstellt Backups und konfiguriert alle erkannten IDEs (`mcp_config.json` / `config.toml` / `claude_desktop_config.json`), installiert `SKILL.md` und erstellt den lokalen Suchindex automatisch.

### Option 2 — 1-Zeilen-Installation im Terminal

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*(Erstellt zusätzlich den Doppelklick-Starter `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` für die lokale Web-UI.)*

**macOS & Linux (Terminal):**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**Voraussetzung:** Node.js **`>= 22.5.0`** (enthält das integrierte `node:sqlite`). Starte danach deine IDE einmal neu, damit der MCP-Server `crossmem` geladen wird.

---

## 🧩 Was drin steckt (0 API-Schlüssel vs. optionales KI-Modell)

Alles liegt in **einer einzigen SQLite-Datenbank** (`~/.crossmem/memory.db`, `WAL`-Modus) — keine separaten Plugins oder Repos nötig:

| Funktion | Läuft mit **0 API-Schlüsseln**? | Standard | Wo du sie nutzt |
| :--- | :---: | :---: | :--- |
| **Native MCP App (`ui://crossmem/dashboard.html`, SEP-1865)** — interaktives 5-Tab-Panel (**Suche · Chronicle · Smart `/compact` · Medien · Einstellungen & API-Schlüssel**) direkt **in** Codex Desktop, Claude Desktop, Cursor & AntiGravity (inline, `+`-Seitenbereich & linke Sidebar) — **ohne Browser** | ✅ **Ja (100 % lokal)** | Bereit | MCP (`memory_app_open`) |
| **Schnelle Cross-IDE-Suche (`< 50 ms`)** — SQLite `FTS5 BM25+` (RU/EN-Stemming) über **AntiGravity + Codex + Claude** | ✅ **Ja (100 % offline)** | Ein | MCP (`memory_search`) + MCP App / Web-UI (`🔍 Suche`) + CLI |
| **Cross-IDE-Beziehungsgraph** — verknüpft verwandte Chats über IDEs hinweg anhand gemeinsamer Dateien, Symbole & Zitate | ✅ **Ja (100 % offline)** | Ein | MCP (`memory_related`) |
| **Exakter Turn-Reader & Secret Redactor** — maskiert API-Schlüssel, Passwörter, URL-Zugangsdaten & riesige `base64`-Blobs | ✅ **Ja (100 % offline)** | Ein | MCP (`memory_read_turns`) |
| **Lazy-Medien- & Dokumentenindex (`L0/L1/L2`)** — per SHA-256 deduplizierte Screenshots, PDFs & Audiodateien | ✅ Metadaten offline · Vision optional | Ein | MCP (`memory_media`) + MCP App / Web-UI (`🖼️ Medien`) |
| **Smart `/compact`-Vorbereitung** — analysiert den aktiven Chat vor der Komprimierung und extrahiert Thesen, damit du entscheidest, was erhalten bleibt | 🤖 Optionales KI-Modell *(Offline-Grundgerüst ohne Schlüssel)* | Bereit | MCP App / Web-UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **KI-Projektgedächtnis (Chronicle)** — 3-Ebenen-Themenkarten, verlustfreie 2-Stufen-Offenlegung, Delta-only `PreInvocation`, Bereich **Projekt vs. isolierter Chat** & Filter für externe IDEs, schreibseitiger Anti-Hijack-Schutz, `undo` | 🤖 Benötigt KI-Modell *(kostenloser Gemini-API-Key oder lokales Ollama)* | **Aus** (`provider: off`) | MCP (`memory_showcase` / `memory_save`) + MCP App / Web-UI (`🧠 Chronicle`) + Hooks |
| **Lokales Web-UI-Dashboard (`127.0.0.1:39229`)** — Fallback für CLI-Clients mit 5 Tabs (`EN / RU`), Schlüsselverwaltung, Kontingent-Tracker & IDE-Auto-Connect | ✅ **Ja (100 % lokal)** | Bereit | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **Was ist NICHT in CrossMem enthalten?** IDE-spezifische UI-Patches wie die 12-Sprachen-Übersetzung für AntiGravity, die `5h/1w` `agy usage`-Kontingentanzeige, Lesezeichen und Wrapped befinden sich ausschließlich in [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2).

### 🖥️ Native MCP App (SEP-1865) — direkt in deiner IDE, ohne Browser

Mit **v1.1.0** liefert CrossMem das Tool `memory_app_open` inklusive der nativen MCP-App-Ressource `ui://crossmem/dashboard.html` (**SEP-1865**):

- **Überall direkt eingebettet:** Öffnet sich inline im Chat, im **`+`-Seitenbereich** und in der **linken Sidebar** von **Codex Desktop**, **Claude Desktop**, **Cursor** und **AntiGravity** — ganz ohne externen Browser-Tab.
- **Alle 5 Tabs an einem Ort:** **Suche · Chronicle · Smart `/compact` · Medien · Einstellungen & API-Schlüssel**.
- **Fallback für CLI-Clients:** In reinen Terminal-Clients (z. B. Claude Code im Terminal) startest du einfach die identische lokale Web-UI unter `http://127.0.0.1:39229` via `node ~/.crossmem/app/bin/crossmem.js ui`.

---

## 🏗️ So funktioniert es

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 Logs\n(read-only)"] --> IDX["Inkrementeller Parser\n(byte_offset + Secret Redactor)"]
  CDX["Codex Desktop SQLite/JSONL\n(read-only)"] --> IDX
  CLD["Claude Desktop / Code\n(read-only)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 explizite MCP-Tools\n(stdio · 0 eval)"]
  MCP --> APP["Native MCP App (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["Lokale Web-UI (CLI-Fallback)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["Delta-only PreInvocation-Hook\n(0 Tokens bei unveränderten Turns)"]
  LLM["Optionales LLM\nGemini · OpenAI-compat · Anthropic · Ollama"] -. opt-in .-> DB
```

### Unterstützte KI-Anbieter (für Chronicle & Smart `/compact`)
Direkt konfigurierbar in der **nativen MCP App (`memory_app_open`)** oder unter **`http://127.0.0.1:39229` → `⚙️ Einstellungen & API-Schlüssel`** (Schlüssel werden lokal mit `0600`-Rechten gespeichert und niemals protokolliert oder weitergegeben):
- `off` *(Standard)* — 100 % offline, keine Netzwerkaufrufe.
- `byok-gemini` — **Google AI Studio** Free-Tier-Schlüsselpool mit RPD/RPM-Kontingentschutz nach Pacific Time + automatischer Kaskade (`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`).
- `openai-compat` — OpenAI, OpenRouter, **NVIDIA NIM (Nemotron)**, DeepSeek, Groq, LM Studio, vLLM oder jeder beliebige OpenAI-kompatible Server.
- `anthropic` — Anthropic Claude API.
- `ollama` — 100 % private lokale Modelle auf deinem PC (`4B–9B+`).

---

## 🛠️ 9 explizite MCP-Tools

| Tool | Zweck |
| :--- | :--- |
| `memory_app_open` | Öffnet die native **MCP App (`ui://crossmem/dashboard.html`, SEP-1865)** mit dem interaktiven 5-Tab-Panel (**Suche · Chronicle · Smart `/compact` · Medien · Einstellungen & API-Schlüssel**) direkt in Codex Desktop, Claude Desktop, Cursor & AntiGravity (inline, `+`-Seitenbereich & linke Sidebar) — ohne Browser |
| `memory_search` | Cross-IDE-Suche in `< 50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Liest exakte Dialog-Turns aus jeder indizierten Sitzung (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Cross-IDE-IDF-Beziehungsgraph (gemeinsame Dateien/Symbole/Zitate) + parallele aktive Chats |
| `memory_showcase` | 3-Ebenen-Chronicle-Übersicht (`compact \| balanced \| deep`) oder verlustfreie L3-Einzelkarte (`focusItemId`) |
| `memory_save` | Erstellt, ergänzt, aktualisiert Status, `supersedesTopicId`, `pin` oder `undo` einer versionierten Chronicle-Karte |
| `memory_media` | Multimodaler Lazy-Index (`search`, `get_l1`, `register`) für Bilder, PDFs, Audio und Dokumente |
| `memory_pipeline` | Strikt deklarativer JSON-Batch (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Index-Statistiken pro IDE, erkannte Desktop-Apps, Anbieterstatus (ohne Geheimnisse) und `reindex` |

---

## 💻 CLI-Referenz

```bash
node ~/.crossmem/app/bin/crossmem.js                 # stdio-MCP-Server starten
node ~/.crossmem/app/bin/crossmem.js ui              # Lokale Web-UI auf http://127.0.0.1:39229 öffnen
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # MCP- & SKILL.md-Änderungen ohne Schreiben anzeigen
node ~/.crossmem/app/bin/crossmem.js setup           # AntiGravity, Codex & Claude automatisch konfigurieren (mit Backup)
node ~/.crossmem/app/bin/crossmem.js index           # Inkrementellen lokalen Index über alle IDEs erstellen
node ~/.crossmem/app/bin/crossmem.js status          # DB-Statistiken, erkannte IDEs, Anbieter-Übersicht
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**Manuelles MCP-Konfigurationssnippet (für jeden MCP-Client):**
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

## 🔒 Datenschutz & Sicherheit

- **Nur Localhost:** Die Web-UI bindet strikt an `127.0.0.1` mit Content-Security-Policy und Cross-Origin-CSRF-Schutz; die native MCP App (`ui://crossmem/dashboard.html`) läuft lokal in der Host-IDE.
- **Keine Telemetrie, keine Cloud-Datenbank:** Alles bleibt in `~/.crossmem/`.
- **Integrierter Secret Redactor:** Entfernt `AIza...`, `sk-...`, `ghp_...`, URL-Zugangsdaten, private Schlüssel und riesige `base64`-Payloads vor dem Speichern oder Weitergeben von Snippets.
- **Keine Code-Ausführungsprimitive:** Nirgendwo im Code gibt es `eval`, `new Function`, `node:vm` oder `shell: true`.
- **Plattformübergreifend verifiziert:** Automatisierte GitHub-Actions-Testsuite (`27` Tests inkl. Live-stdio-MCP) auf **Linux, Windows und macOS** (Node 22 & 24).

---

---

## 💜 Projekt unterstützen (Support & Donate)

Wenn **CrossMem** dir täglich Zeit spart, gib dem Repo gerne einen ⭐ **GitHub Star** oder unterstütze die Entwicklung:

- **💳 Bankkarten (Web):** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (Karten & Telegram Stars):** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Krypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`):** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 Lizenz

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
