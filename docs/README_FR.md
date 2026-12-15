# 🧠 CrossMem v1.8 — Un seul cerveau local pour toutes vos applications de code IA

[![Version](https://img.shields.io/badge/version-v1.12.15-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/badge/tests-55%2B%20passing-10b981.svg)](https://github.com/WiseYaroslav28/crossmem/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/plateforme-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-compatibilité-des-plateformes-et-ide-statut-honnête)
[![Languages](https://img.shields.io/badge/langues%20UI-12-8b5cf6.svg)](#-4-signets-de-chat-barre-supérieure-codex-zero-patch-quotas-5h1w-et-12-langues)
[![Zero Binary Patching](https://img.shields.io/badge/Binaires%20IDE-Lecture%20seule%20(Zéro%20patch)-8b5cf6.svg)](#-confidentialité-et-sécurité)
[![Donate Tribute](https://img.shields.io/badge/💜_Soutenir-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 Installateur en 1 prompt (sans terminal)</a>
</p>

> **Offrez à AntiGravity 2.0, OpenAI Codex et Claude Code une mémoire locale ultra-rapide (`~/.crossmem/memory.db`) — recherche inter-IDE en `<50 ms`, Mémoire de projet structurée (« Chronicle »), Smart `/compact` interactif et Signets de chat locaux dans une seule interface en 12 langues. Zéro synchronisation cloud, zéro télémétrie, zéro patch de binaires.**

---

## 🧭 AntiGravity Features vs CrossMem — Lequel installer ?

- **Vous travaillez principalement dans Google AntiGravity 2.0 ?** Installez [**AntiGravity Features v5.6**](https://github.com/WiseYaroslav28/antigravity-features-v2) — **CrossMem v1.8 y est déjà intégré**, avec en plus la traduction de l’interface AntiGravity en 12 langues, les doubles barres de quota `5h/1w`, les préréglages de largeur du chat, Wrapped 2026 et le Hot Backend Handoff sans redémarrage.
- **Vous travaillez dans OpenAI Codex Desktop / CLI, Claude Code / Desktop ou Cursor** *(ou vous partagez votre mémoire entre ces outils et AntiGravity)* ? Installez **CrossMem v1.8** ci-dessous. Les deux outils lisent et écrivent dans exactement la même base locale (`~/.crossmem/memory.db`) et partagent la même interface 1-pour-1.

## 🖥️ Compatibilité des plateformes et IDE (Statut honnête)

| Cible | Statut | Détails |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Vérifié** | Testé au quotidien en conditions réelles : Core Daemon, MCP, WebUI, plus le raccourci `Codex (CrossMem)` avec barre supérieure Zero-Patch et HUD de quotas `5h/1w`. |
| **macOS** | 🧪 **Testé en CI** | La suite de tests automatisés passe sur `macos-latest` (Node 22/24). La barre supérieure de Codex Desktop se lance via le CLI `crossmem launch codex` *(retours de clics UI sur vrai Mac bienvenus !)*. |
| **Linux** | 🧪 **Testé en CI** | La suite de tests automatisés passe sur `ubuntu-latest` (Node 22/24). MCP, CLI et WebUI fonctionnent nativement *(l’application OpenAI Codex Desktop existe uniquement sur Windows/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Vérifié** | Identifiants de projets natifs, Sidecar UI, hooks et recherche vérifiés en direct (également inclus dans AntiGravity Features). |
| **OpenAI Codex Desktop & CLI** | ✅ **Vérifié** | Identifiants de projets natifs, skill `$crossmem`, barre supérieure fixe Zero-Patch + HUD de quotas `5h/1w` vérifiés en direct. |
| **Claude Desktop / Claude Code** | 🧪 **Bêta — Testeurs bienvenus !** | L’analyseur JSONL des sessions, le serveur MCP (`memory_*`) et le skill `/crossmem` sont implémentés et testés unitairement, **mais pas encore testés en direct sur un abonnement Claude payant**. Si vous utilisez Claude Code / Desktop, n’hésitez pas à [ouvrir une Issue](https://github.com/WiseYaroslav28/crossmem/issues) avec vos retours ! |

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
**macOS & Linux (Bash) :**
```bash
curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/install.sh | bash
```
**Prérequis :** Node.js **`>= 22.5.0`** (utilise `node:sqlite` intégré, zéro module natif C++, seulement 2 dépendances runtime : `@modelcontextprotocol/sdk` et `zod`). Redémarrez votre IDE une fois après l’installation.

<details>
<summary>⚡ Raccourcis de lancement en 1 clic (Codex Desktop, CLI, Claude & WebUI)</summary>

- **Codex Desktop (Barre supérieure Zero-Patch Windows) :** `install.ps1` crée un raccourci **distinct** **`Codex (CrossMem)`** sur le Bureau et dans le menu Démarrer — votre raccourci Codex d’origine et les fichiers de `WindowsApps` ne sont **jamais modifiés**. Son lancement ouvre votre Codex officiel avec l’en-tête 1-pour-1 (`[🔍][📝][🔖][██%][i]`) et le HUD de quotas `5h/1w` en bas (`100%` de la largeur du chat préservée). *(Manuel : `crossmem shortcut codex`, `crossmem launch codex`, ou `crossmem setup --codexpp` pour les utilisateurs de Codex++.)*
- **Codex CLI / Panneau de chat :** cliquez sur la carte du skill **`$crossmem`**, lancez `/prompts:crossmem` ou demandez *« ouvre CrossMem »*.
- **Claude Code / Desktop *(Bêta)* :** tapez **`/crossmem`** ou sélectionnez le prompt MCP `crossmem`.
- **Core Daemon partagé & WebUI :** `node ~/.crossmem/app/bin/crossmem.js daemon start` (ou `ui`) → `http://127.0.0.1:39229`.

</details>

---

## 🔍 1. Recherche inter-IDE flexible (`<50 ms`) — Retrouvez vos décisions sans brûler vos quotas

**Pourquoi c’est mieux que la recherche intégrée :** La recherche native d’un IDE ne voit qu’une seule application, et laisser un agent IA lancer des `grep` manuels sur des transcriptions brutes gaspille votre quota d’abonnement et encombre votre fenêtre de contexte de bruit. CrossMem indexe vos journaux locaux une fois pour toutes dans SQLite et renvoie des résultats propres, expurgés des secrets, en **`<50 ms`**. Mieux encore, son **`SKILL.md` Narrow-First** intégré apprend aux agents à chercher **d’abord dans ce chat → puis dans ce projet → enfin dans les IDE externes sélectionnés**, pour des résultats ultra ciblés.

![Recherche CrossMem v1.8 (fr)](../assets/previews/fr/search.webp)
*Recherche instantanée en `<50 ms` avec portée `Tous / Projet / Ce chat uniquement`, sélection multiple `AGY · Codex · Claude`, filtre d’interlocuteur (`Vous / IA`) et bascule des sous-agents.*

### Comment enrichir et combiner les couches de recherche
- **Fonctionne immédiatement (`0` clé, `100%` hors ligne) :** **SQLite `FTS5 BM25+`** (racinisation morphologique) + **Graphe de relations (`~3 ms`)**, qui relie les chats ayant modifié les mêmes fichiers, touché les mêmes symboles ou s’étant cités mutuellement.
- **Ajoutez la recherche par sens et synonymes (Vecteurs sémantiques) :** Activez un **index vectoriel PC partagé** entre tous les IDE (aucun modèle dupliqué ni pic de RAM grâce au verrouillage inter-processus) :
  - **100% hors ligne sur CPU :** `ONNX` (`EmbeddingGemma 2` `180 Mo` rapide ou `BGE-M3 1024d` `545 Mo` précis)
  - **100% hors ligne sur GPU :** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`)
  - **API Cloud :** `Gemini API` (`gemini-embedding-001`, 768d)
- **Ajoutez un gain de précision sur le top 12 (Rerank de précision) :** Réordonne les meilleurs résultats via **`Gemini Decision` gratuit (`~0,3 s`, `0` token de sortie)**, **`Ollama` 100% hors ligne** ou un **`API LLM`** rapide. Le rerank ne consomme **jamais** vos quotas CLI `5h/1w`.
- **Contrôlez la confidentialité et les limites par IDE :** Activez ou désactivez chaque couche indépendamment par application (`profiles.agy | codex | claude`) ou cliquez sur **`Appliquer à tous les IDE`**. Vous préférez une isolation stricte ? Décochez les IDE externes dans les paramètres de recherche et gardez chaque application dans sa propre sandbox.

![Paramètres de recherche CrossMem v1.8 (fr)](../assets/previews/fr/search-settings.webp)
*Interrupteurs de recherche par IDE (`BM25+`, `Graphe`, `Vecteurs IA`, `Rerank`), index vectoriel partagé interchangeable `ONNX / Ollama / Gemini` et contrôles stricts d’isolation par projet.*

---

## 🧠 2. Mémoire de projet « Chronicle » — Arrêtez de répéter le contexte entre chats et IDE

**Pourquoi c’est mieux que de repartir de zéro à chaque chat :** Les nouveaux chats oublient les contraintes de la veille, tandis que les très longs chats noient les règles critiques sous des milliers de logs d’outils. **Chronicle** organise les objectifs actifs, décisions, bugs et pistes écartées de votre projet sur **3 plans compacts** :
- **`Focus`** — faits L3 complets, contraintes et chemins de fichiers transmis clairement à l’agent.
- **`Arrière-plan`** — résumé de 1 à 2 lignes pour le contexte périphérique.
- **`Plus tard` & `Archive`** — titre uniquement (`~0` token) ou `0` token, **automatiquement remontés juste avant votre prompt** dès que vous évoquez à nouveau un ancien sujet.

Un hook delta (`PreInvocation` + `Stop`) injecte **0 token supplémentaire** lors des tours inchangés et met à jour les cartes en arrière-plan après la réponse finale (les cristalliseurs automatiques ne peuvent jamais auto-épingler des tâches temporaires).

![Interface unifiée de Mémoire de projet CrossMem v1.8 (fr)](../assets/previews/fr/unified.webp)
*Mémoire de projet 1-pour-1 en barre supérieure fixe dans Codex Desktop — projets natifs, plans Focus/Arrière-plan/Plus tard, Branches de chat isolées et infobulles `?` en langage clair.*

### Conçu pour de vrais workflows multi-projets et multi-IDE
- **Entités de projet natives par IDE (par ID de projet) :** Lit les vrais projets d’AntiGravity (`agy:<uuid>`) et de Codex (`codex:<uuid>`). Gère les **projets sans dossier**, les **projets multi-dossiers** et **plusieurs projets distincts partageant un même répertoire** sans jamais fusionner des travaux indépendants.
- **Isolation stricte des chats indépendants (`🔒 Chat autonome`) :** Les chats sans projet sont strictement isolés par conversation — zéro fuite d’un chat à l’autre. Associez n’importe quel chat autonome à un projet réel ou sans dossier (`manual_project_lock = 1`) quand vous le souhaitez.
- **Branches de chat & `↗ Fusionner la branche (N)` :** Passez n’importe quel chat d’un projet en **Branche du chat** privée pour tester des idées risquées sans polluer la mémoire partagée. Prêt à intégrer vos conclusions ? Cliquez sur **`↗ Fusionner la branche`** pour inspecter les conflits et décider carte par carte (`Remplacer la carte projet`, `Garder les deux`, `Garder la carte projet`, `Ignorer`) avec historique complet des révisions et liens `supersedes`.
- **Partage inter-IDE ou isolation stricte :** Relie automatiquement les dépôts correspondants entre `AntiGravity ↔ Codex ↔ Claude` (plus liaison/déliaison manuelle), ou désactivez les liens inter-IDE dès qu’un projet doit rester cantonné à un seul IDE.

### Comment alimenter Chronicle (choisissez votre équilibre coût, vie privée & qualité)
- **Gratuit & `0%` de quota IDE :** Connectez un pool gratuit de clés Google Gemini API (radar rapide `gemini-decision-1` + streaming SSE avec heartbeat en direct + cooldown automatique de modèle en cas de `408/503`).
- **100% privé / hors réseau :** Pointez Chronicle vers **`Ollama` / `LM Studio`** en local — aucun prompt ne quitte votre machine.
- **Sans clés API (meilleur raisonnement) :** Utilisez votre **CLI d’abonnement (`agy`, `codex`, `claude`, `gemini`)** avec découverte dynamique des modèles en direct (aucune liste codée en dur obsolète).
- **Tandem Combo *(Meilleur équilibre)* :** Laissez `gemini-decision-1` gratuit filtrer les échanges routiniers en `~0,4 s` (`0%` de quota IDE) et ne sollicitez votre modèle CLI ou API cloud puissant que lors des vraies décisions.

---

## ✂️ 3. Smart `/compact` & Radiographie du contexte — Compressez vos longs chats sans amnésie aveugle

**Pourquoi c’est mieux que le `/compact` par défaut :** La compaction intégrée aux IDE est une boîte noire aveugle — vous la lancez en espérant qu’elle n’a pas effacé le cas limite d’API, le chemin de fichier ou l’approche rejetée dont vous aurez besoin cinq minutes plus tard.
- **Radiographie du contexte en direct :** Jauge toujours visible (`██%`) dans la barre supérieure fixe indiquant le niveau exact de remplissage avant que l’IDE ne déclenche l’auto-compaction.
- **Triage interactif des thèses :** Smart `/compact` extrait des thèses atomiques **ainsi que des descriptions médias paresseuses `L0`** (captures, PDF, audio dédupliqués par SHA-256) pour que **vous choisissiez `Complet / 1 ligne / Retirer` par sujet** avec aperçu en direct des tokens économisés (**`75–89%`** de réduction).
- **Option de relais sans perte (Handoff) :** Vous préférez démarrer une nouvelle session propre ? Copiez en 1 clic un brief Handoff structuré contenant exactement vos thèses sélectionnées.
- **Compatible avec tout moteur IA connecté :** Gemini API gratuite (`0%` de quota IDE), Ollama 100% hors ligne, API OpenAI/Anthropic ou CLI d’abonnement.

---

## 🔖 4. Signets de chat, barre supérieure Codex Zero-Patch, quotas `5h/1w` et 12 langues

- **Signets locaux par chat (`🔖`) :** Marquez n’importe quel prompt clé ou réponse d’agent directement dans la conversation avec une étiquette en ligne près du curseur — revenez instantanément au code ou aux décisions critiques sans défiler à l’infini. Les signets restent strictement locaux à chaque chat.
- **Barre supérieure fixe 1-pour-1 partout (`12` langues) :** Un seul moteur d’interface (`src/unified_ui.js`) anime la **barre supérieure Zero-Patch de Codex Desktop**, la **MCP App (SEP-1865)**, le **Sidecar AntiGravity** et la **WebUI locale** (`127.0.0.1:39229`) avec liaison stricte au chat actif et infobulles `?` riches sur chaque réglage — basculez instantanément entre **12 langues** (`EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`).
- **HUD de quotas `5h / 1w` toujours visible (Codex Desktop) :** Suivez vos vraies jauges d’utilisation 5 heures et hebdomadaire de Codex juste à côté de la zone de saisie, sans fouiller dans les paramètres.

![Hub Modèles et découverte CLI en direct CrossMem v1.8 (fr)](../assets/previews/fr/models.webp)
*Hub Modèles avec pool Gemini API gratuit, Ollama 100% hors ligne, auto-découverte CLI d’abonnement en direct, streaming SSE heartbeat et infobulles `?` en langage clair.*

---

## ⚡ 4 préréglages de moteur prêts à l’emploi (Choix rapide)

| Préréglage | Ce que vous connectez | Quota IDE consommé | Ce que vous obtenez |
| :--- | :--- | :---: | :--- |
| **1. Hors ligne sans clé** *(Par défaut)* | Rien | `0%` | Recherche FTS5 + Graphe en `<50 ms`, vecteurs sémantiques ONNX (opt-in), Radiographie du contexte, Signets, métadonnées médias, UI en 12 langues. |
| **2. Cloud gratuit (`0%` quota IDE)** | Clé(s) gratuite(s) Google Gemini API | **`0%`** | Tout ce qui précède + Mémoire de projet Chronicle, Smart `/compact`, Decision Rerank en `~0,3 s`, SSE heartbeat en direct et pool multi-clés. |
| **3. PC local 100% privé** | `Ollama` / `LM Studio` local | `0%` | Mémoire IA complète, vecteurs sémantiques GPU (`bge-m3`/`qwen3-embedding`), Rerank hors ligne et Smart `/compact` — **0 octet ne quitte votre machine**. |
| **4. Tandem Combo *(Recommandé)*** | `Gemini Decision` gratuit + CLI d’abonnement ou API | Minimal | Le radar gratuit en `0,4 s` gère le bruit et le reranking ; votre meilleur modèle CLI/API ne se déclenche que sur les tournants d’architecture importants. |

---

## 🏗️ Architecture, 9 outils MCP et référence CLI

```mermaid
flowchart LR
  AGY["Logs & projets AntiGravity 2.0\n(lecture seule)"] --> IDX["Analyseur incrémental\n(IDs natifs + Masquage de secrets)"]
  CDX["SQLite & état Codex Desktop\n(lecture seule)"] --> IDX
  CLD["Claude Desktop / Code (Bêta)\n(lecture seule)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graphe · Chronicle · Médias")]
  DB --> MCP["9 outils MCP explicites + UI SEP-1865\n(isolation stricte de l'IDE hôte)"]
  DB --> WEB["UI unifiée 1-pour-1\nBarre Codex · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks delta PreInvocation & Stop\n(0 token sur les tours inchangés)"]
  LLM["IA optionnelle\nGemini SSE · Pool CLI · Ollama · OpenAI · Claude"] -. opt-in .-> DB
```

| Outil MCP | Rôle |
| :--- | :--- |
| `memory_app_open` | Ouvre l’interface native 1-pour-1 de la MCP App CrossMem (`ui://crossmem/dashboard.html`) liée strictement à votre IDE et chat actuels |
| `memory_search` | Recherche inter-IDE en `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Lit les tours exacts d’une conversation avec un budget total strict `maxChars` (par défaut `12 000` caractères, évite les débordements MCP) |
| `memory_related` | Graphe de relations IDF inter-IDE (fichiers/symboles/citations partagés) + chats actifs en parallèle |
| `memory_showcase` | Vitrine Chronicle en 3 plans (`compact \| balanced \| deep`) ou carte unique L3 sans perte via `focusItemId` |
| `memory_save` | Crée, enrichit, met à jour l’état, `supersedesTopicId`, `pin` ou `undo` sur une carte Chronicle versionnée |
| `memory_media` | Index multimodal paresseux (`search`, `get_l1`, `register`) pour captures d’écran, PDF, audio et documents |
| `memory_pipeline` | Batch JSON strictement déclaratif (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Statistiques d’index par IDE, apps Desktop détectées, état des fournisseurs (zéro secret) et `reindex` |

<details>
<summary>💻 Référence CLI & configuration MCP manuelle</summary>

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Démarrer le serveur MCP stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Ouvrir la Web UI locale sur http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Prévisualiser les modifications MCP & SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Configurer automatiquement AntiGravity, Codex & OpenCode (avec sauvegarde)
node ~/.crossmem/app/bin/crossmem.js index           # Indexation locale incrémentale de tous les IDE
node ~/.crossmem/app/bin/crossmem.js status          # Statistiques BDD, IDE détectés, résumé des fournisseurs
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

## 🔒 Confidentialité et sécurité

- **Localhost uniquement :** La WebUI et le Core Daemon se lient strictement à `127.0.0.1` avec Content-Security-Policy et contrôles CSRF cross-origin.
- **Aucune télémétrie, aucune base cloud :** tout reste dans `~/.crossmem/` (clés API dans `providers.json` en `0600`, jamais renvoyées).
- **Masqueur de secrets intégré :** masque `AIza...`, `sk-...`, `ghp_...`, les identifiants dans les URL, les clés privées et les énormes charges `base64`.
- **Zéro primitive d’exécution de code :** pas d’`eval`, de `new Function`, de `node:vm` ni de `shell: true`.
- **CI vérifiée :** `55+` tests unitaires automatisés + tests E2E UI sur Chromium headless + audit de fuites de ressources sur **Linux, Windows et macOS** (Node 22 & 24).

---

## 🤝 Contributeurs et communauté

Remerciements particuliers à **[@Vldmrkh](https://github.com/Vldmrkh)** ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1), [PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)), **[@DiMaSta16](https://github.com/DiMaSta16)** ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)), `@Soodoqie`, `Varim`, `Nilesh Sharma`, `@KvantMiloserdiya`, `ArkadiyShuvaev`, `Rub_paul`, `Kernell`, `Del137` et **Arseniy**.

---

## 💜 Soutenir et faire un don

Si **CrossMem** vous fait gagner du temps chaque jour dans AntiGravity, Codex et Claude, laissez une ⭐ **GitHub Star** au dépôt ou soutenez le développement :

[![Soutenir via Tribute Web](https://img.shields.io/badge/💳_Cartes_bancaires_(Monde_%26_CEI)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Soutenir via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cartes-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Cartes bancaires (Web) :** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Cartes & Telegram Stars) :** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Crypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`) :** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licence

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
