# 🧠 CrossMem — Un cerveau local unique pour toutes vos apps de code IA

[![Release](https://img.shields.io/github/v/release/WiseYaroslav28/crossmem?color=10b981&label=release)](https://github.com/WiseYaroslav28/crossmem/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/WiseYaroslav28/crossmem/ci.yml?branch=main&label=CI%20tests&color=10b981)](https://github.com/WiseYaroslav28/crossmem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D6.svg)](#-compatibilité-des-plateformes-et-ide-état-réel)
[![Languages](https://img.shields.io/badge/UI%20languages-12-8b5cf6.svg)](#-5-signets-barre-supérieure-codex-sans-patch-quotas-5h1w-et-diagnostics)
[![Zero Binary Patching](https://img.shields.io/badge/IDE%20Binaries-Read--Only%20(Zero%20Patching)-8b5cf6.svg)](#-confidentialité-et-sécurité)
[![Glama MCP](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem/badges/score.svg)](https://glama.ai/mcp/servers/WiseYaroslav28/crossmem)
[![Donate Tribute](https://img.shields.io/badge/💜_Support_/_Поддержать-Tribute-a855f7.svg)](https://web.tribute.tg/d/Wiv)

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
  <a href="../INSTALL.md">🤖 Installateur par agent en 1 message (sans terminal)</a>
</p>

> **Offrez à Google AntiGravity 2.0, OpenAI Codex, Claude Code / Desktop, OpenCode et Kiro IDE une mémoire locale rapide (`~/.crossmem/memory.db`) : recherche multi-IDE en `<50 ms` (discussions, fiches mémoire et documents locaux PDF/DOCX/XLSX/Markdown), Mémoire de Projet structurée (« Chronicle »), Smart `/compact` interactif, Signets locaux de discussion et Autodiagnostic dans une interface unique en 12 langues. Zéro base cloud, zéro télémétrie, zéro enfermement propriétaire.**

---

## 🧭 AntiGravity Features vs CrossMem — Lequel installer ?

- **Vous travaillez principalement dans Google AntiGravity 2.0 ?** Installez [**AntiGravity Features**](https://github.com/WiseYaroslav28/antigravity-features-v2) : **CrossMem est déjà intégré**, avec en plus l'interface AntiGravity en 12 langues, l'ensemble des **127 plugins du Marketplace et 71 README de plugins** (`11 196` clés + 11 packs hors ligne à chargement paresseux), un sélecteur en direct Thème natif de l'IDE / CrossMem par défaut, des barres doubles de quota `5h/1w`, des préréglages de largeur de chat, Wrapped 2026 et le basculement à chaud du backend sans redémarrage.
- **Vous travaillez dans OpenAI Codex Desktop / CLI, Claude Code / Desktop, OpenCode Desktop / CLI, Kiro IDE ou Cursor** *(ou vous partagez la mémoire entre eux et AntiGravity)* ? Installez **CrossMem** ci-dessous. Les deux outils partagent exactement le même cerveau `~/.crossmem/memory.db` et la même interface 1-en-1.

### ✨ Dernières nouveautés *(voir le journal complet dans [GitHub Releases](https://github.com/WiseYaroslav28/crossmem/releases))*
- **Day-1 `Gemini Decision 2` + double quota gratuit de 20K req/jour et contrôles par IDE :** Met à niveau Radar (`When2Call`), le reclassement de recherche (top-24), Smart `/compact` (`choice` + `confidence` calibrée), le **Media Gate** multimodal et les audits au repos de contradictions/défauts obsolètes vers **`gemini-decision-2`** (`665 ms` contre `1 175 ms` sur 106 fiches réelles, `1,77x` plus rapide) avec repli automatique vers **`gemini-decision-1`** (jusqu'à **20 000 req/jour gratuites par clé**) ; ajoute des interrupteurs de modules par IDE + l'option **`Off`** par tâche en 12 langues ([Issue #12](https://github.com/WiseYaroslav28/crossmem/issues/12) par [@Vldmrkh](https://github.com/Vldmrkh)), la restauration de fenêtre depuis la barre système au second clic sur le raccourci et l'auto-réparation de `vectors.db`.
- **Détection de Codex dans `ChatGPT.app` sur macOS et raccourcis natifs ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) par [@MrRay57](https://github.com/MrRay57)) :** Détecte et lance les versions récentes d'OpenAI Codex pour macOS intégrées dans `ChatGPT.app`, renforce l'échappement des noms d'applications dans AppleScript, affiche les raccourcis natifs `⌘⇧F` sur macOS dans les 5 IDE et ajoute une préférence de thème de widget en 12 langues (`Thème de l'IDE / CrossMem par défaut`) synchronisée avec AntiGravity Features.
- **Courtier local d'inférence ONNX, watchdog CLI en streaming et UI 100 % unifiée en 12 langues :** Les requêtes de recherche sémantique parallèles sur les 5 IDE partagent une même file FIFO au sein du Core Daemon (`127.0.0.1:39229`, plafond de 64 éléments, minuteurs mis en pause en file d'attente pour éviter tout dépassement de délai), les fournisseurs CLI utilisent des battements d'activité en streaming plutôt que des timeouts fixes, Claude Code/Desktop passe de Bêta à Principal et les linters CI garantissent une couverture à 100 % des 12 langues de l'interface.
- **Activation en 60 secondes, consolidation au repos (« Tidy Memory »), Garde-fou anti-contradictions et recherche PDF/Office hors ligne :** L'ajout d'une clé Gemini API gratuite n'importe où active automatiquement la mémoire `every_turn` et le reclassement `gemini-decision-2` ; une Mémoire de Projet vide affiche une carte de démarrage rapide + un bouton en 1 clic **« Construire à partir des 5 derniers chats (~20s) »** ; **Tidy Memory** archive prudemment les plans obsolètes, fusionne les doublons, audite les contradictions/défauts obsolètes et signale les `linked_files` manquants avec **Annulation en 1 clic** ; le **Garde-fou anti-contradictions** repère les violations des règles épinglées (`~98–99 %` de précision) ; et l'analyse CPU hors ligne indexe les fichiers **PDF, DOCX, XLSX, HTML, CSV et Markdown/Obsidian** sans aucune clé API.
- **Impact réel mesuré (benchmarks A/B en aveugle) :** Sur de vrais projets multi-IDE, la Mémoire de Projet de CrossMem a fait passer le rappel factuel exact de **0 %** (hallucinations sans assistance) à **~90 %**, et Smart `/compact` a obtenu **38,5/40 contre 14/40** pour le `/compact` par défaut tout en maintenant la latence de recherche sous **`<50 ms`**.

<details>
<summary>📜 Étapes précédentes</summary>

- **EmbeddingGemma 2 (Gemma 4 · 8K) et BGE-M3 1024d :** Recherche sémantique CPU hors ligne par défaut mise à niveau vers `EmbeddingGemma 2` (`~180 Mo` `q4`, `768d`, `8 192` tokens, préparé automatiquement en arrière-plan) et `BGE-M3 568M` (`~545 Mo` `q8`, `1 024d`), remplaçant `e5-small`.
- **Smart `/compact` plein contexte et menu slash `/smartcompact` en direct :** Transmet le prompt complet `KEEP / BRIEF / SILENTLY OMIT` structuré par l'IA sans troncature, déverse automatiquement les transferts Codex trop volumineux dans `.crossmem/compact-handoff.md` et prend en charge la recherche vectorielle GPU Ollama sur les fiches Chronicle ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8) par [@Vldmrkh](https://github.com/Vldmrkh)).
- **Autodiagnostic facultatif et réponses anonymes bidirectionnelles :** Auto-réparation hors ligne de 6 sous-systèmes + rapports de bugs strictement facultatifs et doublement expurgés avec réponses anonymes `#reportId` du développeur directement dans les paramètres de l'IDE.
- **Parité sur 5 IDE, parseur Kiro et miroir local de connaissances :** Parseur incrémental pour Kiro IDE ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) et correctif du hook `Stop` de Claude ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)) par [@Vldmrkh](https://github.com/Vldmrkh), vérification en direct de la confiance `hooks/list` à 4 états pour Codex, surveillance temps réel des `.md` Obsidian + miroir optionnel Git/Obsidian (`_kb-index.md`), mode MCP + WebUI sans incrustation (`--no-overlay`) et importateurs en une passe pour `claude-mem` / Markdown.

</details>

---

## ⚡ Installation rapide

### Option 1 — Sans terminal (1 message dans n'importe quel chat IA)
Collez ceci dans **Codex**, **Claude Code**, **OpenCode**, **Cursor** ou **AntiGravity** :
```text
Install and configure CrossMem by following https://raw.githubusercontent.com/WiseYaroslav28/crossmem/main/INSTALL.md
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
**Prérequis :** Node.js **`>= 22.5.0`** (utilise `node:sqlite` intégré, zéro module natif C++ et seulement 2 dépendances d'exécution : `@modelcontextprotocol/sdk` et `zod`). Redémarrez votre IDE une fois après l'installation.

---

## 🚦 Algorithme de premier lancement (ce qui marche immédiatement vs configuration IA en 60s)

Pour garantir des attentes 100 % transparentes, CrossMem se sépare nettement en **deux couches** :

| Couche | Clé API / IA requise ? | Ce qui fonctionne |
| :--- | :---: | :--- |
| **Prêt à l'emploi (immédiat)** | **Non (`0` clé)** | Recherche multi-IDE en `<50 ms` (`FTS5 BM25+` + Graphe de relations + vecteurs CPU locaux `EmbeddingGemma 2`), indexation locale **PDF/DOCX/XLSX/Markdown**, Context X-Ray en direct (`%`), Signets locaux de discussion, HUD de quotas `5h/1w` Codex, interface en 12 langues, Wrapped 2026 et Autodiagnostic hors ligne. |
| **Mémoire IA et compactage (configuration 60s)** | **Oui** *(Gemini API gratuite, CLI IDE ou Ollama local)* | **Mémoire de Projet automatique (« Chronicle »)** capturant et injectant les fiches projet, **Consolidation au repos (« Tidy Memory »)**, **Garde-fou proactif anti-contradictions**, **Smart `/compact` interactif** et **Reclassement de précision** en `~0,3 s` (`gemini-decision-2` + repli `gemini-decision-1`). |

### Premier démarrage étape par étape
1. **Lancez l'installateur une fois :** Il détecte automatiquement les IDE installés (`AntiGravity`, `Codex`, `Claude`, `OpenCode`, `Kiro`), écrit les configurations MCP en lecture seule et les hooks (avec sauvegardes), construit l'index SQLite hors ligne initial, démarre le Core Daemon local (`127.0.0.1:39229`) et ouvre l'**Assistant de configuration** lors d'une nouvelle installation.
2. **Choisissez votre mode de fonctionnement dans l'Assistant :**
   - **Mémoire automatique *(Recommandé)* :** Collez une **clé Google Gemini API gratuite** (`0 %` de quota IDE, débloque la mémoire automatique + jusqu'à `20 000 req/jour` gratuites via `gemini-decision-2` + repli `gemini-decision-1` pour le reclassement, le Radar `When2Call` et le garde-fou anti-contradictions en 30 secondes), OU sélectionnez votre **abonnement CLI IDE** détecté (`agy`, `codex`, `claude`, `gemini`), OU connectez **Ollama / LM Studio local** (`>= 8B` recommandé, 100 % hors ligne).
   - **À la demande :** La mémoire n'est jamais injectée automatiquement ; votre agent ne lit les fiches que sur demande explicite via MCP.
   - **Recherche et widgets uniquement (`0` clé) :** Garde actifs la recherche CPU locale `EmbeddingGemma 2` et les widgets de la barre supérieure tout en masquant les alertes de mémoire IA pour ne jamais vous déranger.

![Assistant de premier démarrage CrossMem (fr)](../assets/previews/fr/wizard.webp)
*Étape 1 de l'Assistant en 3 étapes : sélectionnez votre IDE, choisissez votre langue et optez pour Mémoire automatique, À la demande ou Recherche et widgets uniquement.*

3. **Initialisez un projet existant en 1 clic :** Ouvrez **Mémoire du projet** et cliquez sur **« Construire à partir des 5 derniers chats (~20s) »** afin que votre agent hérite immédiatement des décisions passées, ou commencez simplement à discuter et observez les fiches se former automatiquement après chaque réponse.
4. **Pilotez tout depuis un menu épuré :** Ouvrez le **Menu CrossMem** (icône `i` / curseurs dans la barre supérieure de votre IDE ou `http://127.0.0.1:39229`) pour vérifier le statut en direct de la mémoire automatique, gérer les connexions IDE, ajuster les widgets, consulter les Diagnostics ou lancer Wrapped 2026.

![Menu unifié CrossMem (fr)](../assets/previews/fr/menu.webp)
*Le Menu CrossMem repensé : statut de connexion en direct (« Mémoire automatique active »), Boutons et widgets, Langue, Modèles et clés, Recherche et sources, Diagnostics, Mises à jour, Wrapped 2026 et Assistant de configuration.*

<details>
<summary>⚡ Raccourcis de lancement en 1 clic (Codex Desktop, CLI, Claude, OpenCode et WebUI)</summary>

- **Codex Desktop (barre supérieure sans patch sous Windows) :** `install.ps1` crée un raccourci **séparé** **`Codex (CrossMem)`** sur le Bureau et dans le menu Démarrer ; votre raccourci Codex d'origine et les fichiers `WindowsApps` ne sont **jamais modifiés**. Sur macOS, lancez via `crossmem launch codex` (prend en charge `Codex.app` autonome ainsi que `ChatGPT.app`).
- **Codex CLI / Panneau de discussion :** cliquez sur la carte de compétence **`$crossmem`**, exécutez `/prompts:crossmem` ou demandez *"ouvrir CrossMem"*.
- **Claude Code / Desktop :** tapez **`/crossmem`** ou **`/crossmem-chat`**, ou choisissez le prompt MCP `crossmem`.
- **OpenCode Desktop / CLI :** widget natif sur la ligne 2 de la barre supérieure + signets au survol + HUD des limites dans la zone de saisie.
- **Core Daemon partagé et WebUI :** `node ~/.crossmem/app/bin/crossmem.js ui` → `http://127.0.0.1:39229` (ou désactivez complètement les incrustations IDE avec `crossmem config --overlay off`).

</details>

---

## 🔍 1. Recherche multi-IDE (`<50 ms`) et indexation locale de documents

**Pourquoi c'est indispensable :** La recherche intégrée d'un IDE ne voit qu'une seule application, et laisser un agent IA parcourir des transcriptions brutes avec `grep` brûle votre quota d'abonnement et noie votre contexte sous le bruit. CrossMem indexe les discussions, les fiches de Mémoire de Projet et les dossiers locaux **PDF, DOCX, XLSX, HTML, CSV et Markdown / Obsidian** dans SQLite (`~/.crossmem/memory.db`) et renvoie des résultats propres et expurgés des secrets en **`<50 ms`**. Son **`SKILL.md` Narrow-First** intégré apprend aux agents à chercher dans l'ordre : **ce chat → ce projet → les IDE externes sélectionnés**.

![Recherche CrossMem sur 5 IDE et documents locaux (fr)](../assets/previews/fr/search.webp)
*Recherche en `<50 ms` couvrant les fiches mémoire, les tours de chat multi-IDE (`AntiGravity · Codex · Claude · OpenCode · Kiro`) et les fichiers locaux `PDF / DOCX / Markdown` avec filtres de portée, d'interlocuteur et de source.*

### 4 couches de recherche combinables
- **Couche 1 — SQLite `FTS5 BM25+` (`0` clé, instantané) :** Correspondance morphologique par mots-clés sur toutes les conversations, fiches et documents indexés.
- **Couche 2 — Graphe de relations (`~3 ms`, `0` clé) :** Relie les chats ayant modifié les mêmes fichiers, touché les mêmes symboles ou s'étant cités mutuellement.
- **Couche 3 — Vecteurs sémantiques IA partagés (1 index PC via le courtier ONNX) :** Trouve les idées par le sens et les synonymes (par ex. `"email"` trouve `"courriel"` / `"mail"`) sans pics de RAM en double :
  - **100 % CPU hors ligne (par défaut) :** `EmbeddingGemma 2` (`~180 Mo` `q4`, `768d`, contexte `8K`, préparé automatiquement) ou `BGE-M3 568M` (`~545 Mo` `q8`, `1 024d`).
  - **100 % GPU hors ligne :** `Ollama` (`bge-m3`, `qwen3-embedding`, `nomic-embed-text`, `mxbai-embed-large`).
  - **API Cloud :** `Gemini API` (`gemini-embedding-001`, `768d`).
- **Couche 4 — Reclassement de précision (Top-24 Boost) :** Réordonne les 24 meilleurs candidats via **`gemini-decision-2` gratuit (`~0,3 s`, `0` token de sortie, repli automatique vers `gemini-decision-1`)**, **`Ollama` hors ligne** ou un **LLM par API** rapide — sans jamais consommer les quotas CLI `5h/1w`.

---

## 🧠 2. Mémoire de Projet « Chronicle », consolidation au repos et branches de chat

**Pourquoi c'est indispensable :** Les nouveaux chats oublient les règles d'architecture de la veille, tandis que les fils interminables enfouissent les contraintes critiques sous des milliers de lignes de sorties d'outils. **Chronicle** conserve des fiches de connaissances vivantes et versionnées sur **3 plans économes en tokens** :
- **`Focus`** — faits complets L3, contraintes, justifications et chemins de fichiers transmis clairement à l'agent.
- **`Background`** — résumé compact en 1–2 lignes pour le contexte périphérique.
- **`Later` & `Archive`** — titre seul (`~0` token) ou `0` token, **ramenés automatiquement à la surface juste avant votre tour** dès que vous réévoquez un ancien sujet.

Les hooks différentiels (`PreInvocation` + `Stop`) injectent **0 token supplémentaire** lors des tours inchangés et mettent à jour les fiches en arrière-plan après la réponse finale.

![Mémoire de Projet Chronicle de CrossMem (fr)](../assets/previews/fr/memory.webp)
*Mémoire de Projet repensée : statut en direct « Mémoire automatique », aperçu « Ce que voit l'IA », bascule `Projet / Ce chat`, compteurs de plans `Focus / Background / Later / Archive`, filtre 5 IDE, règles épinglées et « Fusionner la branche ».*

### Conçu pour la vraie ingénierie multi-projet et multi-IDE
- **Entités natives de projet par IDE et isolation stricte des chats autonomes :** Lit les vrais identifiants de projet dans `AntiGravity`, `Codex`, `Claude`, `OpenCode` et `Kiro` (gérant les projets sans dossier, multi-dossiers et à dossiers partagés). Les chats sans projet restent strictement isolés (`🔒 Chat autonome`) tant que vous ne les liez pas explicitement.
- **Consolidation au repos (« Tidy Memory ») avec Annulation en 1 clic :** Prévisualise et nettoie la mémoire en toute sécurité (archive les plans terminés, fusionne les fiches en double, resserre les résumés verbeux et signale les `linked_files` absents du disque) manuellement ou automatiquement pendant les périodes d'inactivité, sans toucher aux quotas CLI d'abonnement.
- **Garde-fou proactif anti-contradictions :** Utilise `gemini-decision-2` (`~98–99 %` de précision, repli automatique vers `gemini-decision-1`) pour prévenir lorsqu'une nouvelle décision contredit une règle épinglée ou répète une piste ayant déjà échoué.
- **Branches privées de chat et `↗ Fusionner la branche` :** Expérimentez dans une **Branche de chat** privée sans polluer la mémoire partagée ; le moment venu, arbitrez les conflits fiche par fiche (`Remplacer`, `Garder les deux`, `Garder le projet`, `Ignorer`) avec historique complet des révisions.
- **Miroir Git / Obsidian optionnel :** Reflète automatiquement les fiches en Markdown propre (`cards/*.md` + `_kb-index.md` avec `[[wikilinks]]`, `crossmem kb mirror --target .crossmem-kb --auto on`) sans jamais écraser vos notes manuscrites.

---

## ✂️ 3. Smart `/compact` interactif et Context X-Ray en direct

**Pourquoi c'est indispensable :** Le compactage intégré des IDE est une boîte noire aveugle qui supprime souvent exactement le détail du bug, le chemin de fichier ou la règle dont vous avez encore besoin.
- **Context X-Ray en direct :** Une jauge toujours visible (`42 %`) dans la barre supérieure affiche le taux de remplissage et la répartition par catégorie (`Base / Chat / Outils / Médias`) avant le déclenchement de l'auto-compactage.
- **Tri interactif de thèses (`/smartcompact`) et justification (`i`) :** Extrait des thèses atomiques **ainsi que des descriptions média `L0` paresseuses** (captures d'écran, PDF et audio dédupliqués par SHA-256), affiche un **badge de justification `i`** expliquant *pourquoi* chaque élément est recommandé en `Keep / Brief / Drop` (avec retour en 1 clic **« Recommandation incorrecte »**) et prévisualise en direct l'économie de tokens (**`75–89 %`** de réduction).
- **Transfert ou compactage en 1 clic :** Démarrez une nouvelle session avec votre note de transfert structurée, ou envoyez proprement la commande concise `/compact` (les transferts Codex trop volumineux sont déversés sans risque dans `<workspace>/.crossmem/compact-handoff.md`, automatiquement ignoré dans `.git/info/exclude`).

![Smart Compact interactif de CrossMem (fr)](../assets/previews/fr/compact.webp)
*Smart `/compact` interactif : jauge en direct `84.2k → 14.2k (≈−83 %)`, modèle actif routé, étiquettes colorées `Decision / Rule / Active / Noise`, boutons `Keep / Brief / Drop` par sujet et transfert en 1 clic.*

---

## 🤖 4. Centre de modèles et 4 préréglages prêts à l'emploi

Ouvrez **Modèles et clés** pour combiner les moteurs par IDE ou sur les 5 IDE à la fois, activer ou désactiver des modules d'arrière-plan par profil IDE, ou passer n'importe quelle tâche individuelle sur **`Désactivé`** (`Off`, 12 langues). Toutes les clés API restent strictement locales (droits `0600` dans `~/.crossmem/providers.json`).

![Centre de modèles et clés CrossMem (fr)](../assets/previews/fr/models.webp)
*Centre de modèles et clés : bascule « Paramètres partagés pour tous les IDE / Uniquement Codex », cascade automatique Gemini API gratuite, serveur GPU local Ollama et pool CLI d'abonnement multiplexé à chaud (`agy`, `codex`, `claude`, `gemini`).*

| Préréglage | Ce que vous connectez | Quota IDE utilisé | Ce que vous obtenez |
| :--- | :--- | :---: | :--- |
| **1. Hors ligne sans clé** *(Par défaut)* | Rien | `0 %` | Recherche `<50 ms` FTS5 + Graphe + CPU `EmbeddingGemma 2`, indexation locale PDF/DOCX/XLSX/Markdown, Context X-Ray, Signets, interface en 12 langues. |
| **2. Cloud gratuit (`0 %` quota IDE)** | Clé(s) gratuite(s) Google Gemini API | **`0 %`** | Tout ce qui précède + Mémoire de Projet Chronicle, Tidy Memory, Garde-fou anti-contradictions, Smart `/compact`, reclassement `gemini-decision-2` en `~0,3 s` (jusqu'à `20 000 req/jour` avec repli `gemini-decision-1`), battement SSE en direct et rotation multi-clés. |
| **3. PC local 100 % privé** | `Ollama` / `LM Studio` local (`>= 8B`) | `0 %` | Mémoire IA complète, vecteurs sémantiques GPU (`bge-m3` / `qwen3-embedding`), reclassement hors ligne et Smart `/compact` — **0 octet ne quitte votre machine**. |
| **4. Tandem combiné *(Recommandé)*** | `Gemini Decision` gratuit + CLI d'abonnement (`agy`/`codex`/`claude`) ou API (`NVIDIA NIM` / OpenAI / Anthropic) | Minimal | Le radar gratuit de `0,4 s` gère le filtrage et le reclassement ; votre modèle le plus puissant n'intervient que sur les vrais tours d'architecture via un courtier CLI multiplexé à chaud (jusqu'à 8 sessions simultanées). |

---

## 🔖 5. Signets, barre supérieure Codex sans patch, quotas `5h/1w` et diagnostics

- **Signets locaux par chat (`🔖`) :** Marquez n'importe quel prompt ou réponse clé directement dans la conversation pour y revenir en 1 clic (strictement par chat, avec Annulation instantanée).
- **Barre supérieure Codex sans patch et HUD de quotas `5h/1w` :** Barre supérieure fixe identique (`[🔍][📝][🔖][██%][i]`) et barres d'utilisation Codex en direct sur 5 heures / hebdomadaire juste à côté de la zone de saisie, sans jamais patcher les binaires de Codex.
- **Autodiagnostic intégré, vérifications d'authentification et rapports de bugs facultatifs :** Vérifiez les 6 sous-systèmes en direct (daemons, base SQLite, hooks IDE, statut réel d'authentification CLI / Ollama / clé API, vecteurs avec auto-réparation de `vectors.db` en 1 clic, journaux assainis), lancez une **Réparation auto en 1 clic** localement hors ligne, ou envoyez facultativement un rapport doublement expurgé (zéro clé, chemin ou texte de chat) et recevez des réponses anonymes `#reportId` directement dans les Paramètres.
- **12 langues natives d'interface (`100 %` vérifiées en CI) :** Bascule instantanée entre `EN`, `RU`, `UK`, `DE`, `ES`, `FR`, `PT-BR`, `TR`, `ZH-CN`, `ZH-TW`, `JA`, `KO`.

---

## 🖥️ Compatibilité des plateformes et IDE (état réel)

| Cible | Statut | Détails |
| :--- | :---: | :--- |
| **Windows 10 / 11** | ✅ **Vérifié** | Testé au quotidien : Core Daemon, MCP, WebUI, plus barre supérieure sans patch `Codex (CrossMem)` et HUD de quotas `5h/1w`. |
| **macOS** | ✅ **Vérifié et testé en CI** | La CI passe sur `macos-15` (Node 24). Prend en charge `Codex.app` autonome et `ChatGPT.app` via `crossmem launch codex` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10) par [@MrRay57](https://github.com/MrRay57)). |
| **Linux** | ✅ **Testé en CI** | Toute la suite automatisée passe sur `ubuntu-latest` (Node 22 et 24). MCP, CLI, Hooks et WebUI fonctionnent nativement *(l'application Codex Desktop est réservée à Win/macOS)*. |
| **Google AntiGravity 2.0** | ✅ **Principal** | IDs natifs de projet, interface Sidecar, hooks, recherche et prise en charge Remote-SSH `plugin://` MCP App (intégrée dans AntiGravity Features). |
| **OpenAI Codex Desktop et CLI** | ✅ **Principal** | IDs natifs de projet, compétence `$crossmem`, barre supérieure sans patch + HUD de quotas `5h/1w`, signets `.turn-action-controls` et vérification en direct de confiance `hooks/list` à 4 états. |
| **Claude Code / Claude Desktop** | ✅ **Principal** | Parseur de sessions JSONL, serveur MCP (`memory_*`), commandes `/crossmem` + `/crossmem-chat` et hooks `UserPromptSubmit` / `Stop` vérifiés en direct ([PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1) par [@Vldmrkh](https://github.com/Vldmrkh)). |
| **OpenCode Desktop et CLI** | ✅ **Principal** | Parseur SQLite natif `opencode.db`, MCP `opencode.json`, hook de plugin, widget réversible en direct dans la barre supérieure + signets + HUD des limites et **zéro enfermement propriétaire** parmi plus de 75 fournisseurs. |
| **Kiro IDE / CLI** | 🧪 **Bêta** | Parseur incrémental pour `~/.kiro/sessions/`, liens de sous-agents `workflow-step`, masquage des secrets et configuration MCP et hooks ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2) par [@Vldmrkh](https://github.com/Vldmrkh)). |

---

## 🏗️ Architecture, 9 outils MCP et référence CLI

```mermaid
flowchart LR
  AGY["AntiGravity 2.0\n(lecture seule)"] --> IDX["Parseur incrémental\n(IDs natifs + Masqueur de secrets)"]
  CDX["Codex Desktop / CLI\n(lecture seule)"] --> IDX
  CLD["Claude Code / Desktop\n(lecture seule)"] --> IDX
  OC["OpenCode / Kiro / Docs locaux\n(PDF, DOCX, XLSX, .md)"] --> IDX
  IDX --> DB[("~/.crossmem/memory.db\nSQLite WAL · FTS5 · Graphe · Chronicle · Média")]
  DB --> MCP["9 outils MCP explicites + UI SEP-1865\n(isolation stricte d'hôte IDE)"]
  DB --> WEB["UI unifiée 1-en-1 et Courtier ONNX\nBarre Codex · MCP App · Sidecar · 127.0.0.1:39229"]
  DB --> HOOK["Hooks différentiels PreInvocation et Stop\n(0 token sur les tours inchangés)"]
  LLM["IA optionnelle\nGemini SSE · Pool CLI à chaud · Ollama · NVIDIA NIM · OpenAI · Claude"] -. optionnel .-> DB
```

<details>
<summary>🛠️ 9 outils MCP, référence CLI et configuration MCP manuelle</summary>

| Outil MCP | Rôle |
| :--- | :--- |
| `memory_app_open` | Ouvre l'interface native 1-en-1 CrossMem MCP App (`ui://crossmem/dashboard.html`) strictement liée à votre IDE et votre chat actuels |
| `memory_search` | Recherche multi-IDE en `<50 ms` (`sources`, `excludeSources`, `scope: project\|linked\|all`, `sessionUid`, `since`, `minScore`) |
| `memory_read_turns` | Lit les tours exacts du dialogue avec un budget total strict `maxChars` (`12 000` caractères par défaut) |
| `memory_related` | Graphe de relations IDF multi-IDE (fichiers/symboles/citations partagés) + chats actifs en parallèle |
| `memory_showcase` | Vitrine Chronicle à 3 plans (`compact \| balanced \| deep`) ou fiche unique L3 sans perte `focusItemId` |
| `memory_save` | Crée, enrichit, met à jour l'état, `supersedesTopicId`, `pin` ou `undo` d'une fiche Chronicle versionnée |
| `memory_media` | Index multimodal paresseux (`search`, `get_l1`, `register`) pour captures d'écran, PDF, audio et documents |
| `memory_pipeline` | Lot JSON strictement déclaratif (`search → related → read_turns → filter → project_fields`, **0 `eval`**) |
| `memory_status` | Statistiques d'index par IDE, applications Bureau détectées, statut des fournisseurs (zéro secret) et `reindex` |

```bash
node ~/.crossmem/app/bin/crossmem.js                 # Démarrer le serveur MCP stdio
node ~/.crossmem/app/bin/crossmem.js ui              # Ouvrir la Web UI locale sur http://127.0.0.1:39229
node ~/.crossmem/app/bin/crossmem.js wizard          # Rouvrir l'Assistant de configuration 60s
node ~/.crossmem/app/bin/crossmem.js setup --dry-run # Prévisualiser les changements MCP et SKILL.md
node ~/.crossmem/app/bin/crossmem.js setup           # Configurer automatiquement les IDE installés (avec sauvegarde)
node ~/.crossmem/app/bin/crossmem.js index           # Indexation locale incrémentale de tous les IDE et docs
node ~/.crossmem/app/bin/crossmem.js status          # Statistiques BDD, IDE détectés et résumé des fournisseurs
node ~/.crossmem/app/bin/crossmem.js search "query" --scope all
node ~/.crossmem/app/bin/crossmem.js kb add --dir ~/notes
node ~/.crossmem/app/bin/crossmem.js import --from claude-mem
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

- **Localhost uniquement :** La WebUI et le Core Daemon écoutent strictement sur `127.0.0.1` avec Content-Security-Policy et vérifications CSRF inter-origines.
- **Aucune télémétrie, aucune base cloud :** tout reste dans `~/.crossmem/` (clés API dans `providers.json` en `0600`, jamais renvoyées en réponse).
- **Masqueur de secrets intégré :** masque `AIza...`, `sk-...`, `ghp_...`, identifiants dans les URL, clés privées et charges `base64` volumineuses.
- **Zéro primitive d'exécution de code :** pas d'`eval`, `new Function`, `node:vm` ni `shell: true`.
- **CI vérifiée :** `610+` tests unitaires automatisés + 6 suites E2E Playwright sous Chromium headless + audit de fuites de ressources sur **Linux, Windows et macOS** (Node 22 et 24).

---

## 🤝 Contributeurs et communauté

CrossMem grandit grâce aux ingénieurs qui l'utilisent au quotidien, soumettent des PR et partagent des diagnostics précis :

- **[@Vldmrkh](https://github.com/Vldmrkh)** — premier contributeur externe de code sur CrossMem : a corrigé le hook `Stop` de Claude Code (`session_id`, [PR #1](https://github.com/WiseYaroslav28/crossmem/pull/1)), conçu le parseur incrémental de **Kiro IDE** ([PR #2](https://github.com/WiseYaroslav28/crossmem/pull/2)) et impulsé la recherche sémantique de fiches + Radar GPU Ollama ([Issue #8](https://github.com/WiseYaroslav28/crossmem/issues/8)).
- **Arseniy ([@MrRay57](https://github.com/MrRay57))** — détection de Codex Desktop pour macOS dans `ChatGPT.app` ([PR #10](https://github.com/WiseYaroslav28/crossmem/pull/10)), palette native du thème AntiGravity et raccourcis macOS `⌘⇧F` ([Features PR #30](https://github.com/WiseYaroslav28/antigravity-features-v2/pull/30)) et idée de Wrapped 2026.
- **[@DiMaSta16](https://github.com/DiMaSta16)** — a identifié la cause racine du filtrage loopback de `remoteWindowSecurity.js` sous Remote-SSH dans AntiGravity 2.40+ ([Features #20](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/20)).
- **Idées de la communauté et diagnostics terrain :** `@KvantMiloserdiya` (OpenCode et zéro enfermement fournisseur), `ArkadiyShuvaev` (dossiers `.md` / Obsidian et miroir `_kb-index.md`), `Rub_paul` (mode MCP + Web UI sans incrustation), `Kernell` (importateur `claude-mem`), `Del137` (test terrain OpenCode + Basalt, `crossmem mcp` et `--no-patch`), `@Soodoqie` ([Features #22](https://github.com/WiseYaroslav28/antigravity-features-v2/issues/22)) et `Varim` (épinglage local `OpenAI / Ollama` par tâche et routage Radar hors ligne) et `Nilesh Sharma` (budget `maxChars` de lecture des tours).

Les Pull Requests et nouveaux parseurs d'IDE sont toujours les bienvenus !

---

## 💜 Soutenir et faire un don

Si **CrossMem** vous fait gagner du temps chaque jour dans AntiGravity, Codex, Claude, OpenCode et Kiro, laissez une ⭐ **GitHub Star** au dépôt ou soutenez le développement :

[![Donate via Tribute Web](https://img.shields.io/badge/💳_Bank_Cards_(Global_%26_CIS)-Tribute_Web-a855f7?style=for-the-badge)](https://web.tribute.tg/d/Wiv)
[![Donate via Telegram](https://img.shields.io/badge/✈️_Telegram_Tribute-Stars_%26_Cards-2CA5E0?style=for-the-badge)](https://t.me/tribute/app?startapp=dWiv)

- **💳 Cartes bancaires (Web) :** [https://web.tribute.tg/d/Wiv](https://web.tribute.tg/d/Wiv)
- **✈️ Telegram (Cartes et Telegram Stars) :** [https://t.me/tribute/app?startapp=dWiv](https://t.me/tribute/app?startapp=dWiv)
- **💎 Crypto (Ethereum `ETH` / `ERC-20` `USDT`, `USDC`) :** `0x729D819802EF2B8Eaab8eE7F0431fE1d288E6688`

## 📄 Licence

MIT — Yaroslav Wise ([@WiseYaroslav28](https://github.com/WiseYaroslav28))
