# 🧠 CrossMem — Un seul cerveau local pour toutes vos applications de code IA

[![Version](https://img.shields.io/badge/version-v1.6.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml/badge.svg)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#installation-rapide)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#confidentialité-et-sécurité)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Langues du README (12) :</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_ES.md">Español</a> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <strong>Français</strong> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_TR.md">Türkçe</a><br/>
  <a href="../INSTALL.md">🤖 Installateur par agent en 1 prompt (sans terminal)</a>
</p>

> **Recherche mémoire hors ligne multi-IDE en `< 50 ms`, Mémoire de projet IA sur 3 plans (Chronicle), Smart `/compact` et index média paresseux (lazy) — partagés entre AntiGravity 2.0, OpenAI Codex Desktop et Claude Desktop / Code.**
>
> - **100 % local et en lecture seule sur les journaux de vos IDE** — aucune synchronisation cloud, aucune télémétrie, aucun patch de binaires.
> - **Zéro module natif C++** — repose sur le module intégré `node:sqlite` de Node.js (`>= 22.5.0`, mode `WAL`), avec seulement **2 dépendances d'exécution** (`@modelcontextprotocol/sdk` et `zod`).
> - **MCP App native (`ui://crossmem/dashboard.html`, SEP-1865) via `memory_app_open`** — affiche un panneau interactif à 5 onglets (**Recherche · Chronicle · Smart `/compact` · Médias · Paramètres & clés API**) directement **dans** **Codex Desktop**, **Claude Desktop**, **Cursor** et **AntiGravity** (inline dans le chat, volet latéral `+` et barre latérale gauche), **sans aucun navigateur requis**.
> - **Interface Web locale intégrée (`EN / RU`) en solution de repli** sur `http://127.0.0.1:39229` pour les clients CLI et un accès autonome dans **n'importe quel** IDE (sans avoir besoin d'AntiGravity !).
>
> **🇬🇧 Vous préférez la version anglaise ?** 👉 [**Lire le README en anglais**](../README.md) · **🇷🇺 Русская версия :** [**README_RU.md**](README_RU.md).  
> **🚀 Vous utilisez Google AntiGravity 2.0 et souhaitez des boutons intégrés à l'IDE + interface en 12 langues + barres de quota `5h/1w` ?** CrossMem est déjà inclus dans [**AntiGravity Features (Toolkit) v5**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## ⚡ Installation rapide

### Option 1 — Sans terminal (1 message dans n'importe quel chat IA)
Vous n'êtes pas développeur ou vous ne voulez pas ouvrir de shell ? Copiez-collez **un seul message** dans **AntiGravity**, **Codex**, **Claude Code** ou **Cursor** :

```text
Installe et configure CrossMem en suivant les instructions sur https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

Votre agent IA vérifie Node.js `>= 22.5`, installe CrossMem dans `~/.crossmem/app`, sauvegarde et configure vos IDE détectés (`mcp_config.json` / `config.toml` / `claude_desktop_config.json`), installe `SKILL.md` et construit automatiquement l'index de recherche local.

### Option 2 — Installation en 1 ligne dans le terminal

**Windows (PowerShell) :**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
*(Crée également un lanceur par double-clic `%USERPROFILE%\.crossmem\Start-CrossMem-UI.cmd` pour l'interface Web locale.)*

**macOS & Linux (Terminal) :**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```

**Prérequis :** Node.js **`>= 22.5.0`** (fournit `node:sqlite` en natif). Redémarrez ensuite votre IDE une fois afin qu'il charge le serveur MCP `crossmem`.

---

## 🧩 Contenu (0 clé API vs modèle d'IA optionnel)

Tout réside dans **une seule base de données SQLite** (`~/.crossmem/memory.db`, mode `WAL`) — inutile d'installer des plugins ou dépôts séparés :

| Fonctionnalité | Fonctionne avec **0 clé API** ? | Par défaut | Où l'utiliser |
| :--- | :---: | :---: | :--- |
| **MCP App native (`ui://crossmem/dashboard.html`, SEP-1865)** — panneau interactif à 5 onglets (**Recherche · Chronicle · Smart `/compact` · Médias · Paramètres & clés API**) directement **dans** Codex Desktop, Claude Desktop, Cursor & AntiGravity (inline, volet latéral `+` et barre latérale gauche) — **sans navigateur** | ✅ **Oui (100 % local)** | Prête | MCP (`memory_app_open`) |
| **Recherche rapide multi-IDE (`< 50 ms`)** — SQLite `FTS5 BM25+` (racinisation RU/EN) sur **AntiGravity + Codex + Claude** | ✅ **Oui (100 % hors ligne)** | Activée | MCP (`memory_search`) + MCP App / Web UI (`🔍 Recherche`) + CLI |
| **Graphe de relations multi-IDE** — relie les discussions connexes entre IDE via fichiers, symboles et citations partagés | ✅ **Oui (100 % hors ligne)** | Activée | MCP (`memory_related`) |
| **Lecteur exact de tours & masquage de secrets** — masque clés API, mots de passe, identifiants d'URL et gros blocs `base64` | ✅ **Oui (100 % hors ligne)** | Activée | MCP (`memory_read_turns`) |
| **Index média & documents paresseux (`L0/L1/L2`)** — captures d'écran, PDF et fichiers audio dédupliqués par SHA-256 | ✅ Métadonnées hors ligne · Vision en option | Activée | MCP (`memory_media`) + MCP App / Web UI (`🖼️ Médias`) |
| **Préparation Smart `/compact`** — analyse la conversation active avant compactage et extrait les points clés à conserver selon votre choix | 🤖 Modèle IA optionnel *(squelette hors ligne sans clé)* | Prête | MCP App / Web UI (`✂️ Smart /compact`) + CLI (`compact-prep`) |
| **Mémoire de projet IA (Chronicle)** — fiches thématiques sur 3 plans, divulgation sans perte à 2 niveaux, `PreInvocation` delta-only, portée **Projet vs Chat isolé** & filtre d'IDE externes, protections anti-hijack en écriture, `undo` | 🤖 Nécessite un modèle IA *(clé Gemini API gratuite ou Ollama local)* | **Désactivée** (`provider: off`) | MCP (`memory_showcase` / `memory_save`) + MCP App / Web UI (`🧠 Chronicle`) + Hooks |
| **Tableau de bord Web UI local (`127.0.0.1:39229`)** — solution de repli pour clients CLI, 5 onglets (`EN / RU`), gestionnaire de clés, suivi de quotas, connexion auto aux IDE | ✅ **Oui (100 % local)** | Prête | `node ~/.crossmem/app/bin/crossmem.js ui` |

> **Qu'est-ce qui n'est PAS dans CrossMem ?** Les ajustements d'interface propres à l'IDE — comme la traduction d'AntiGravity en 12 langues, la barre de quota `5h/1w` (`agy usage`), les favoris et Wrapped — se trouvent exclusivement dans [**antigravity-features-v2**](https://github.com/WiseYaroslav28/antigravity-features-v2).

### 🖥️ MCP App native (SEP-1865) — intégrée à votre IDE, zéro navigateur

Avec **v1.1.0**, CrossMem propose l'outil `memory_app_open` appuyé sur la ressource native `ui://crossmem/dashboard.html` (**SEP-1865**) :

- **Toujours à portée de main :** S'affiche en ligne dans le chat, dans le **volet latéral `+`** et dans la **barre latérale gauche** de **Codex Desktop**, **Claude Desktop**, **Cursor** et **AntiGravity**, sans ouvrir de navigateur.
- **5 onglets interactifs :** **Recherche · Chronicle · Smart `/compact` · Médias · Paramètres & clés API**.
- **Solution de repli pour clients CLI :** Depuis un client en ligne de commande, lancez la Web UI locale sur `http://127.0.0.1:39229` via `node ~/.crossmem/app/bin/crossmem.js ui`.

---

## 🏗️ Fonctionnement

```mermaid
flowchart LR
  AGY["Journaux AntiGravity 2.0\n(lecture seule)"] --> IDX["Parseur incrémental\n(byte_offset + masquage de secrets)"]
  CDX["Codex Desktop SQLite/JSONL\n(lecture seule)"] --> IDX
  CLD["Claude Desktop / Code\n(lecture seule)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graph · Chronicle · Media")]
  DB --> MCP["9 outils MCP explicites\n(stdio · 0 eval)"]
  MCP --> APP["MCP App native (SEP-1865)\nui://crossmem/dashboard.html"]
  DB --> WEB["Web UI locale (repli CLI)\n127.0.0.1:39229 (EN/RU)"]
  DB --> HOOK["Hook PreInvocation delta-only\n(0 token sur les tours inchangés)"]
  LLM["LLM optionnel\nGemini · OpenAI-compat · Anthropic · Ollama"] -. opt-in .-> DB
```

### Fournisseurs d'IA pris en charge (pour Chronicle & Smart `/compact`)
Configurez-les directement dans la **MCP App native (`memory_app_open`)** ou sur **`http://127.0.0.1:39229` → `⚙️ Paramètres & clés API`** (clés stockées localement avec permissions `0600`, jamais journalisées ni divulguées) :
- `off` *(par défaut)* — 100 % hors ligne, zéro requête réseau.
- `byok-gemini` — Pool de clés gratuites **Google AI Studio** avec garde-fou de quotas RPD/RPM (heure du Pacifique) + cascade automatique (`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it`).
- `openai-compat` — OpenAI, OpenRouter, **NVIDIA NIM (Nemotron)**, DeepSeek, Groq, LM Studio, vLLM ou tout serveur compatible OpenAI.
- `anthropic` — API Anthropic Claude.
- `ollama` — Modèles locaux 100 % privés sur votre machine (`4B–9B+`).

---

## 🛠️ 9 outils MCP explicites

| Outil | Rôle |
| :--- | :--- |
| `memory_app_open` | Ouvre la **MCP App native (`ui://crossmem/dashboard.html`, SEP-1865)** : panneau interactif à 5 onglets (**Recherche · Chronicle · Smart `/compact` · Médias · Paramètres & clés API**) directement dans Codex Desktop, Claude Desktop, Cursor et AntiGravity (inline, volet latéral `+` et barre latérale gauche), sans navigateur |
| `memory_search` | Recherche multi-IDE en `< 50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Lit les tours de dialogue exacts de n'importe quelle session indexée (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Graphe de relations IDF multi-IDE (fichiers/symboles/citations partagés) + chats actifs en parallèle |
| `memory_showcase` | Vitrine Chronicle sur 3 plans (`compact \| balanced \| deep`) ou fiche individuelle L3 sans perte (`focusItemId`) |
| `memory_save` | Crée, enrichit, met à jour l'état, `supersedesTopicId`, `pin` ou `undo` d'une fiche Chronicle versionnée |
| `memory_media` | Index multimodal paresseux (`search`, `get_l1`, `register`) pour images, PDF, audio et documents |
| `memory_pipeline` | Lot JSON strictement déclaratif (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Statistiques d'index par IDE, applications desktop détectées, état du fournisseur (zéro secret) et `reindex` |

---

## 💻 Référence CLI

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Démarrer le serveur MCP stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Ouvrir la Web UI locale sur http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Prévisualiser les changements MCP & SKILL.md sans écrire
node ~/.crossmem/app/bin/crossmem.js setup           # Auto-configurer AntiGravity, Codex & Claude (avec sauvegarde)
node ~/.crossmem/app/bin/crossmem.js index           # Indexation locale incrémentale sur tous les IDE
node ~/.crossmem/app/bin/crossmem.js status          # Statistiques BDD, IDE détectés, résumé du fournisseur
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js showcase --preset compact
node ~/.crossmem/app/bin/crossmem.js compact-prep --offline
node ~/.crossmem/app/bin/crossmem.js media stats
```

**Extrait de configuration MCP manuelle (tout client MCP) :**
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

## 🔒 Confidentialité et sécurité

- **Localhost uniquement :** La Web UI écoute strictement sur `127.0.0.1` avec Content-Security-Policy et protection CSRF cross-origin ; la MCP App native (`ui://crossmem/dashboard.html`) s'exécute localement au sein de votre IDE hôte.
- **Aucune télémétrie, aucune base cloud :** Tout reste dans `~/.crossmem/`.
- **Masquage de secrets intégré :** Supprime `AIza...`, `sk-...`, `ghp_...`, identifiants d'URL, clés privées et énormes charges utiles `base64` avant stockage ou envoi d'extraits.
- **Zéro primitive d'exécution de code :** Aucun `eval`, `new Function`, `node:vm` ni `shell: true` dans l'ensemble du code.
- **Vérifié multiplateforme :** Suite de tests automatisée GitHub Actions (`27` tests incluant MCP stdio en direct) sur **Linux, Windows et macOS** (Node 22 & 24).

---

---

## 💜 Soutenir le projet (Support & Donate)

Si **CrossMem** vous fait gagner du temps au quotidien, ajoutez une ⭐ **étoile GitHub** ou soutenez le développement :

- **💳 Cartes bancaires (Web) :** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (Cartes & Telegram Stars) :** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Crypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`) :** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`


## 📄 Licence

[MIT](../LICENSE) — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
