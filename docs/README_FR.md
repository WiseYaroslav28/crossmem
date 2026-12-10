# 🧠 CrossMem v1.8 — Un cerveau local unique pour toutes vos apps de code IA

[![Version](https://img.shields.io/badge/version-v1.8.0-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-installation-rapide)
[![Languages](https://img.shields.io/badge/langues%20UI-12-8b5cf6.svg)](#-fonctionnalités-clés-de-v18)
[![Zero Binary Patching](https://img.shields.io/badge/Binaires%20IDE-Lecture%20seule%20(Zéro%20patch)-8b5cf6.svg)](#-confidentialité-et-sécurité)
[![Donate Tribute](https://img.shields.io/badge/💜_Soutenir-Tribute-a855f7.svg)](https://web.tribute.tg/d/SGR)

<p align="center">
  <strong>🌐 Langues du README (12) :</strong><br/>
  <a href="../README.md">English</a> ·
  <a href="README_RU.md">Русский</a> ·
  <a href="README_UK.md">Українська</a> ·
  <a href="README_DE.md">Deutsch</a> ·
  <a href="README_ES.md">Español</a> ·
  <strong>Français</strong> ·
  <a href="README_PT_BR.md">Português (BR)</a> ·
  <a href="README_TR.md">Türkçe</a> ·
  <a href="README_ZH_CN.md">简体中文</a> ·
  <a href="README_ZH_TW.md">繁體中文</a> ·
  <a href="README_JA.md">日本語</a> ·
  <a href="README_KO.md">한국어</a><br/>
  <a href="../INSTALL.md">🤖 Installation en 1 prompt via agent (zéro terminal)</a>
</p>

> **Recherche hors-ligne inter-IDE en `<50 ms`, Mémoire Projet IA sur 3 plans (« Chronicle »), Entités Projets Natives, Branches de chat avec fusion de conflits, Smart `/compact` et indexation paresseuse des médias — partagés entre AntiGravity 2.0, OpenAI Codex Desktop et Claude Desktop / Code.**
>
> - **100 % local et en lecture seule sur les logs IDE** — zéro synchronisation cloud, zéro télémétrie, zéro patch des binaires IDE.
> - **Interface unifiée 1:1 dans chaque IDE** — exactement la même barre supérieure fixe que dans [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2), intégrée nativement dans **Codex Desktop**, **Claude Desktop**, **Cursor** (SEP-1865 MCP App `ui://`), **AntiGravity Sidecar** et la WebUI locale (`127.0.0.1:39229`), en **12 langues**.
> - **Liaison stricte au chat actif** — ouvrir CrossMem dans Codex ou Claude le lie strictement au chat et au projet actifs de cet IDE (zéro fuite de sessions AntiGravity).
>
> **🚀 Vous utilisez Google AntiGravity 2.0 et souhaitez aussi la traduction de l’IDE en 12 langues + les barres de quota `5h/1w` ?** CrossMem v1.8 est déjà intégré dans [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2).

---

## 🖼️ Aperçus de l’interface unifiée 1:1 (v1.8)

*(Rendus en direct sur des espaces de démonstration synthétiques propres — zéro donnée personnelle.)*

### Barre supérieure fixe + Mémoire projet, projets natifs et branches de chat (dans Codex)
![Interface unifiée CrossMem v1.7](../assets/previews/fr/unified.webp)

### Recherche multi-IDE flexible (`Tous / Projet / Chat actuel` + `AGY · Codex · Claude`)
![CrossMem v1.8 Search (fr)](../assets/previews/fr/search.webp)

### Centre des modèles, découverte CLI en direct, pool Gemini API et infobulles riches `?`
<table><tr><td width="50%"><img src="../assets/previews/fr/search-settings.webp" alt="CrossMem v1.8 Search Settings (fr)" /></td><td width="50%"><img src="../assets/previews/fr/models.webp" alt="Modèles et infobulles CrossMem v1.7" /></td></tr></table>

---

## ⚡ Installation rapide

### Option 1 — Sans terminal (1 message dans n’importe quel chat IA)
Collez ceci dans **Codex**, **Claude Code**, **Cursor** ou **AntiGravity** :
```text
Installe et configure CrossMem en suivant https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
```

### Option 2 — Installation en 1 ligne dans le terminal
**Windows (PowerShell) :**
```powershell
irm https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.ps1 | iex
```
**macOS et Linux (Bash) :**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Prérequis :** Node.js **`>= 22.5.0`** (utilise le module intégré `node:sqlite`, zéro addon natif C++, seulement 2 dépendances runtime : `@modelcontextprotocol/sdk` et `zod`). Redémarrez votre IDE une fois après l’installation.

### ⚡ Lancement en 1 clic dans votre IDE
- **Codex Desktop / CLI :** cliquez sur la carte skill **`$crossmem`**, saisissez `/prompts:crossmem` ou demandez *« ouvre CrossMem »*.
- **Claude Code / Desktop :** saisissez **`/crossmem`** ou choisissez le prompt MCP `crossmem`.
- **Repli navigateur (tout client) :** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229`.

---

## 🧩 Ce qui est inclus (0 clé API vs moteur IA optionnel)

Tout réside dans une seule base SQLite locale (`~/.crossmem/memory.db`, mode WAL) :

| Capacité | Fonctionne avec **0 clé API** ? | Par défaut | Où l’utiliser |
| :--- | :---: | :---: | :--- |
| **Recherche inter-IDE flexible (`<50 ms`)** — `Tous / Projet / Chat actuel` + multi-sélection `AGY · Codex · Claude` + `Vous / IA` + Sous-agents + **Narrow-First** `SKILL.md` | ✅ **Oui (100 % hors-ligne)** | Activé | MCP (`memory_search`) · UI (`🔍`) · CLI |
| **Vecteurs sémantiques & Rerank de précision** — index PC partagé (**ONNX CPU / Ollama GPU / Gemini API**) + Rerank par IDE (**Gemini Decision / Ollama hors-ligne / API LLM**) | ✅ **ONNX / Ollama 100 % hors-ligne** | Optionnel | Paramètres (`🔍 Recherche`) · MCP · UI |
| **Graphe de relations inter-IDE** — relie les sessions via fichiers modifiés, symboles de code et citations partagés | ✅ **Oui (100 % hors-ligne)** | Activé | MCP (`memory_related`) |
| **Lecteur exact de tours & masquage de secrets** — masque clés, mots de passe, identifiants URL et blocs `base64` | ✅ **Oui (100 % hors-ligne)** | Activé | MCP (`memory_read_turns`) |
| **Index paresseux Médias & Docs (`L0/L1/L2`)** — captures, PDFs et audio dédupliqués par SHA-256 | ✅ Métadonnées hors-ligne · Vision en option | Activé | MCP (`memory_media`) · UI (`🖼️`) |
| **UI unifiée 1:1 (12 langues)** — barre supérieure fixe, liaison stricte au chat IDE, infobulles riches `?` | ✅ **Oui (100 % local)** | Activé | MCP App (`memory_app_open`) · Sidecar · WebUI |
| **Mémoire Projet IA « Chronicle » (BETA)** — projets natifs AGY/Codex, isolation autonome, **Branches du chat & « ↗ Fusionner la branche »**, hooks delta | 🤖 Gemini API gratuite (`0%` quota IDE), CLI ou Ollama | **Désactivé** *(opt-in)* | UI (`📝`) · MCP (`memory_showcase`/`memory_save`) · Hooks |
| **Smart `/compact` (BETA)** — extrait des thèses atomiques + médias `L0` pour choisir `Complet / 1 ligne / Retirer` | 🤖 Gemini API gratuite, CLI, Ollama, OpenAI ou Claude | Prêt | UI (`✂️`) · CLI (`compact-prep`) |

---

## 🎯 Fonctionnalités clés de `v1.8`

### 1. Recherche multi-IDE flexible, profils par IDE & Embeddings / Rerank modulaires
- **Portée exacte & combinaisons multi-IDE directement dans l’UI de recherche :** filtrez instantanément par **`Tous les chats | Projet | Chat actuel`**, activez n’importe quelle combinaison d’IDE (**`AGY · Codex · Claude`**) et affinez par auteur (**`Tous | Vous | IA`**) ou **`☑ Sous-agents`**.
- **Skill d’agent Narrow-First (`SKILL.md`) :** les agents cherchent automatiquement du plus ciblé au plus large (`sessionUid` → `scope: "project"` + `sources` ciblés → `scope: "all"`), évitant le bruit issu de conversations sans rapport.
- **Profils de recherche par IDE + index vectoriel partagé sur le PC :** activez `BM25+`, `Graphe`, `Vecteurs IA` et `Rerank` indépendamment pour chaque IDE (`profiles.agy | codex | claude`) avec un bouton en 1 clic **`Appliquer à tous les IDE`**, tout en partageant un seul index physique d’embeddings sur toute la machine (zéro modèle dupliqué ni pic de RAM grâce au verrou inter-processus).
- **3 fournisseurs d’Embeddings & 3 moteurs de Rerank :** choisissez **`ONNX · CPU`** (`e5-small` / `EmbeddingGemma 300M`), **`Ollama · GPU`** (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`) ou **`Gemini API`** (`gemini-embedding-001`, 768d) ; réordonnez le top 12 via **`Gemini Decision (~0.3s)`**, **`Ollama` 100 % hors-ligne** ou un **`API LLM`** rapide (sans jamais consommer les quotas CLI `5h/1w`).

### 2. Entités Projets Natives & liaison automatique inter-IDE
- Lit les véritables entités de projet par leur ID natif depuis **AntiGravity** (`agy:<uuid>` via `~/.gemini/config/projects/*.json`) et **Codex** (`codex:<uuid>` via `.codex-global-state.json`).
- Prend en charge les **projets à 0 dossier**, les **projets multi-dossiers** et les **projets distincts partageant un même dossier** (ne fusionne jamais deux projets séparés au sein d’un même IDE).
- Masque les dossiers temporaires éphémères de Codex (`new-chat-*`, UUID nus) et regroupe les anciens doublons de chemins en entrées de projet natives propres.
- Lie automatiquement les projets correspondants strictement **entre différents IDE** (`AGY ↔ Codex ↔ Claude`) via des chemins communs ou le remote Git — avec contrôles manuels **Lier / Délier** dans l’interface.

### 3. Isolation autonome stricte, Branches du chat & « ↗ Fusionner la branche »
- **Les chats hors projet (`🔒 Chat autonome`)** sont strictement isolés par conversation par défaut — zéro fuite entre chats. Liez tout chat autonome à un projet réel ou personnalisé à 0 dossier (`manual_project_lock = 1`) ou migrez-le sans perte via un brief Handoff.
- **Branche du chat** vous permet d’expérimenter en privé au sein de n’importe quel projet réel sans polluer la mémoire partagée ; lorsque vous êtes prêt, cliquez sur **« ↗ Fusionner la branche (N) »** pour inspecter les conflits et choisir par carte (`Remplacer la carte projet`, `Garder les deux`, `Garder la carte projet`, `Ignorer`) avec historique de révisions et liens `supersedes`.

### 4. Interface unifiée 1:1 avec barre supérieure fixe et 12 langues
- Un moteur UI unique (`src/unified_ui.js`) alimente **MCP App (Codex/Claude/Cursor)**, **AntiGravity Sidecar** et **Localhost WebUI** — identique 1:1 à AntiGravity Features.
- La barre supérieure fixe reste toujours accessible (`🔍 Recherche · 📝 Mémoire · ✂️ /compact · 🖼️ Médias · ⚙️ Menu (Recherche / Modèles / IDEs / Info) · ✨ · 12 langues`).
- Chaque option Chronicle et CLI dispose d’une infobulle **`?`** au survol ou au focus expliquant son rôle, son impact sur le quota et ses prérequis.

### 5. Moteurs IA flexibles, découverte CLI en direct et SSE Heartbeat
- **Google Gemini API gratuite (`0%` quota IDE) :** pool multi-clés, suivi RPD/RPM sur l’heure du Pacifique, streaming `:streamGenerateContent?alt=sse` avec heartbeat en direct, cooldown automatique sur `408/503` et radar `gemini-decision-1` à 0 jeton de sortie.
- **Compatible OpenAI / Ollama / Anthropic :** OpenRouter, NVIDIA NIM, DeepSeek, Ollama / LM Studio local, Claude API.
- **CLI d’abonnement (`agy`, `codex`, `claude`, `gemini`) :** découverte dynamique des modèles en direct + pool broker chaud + **Combo Tandem** (radar gratuit Gemini Decision + CLI/API puissant uniquement sur les tours décisifs).

---

## 🏗️ Architecture et 9 outils MCP

```mermaid
flowchart LR
  AGY["AntiGravity 2.0 logs et projets\n(lecture seule)"] --> IDX["Parseur incrémental\n(IDs natifs + Masquage de secrets)"]
  CDX["Codex Desktop SQLite et state\n(lecture seule)"] --> IDX
  CLD["Claude Desktop / Code\n(lecture seule)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graphe · Chronicle · Médias")]
  DB --> MCP["9 outils MCP explicites + SEP-1865 UI\n(isolation stricte de l'IDE hôte)"]
  DB --> WEB["UI unifiée 1:1\nMCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks delta PreInvocation & Stop\n(0 jeton sans changement)"]
  LLM["IA optionnelle\nGemini SSE · Pool CLI · Ollama · OpenAI · Claude"] -. opt-in .-> DB
```

| Outil MCP | Rôle |
| :--- | :--- |
| `memory_app_open` | Ouvre l’interface native 1:1 CrossMem MCP App (`ui://crossmem/dashboard.html`) strictement liée à votre IDE et chat courants |
| `memory_search` | Recherche inter-IDE `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `since`, `minScore`) |
| `memory_read_turns` | Lit les tours exacts de dialogue de toute session indexée (`agy:*`, `codex:*`, `claude:*`) |
| `memory_related` | Graphe de relations IDF inter-IDE (fichiers/symboles/citations partagés) + chats actifs parallèles |
| `memory_showcase` | Vitrine Chronicle sur 3 plans (`compact \| balanced \| deep`) ou carte L3 complète sans perte via `focusItemId` |
| `memory_save` | Crée, enrichit, met à jour le statut, `supersedesTopicId`, `pin` ou `undo` d’une carte Chronicle versionnée |
| `memory_media` | Index multimodal paresseux (`search`, `get_l1`, `register`) pour captures, PDFs, audio et documents |
| `memory_pipeline` | Lot JSON strictement déclaratif (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Statistiques d’index par IDE, applications Desktop détectées, état des fournisseurs (zéro secret) et `reindex` |

<details>
<summary>💻 Référence CLI & configuration MCP manuelle</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Démarrer le serveur MCP stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Ouvrir la Web UI locale sur http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Prévisualiser les changements MCP et SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Configurer automatiquement AntiGravity, Codex et Claude (avec sauvegarde)
node ~/.crossmem/app/bin/crossmem.js index           # Indexation locale incrémentale sur tous les IDE
node ~/.crossmem/app/bin/crossmem.js status          # Statistiques BDD, IDE détectés, résumé des fournisseurs
node ~/.crossmem/app/bin/crossmem.js search "requête" --scope all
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

## 🔒 Confidentialité et sécurité

- **Localhost uniquement :** la WebUI écoute strictement sur `127.0.0.1` avec Content-Security-Policy et protection CSRF cross-origin.
- **Aucune télémétrie, aucune base cloud :** tout reste dans `~/.crossmem/` (clés API dans `providers.json` en `0600`, jamais renvoyées en sortie).
- **Masquage de secrets intégré :** masque `AIza...`, `sk-...`, `ghp_...`, identifiants dans les URL, clés privées et gros blocs `base64`.
- **Zéro primitive d’exécution de code :** aucun `eval`, `new Function`, `node:vm` ni `shell: true`.
- **Vérifié multiplateforme :** `55+` tests unitaires automatisés + tests E2E d’interface sur Chromium headless + audit de fuites de ressources sous **Linux, Windows et macOS** (Node 22 & 24).

---

## 💜 Soutenir le projet

Si **CrossMem** vous fait gagner du temps chaque jour dans AntiGravity, Codex et Claude, offrez au dépôt une ⭐ **Étoile GitHub** ou soutenez le développement :

[![Soutenir via Tribute Web](https://img.shields.io/badge/💳_Cartes_bancaires_(Monde)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/SGR)
[![Soutenir via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cartes-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dSGR)

- **💳 Cartes bancaires (Web) :** [https://web.tribute.tg/d/SGR](https://web.tribute.tg/d/SGR)
- **✈️ Telegram (cartes & Telegram Stars) :** [https://t.me/tribute/app?startapp=dSGR](https://t.me/tribute/app?startapp=dSGR)
- **💎 Crypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`) :** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licence

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
