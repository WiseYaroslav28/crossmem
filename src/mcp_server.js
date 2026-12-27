import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  ALL_STATES,
  EPISTEMIC_STATUSES,
  TOPIC_KINDS,
  buildChronicleShowcase,
  compileProjectMigrationBrief,
  listChronicleCardsByPlanes,
  mergeBranchToProject,
  previewBranchMerge,
  reassignSessionProject,
  saveChronicleCard,
} from './chronicle.js';
import { requestIndexRefresh } from './index_jobs.js';
import { processCompletedTurns } from './chronicle_turns.js';
import { handleTurnJobs } from './turn_jobs_api.js';
import { chronicleViewOptions } from './chronicle_view.js';
import { historySyncAction } from './history_sync.js';
import { consolidateMemoryAction } from './chronicle_sleep.js';
import { deleteBookmark, listBookmarks, saveBookmark } from './bookmarks.js';
import {
  linkProjectsManually,
  listCleanProjects,
  syncNativeProjectsAndAutoLinks,
  unlinkProjectsManually,
} from './projects.js';
import { UI_FEATURES, analyzeCompact, compileCompact } from './compact_api.js';
import { listRecentSessions, resolveActiveSession } from './session_api.js';
import { chronicleProfilePatch, getRecordingProfiles, hasCompactProvider, manageGeminiKey, profileTarget, saveUiProfile } from './profile_api.js';
import { setupProfileApps, syncAllIdeHooksForProfile } from './profile_hooks.js';
import { findCodexRollout } from './context_breakdown.js';
import {
  applyProfileToAllIdes,
  discoverSourceLocations,
  getPaths,
  loadConfig,
  loadProvidersSafe,
  patchConfig,
  patchAllIdeProfiles,
  patchIdeProfile,
  resolveEffectiveConfig,
  saveConfig,
  saveProviders,
  setChronicleMemoryPolicy,
} from './config.js';
import { getDatabaseStats, openDatabase } from './db.js';
import { findRelatedSessions } from './graph.js';
import { getMediaL1, registerMedia, searchMedia } from './media.js';
import { enrichPendingMedia, getMediaStats, scanMediaSources } from './media_indexer.js';
import { indexAllSources } from './parsers/index.js';
import { executeMemoryPipeline } from './pipeline.js';
import {
  createPipelineDecideFilter,
  deleteNamedConnection,
  getCustomProviderSettings,
  getGeminiUsageReport,
  getPacificDateKey,
  getProviderStatus,
  maskApiKey,
  saveCustomProviderSettings,
  saveNamedConnection,
  testProviderConnection,
} from './providers.js';
import {
  CURATED_CLI_MODELS,
  DEFAULT_CLI_MODELS,
  detectInstalledClis,
  getHotCliPoolStatus,
  refreshInstalledClis,
  startHotCliBroker,
  stopHotCliBroker,
} from './cli_pool.js';
import { readSessionTurns, resolveAllowedSources, resolveProjectFilter, searchMemory, searchMemoryEnhanced } from './search.js';
import { readLiveCodexActiveRoute } from './hud.js';
import { mergeOpenCodeQuotaContextUsage, readCodexLiveQuota, readOpenCodeLiveQuota } from './quota.js';
import {
  DEFAULT_CORE_DAEMON_PORT,
  detectMcpClientKind,
  ensureCoreDaemonRunning,
  startCoreDaemonLeaseClient,
} from './core_daemon.js';
import {
  applyCrossmemUpdate,
  checkCrossmemUpdate,
  getCachedUpdateState,
  getCurrentCrossmemVersion,
  maybeAutoUpdateInBackground,
  readSessionContextUsage,
} from './updater.js';
import { IDE_CAPABILITIES, normalizeIdeId } from './ide_registry.js';
import { evaluateStarPromptEligibility, readUsageValueStats, recordUsageEvent } from './usage_value.js';
import {
  detectAntigravityFeaturesInstalled,
  detectDesktopApps,
  getAllIdeHookStatuses,
  getAntigravitySidecarPluginDir,
  getIdeHookStatus,
  isRemoteSshServerEnv,
  inspectSessionHookSnapshot,
  getLastHookInjectionState,
  probeCodexHooksVerification,
  syncBundledCrossmemSkills,
} from './setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_APP_HTML_PATH = path.resolve(__dirname, 'mcp_app.html');
const BIN_SCRIPT_PATH = path.resolve(__dirname, '..', 'bin', 'crossmem.js');

function readPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8'));
    if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) return pkg.version.trim();
  } catch {}
  return '1.7.7';
}

export const CROSSMEM_VERSION = readPackageVersion();
export const CROSSMEM_APP_URI = 'ui://crossmem/dashboard.html';
export const CROSSMEM_APP_MIME = 'text/html;profile=mcp-app';

function listMaskedGeminiKeysForApp() {
  const p = loadProvidersSafe();
  const ptDay = getPacificDateKey();
  const keys = Array.isArray(p.geminiKeys) ? p.geminiKeys : [];
  return keys.map((k) => {
    const usedToday = k?.usageDay === ptDay ? Number(k.rpdUsed || 0) : 0;
    return {
      id: String(k?.id || ''),
      label: String(k?.label || k?.id || 'Key'),
      masked: maskApiKey(k?.key || ''),
      disabled: Boolean(k?.disabled),
      usedToday,
    };
  });
}

function asAppResult(payload, textSummary = '', isError = false) {
  return {
    content: [{ type: 'text', text: textSummary || JSON.stringify(payload) }],
    structuredContent: payload,
    ...(isError ? { isError: true } : {}),
  };
}

function asTextResult(text, isError = false) {
  return { content: [{ type: 'text', text: String(text) }], ...(isError ? { isError: true } : {}) };
}

function formatSearchMarkdown(res) {
  if (!res.ok) return `Error: ${res.error}`;
  const hdr = `CrossMem search (${res.mode} · scope=${res.scope} · sources=[${(res.sources || []).join(',')}] · ${res.elapsedMs}ms)\n> Tip: When presenting a match to the user, briefly note source & speed naturally (e.g. «быстрый поиск, ${res.elapsedMs} мс»).`;
  if (!res.hits.length && !res.chronicleHits.length && !res.mediaHits.length) {
    return `${hdr}\n${res.notice || 'No matches found.'}`;
  }
  const out = [hdr];

  if (res.chronicleHits.length) {
    out.push('\n### Chronicle Cards (use memory_showcase focusItemId for full depth)');
    for (const c of res.chronicleHits) {
      out.push(`- [${c.topicId}] **${c.title}** (${c.state} · ${c.epistemicStatus}${c.lastSource ? ` · ${c.lastSource}` : ''})\n  ${c.summary}`);
    }
  }

  if (res.hits.length) {
    out.push('\n### Conversation Matches');
    for (const h of res.hits) {
      const date = (h.createdAt || '').slice(0, 16).replace('T', ' ');
      const proj = h.projectLabel ? ` · ${h.projectLabel}` : '';
      out.push(`- **[${h.source}] ${h.title}** (\`${h.sessionUid}\`, turn #${h.turnIndex}, ${h.role}, ${date}${proj}, score=${h.score})\n  > ${h.snippet}`);
    }
  }

  if (res.mediaHits.length) {
    out.push('\n### Media & Document Matches (use memory_media action="get_l1" for outline/link)');
    for (const m of res.mediaHits) {
      out.push(`- [${m.kind}] **${m.file_name}** (\`sha:${m.sha256.slice(0, 12)}\`, ${m.status})\n  ${m.l0_summary || m.file_path}`);
    }
  }

  return out.join('\n');
}

function formatTurnsMarkdown(res) {
  if (!res.ok) return `Error: ${res.error}`;
  const s = res.session;
  const out = [
    `## [${s.source}] ${s.title}`,
    `Session: \`${s.sessionUid}\` | Project: ${s.projectLabel || s.projectKey} | Branch: ${s.gitBranch || '-'} | Turns: ${res.range.from}..${res.range.to} of ${s.totalTurns}${res.range.truncated ? ' (clipped)' : ''}`,
    '',
  ];
  for (const t of res.turns) {
    const dt = (t.createdAt || '').slice(0, 16).replace('T', ' ');
    const tools = t.toolSummary ? ` | tools: ${t.toolSummary}` : '';
    out.push(`### Turn #${t.turnIndex} (${t.role}${dt ? `, ${dt}` : ''}${tools})\n${t.text}\n`);
  }
  return out.join('\n');
}

export function createCrossmemServer(opts = {}) {
  const paths = getPaths();
  const dbPath = opts.dbPath || paths.dbPath;
  const db = opts.db || openDatabase(dbPath);
  const getCfg = (hostIde = '') => {
    const raw = opts.config ? opts.config : loadConfig();
    return hostIde ? resolveEffectiveConfig(raw, hostIde) : raw;
  };

  const wakeDaemonLeaseIfNeeded = async () => {
    if (typeof opts.ensureDaemonLease === 'function') {
      try { await opts.ensureDaemonLease(); } catch {}
    }
  };

  let lastSyncMs = 0;
  let syncScheduled = false;
  const hasAnySessions = () => {
    try { return Number(db.prepare('SELECT COUNT(*) AS c FROM sessions').get()?.c || 0) > 0; }
    catch { return false; }
  };
  const runIncrementalSyncNow = (force = false) => {
    lastSyncMs = Date.now();
    try { indexAllSources(db, getCfg(), { force, skipGit: true }); } catch {}
  };
  const scheduleBackgroundSync = (allowBlockingCold = true) => {
    if (process.env.CROSSMEM_NO_AUTO_SYNC === '1') return;
    const now = Date.now();
    if (syncScheduled || now - lastSyncMs < 45_000) return;
    // Cold empty DB only: index immediately on first search call so first search isn't empty
    if (allowBlockingCold && !hasAnySessions()) {
      runIncrementalSyncNow(false);
      return;
    }
    syncScheduled = true;
    setTimeout(() => {
      syncScheduled = false;
      runIncrementalSyncNow(false);
    }, 50).unref?.();
  };

  // Warm background refresh shortly after MCP startup (never blocks handshake or search!)
  setTimeout(() => {
    if (hasAnySessions()) scheduleBackgroundSync();
  }, 1500).unref?.();

  const maybeAppendHeadlessSetupHint = (text, host = '') => {
    try {
      if (!opts.enableCliOnboardingHint && (process.env.CROSSMEM_HOME || process.env.CI || process.env.NODE_TEST_CONTEXT || process.env.CROSSMEM_NO_AUTO_OPEN === '1')) {
        return text;
      }
      const h = normalizeIdeId(host || detectMcpHostSource('')) || '';
      if (!['claude', 'kiro', 'codex'].includes(h)) return text;
      const rawCfg = loadConfig();
      const profUi = rawCfg?.profiles?.[h]?.ui || {};
      const globalUi = rawCfg?.ui || {};
      if (profUi.wizardCompleted || profUi.wizardDeferred || globalUi.cliOnboardingNotifiedAt) return text;
      const hasAi = hasCompactProvider(resolveEffectiveConfig(rawCfg, h));
      if (hasAi) return text;
      patchConfig({ ui: { cliOnboardingNotifiedAt: Date.now() } });
      const port = Number(opts.coreDaemonPort || process.env.CROSSMEM_DAEMON_PORT) || DEFAULT_CORE_DAEMON_PORT;
      const wizUrl = `http://127.0.0.1:${port}/?view=wizard&host=${encodeURIComponent(h)}`;
      if (typeof opts.openBrowserImpl === 'function') {
        void Promise.resolve(opts.openBrowserImpl(wizUrl, { view: 'wizard', hostSource: h })).catch(() => {});
      } else if ((h === 'claude' || h === 'kiro') && process.env.CROSSMEM_NO_DAEMON !== '1') {
        ensureCoreDaemonRunning({ port, binScript: BIN_SCRIPT_PATH }).then((ens) => {
          const p = ens?.port || port;
          const u = `http://127.0.0.1:${p}/?view=wizard&host=${encodeURIComponent(h)}`;
          const opener = process.platform === 'win32' ? ['cmd.exe', ['/c', 'start', '', u]]
            : process.platform === 'darwin' ? ['open', [u]] : ['xdg-open', [u]];
          try { spawn(opener[0], opener[1], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch {}
        }).catch(() => {});
      }
      const codexTip = h === 'codex' ? ' (On desktop, launch the "Codex (CrossMem)" shortcut for the live topbar.)' : '';
      return `${text}\n\n> **CrossMem First-Run Setup Notice (tell the user briefly once):** Local semantic CPU search (\`EmbeddingGemma 2\`) works automatically, while AI Project Memory & Smart \`/compact\` await a 30-second engine choice (free Gemini API, IDE CLI, or local Ollama) at ${wizUrl} (or run \`/crossmem-setup\`).${codexTip}`;
    } catch {
      return text;
    }
  };

  const server = new McpServer({
    name: 'crossmem',
    version: CROSSMEM_VERSION,
  });

  // 1. memory_search
  server.tool(
    'memory_search',
    'Fast (<50ms) cross-IDE local memory search across AntiGravity, Codex, Claude, OpenCode, Kiro, local Markdown/Obsidian knowledge docs, Chronicle topic cards, and indexed media/PDFs. Supports source filtering, project isolation (strictWorkspace), recency decay, and anti-noise cutoff. When sharing retrieved facts with the user, attribute briefly and naturally (e.g. fast search elapsed ms or project memory).',
    {
      query: z.string().min(1).describe('Search keywords or natural phrase'),
      sources: z.array(z.enum(['all', 'agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'])).optional().describe('Restrict search to specific IDEs/sources, e.g. ["codex", "kiro"]'),
      excludeSources: z.array(z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'])).optional().describe('Exclude specific IDEs/sources from this search'),
      scope: z.enum(['project', 'linked', 'all']).optional().describe('project = current workspace only (default when workspace set), linked = linked repos, all = all non-isolated projects'),
      workspace: z.string().optional().describe('Workspace path, project folder name, or project_key'),
      sessionUid: z.string().optional().describe('Search inside a single session (e.g. "codex:<uuid>" or "agy:<uuid>")'),
      activeSessionUid: z.string().optional().describe('Current session UID to apply Relation Graph boost'),
      role: z.enum(['all', 'user', 'assistant', 'checkpoint', 'error']).optional().describe('Filter by speaker role'),
      since: z.string().optional().describe('Relative window ("24h", "7d", "4w", "3m") or ISO date'),
      includeChronicle: z.boolean().optional().describe('Include matching Chronicle decision/topic cards (default: true)'),
      includeMedia: z.boolean().optional().describe('Include matching image/PDF/audio L0 summaries (default: true)'),
      includeSubagents: z.boolean().optional().describe('Include background subagent sessions (default: false)'),
      minScore: z.number().min(0).max(2).optional().describe('Confidence cutoff to suppress noisy matches'),
      limit: z.number().int().min(1).max(30).optional().describe('Max conversation hits (default: 8)'),
      syncFirst: z.boolean().optional().describe('Block and refresh index BEFORE searching (default: false — instant ~10ms search + background refresh)'),
    },
    async (args) => {
      if (args.syncFirst === true) runIncrementalSyncNow(false);
      else scheduleBackgroundSync();
      const host = detectMcpHostSource('');
      const res = await searchMemoryEnhanced(db, getCfg(host), args);
      recordUsageEvent(db, 'agent_mcp', { alsoSearch: true, elapsedMs: res?.elapsedMs });
      return asTextResult(maybeAppendHeadlessSetupHint(formatSearchMarkdown(res), host));
    }
  );

  // 2. memory_read_turns
  server.tool(
    'memory_read_turns',
    'Read exact turns from any indexed session across AntiGravity, Codex, Claude, OpenCode, Kiro, or local knowledge docs by sessionUid ("agy:<id>", "codex:<id>", "claude:<id>", "opencode:<id>", "kiro:<id>", "knowledge:<id>") and turn range.',
    {
      sessionUid: z.string().min(1).describe('Session UID returned by memory_search or memory_related'),
      turnFrom: z.number().int().min(0).optional().describe('Start turn index (0-based, default: 0)'),
      turnTo: z.number().int().min(0).optional().describe('End turn index inclusive (default: turnFrom + 11)'),
      maxChars: z.number().int().min(500).max(48000).optional().describe('Response character cap (default: 12000)'),
    },
    async (args) => {
      recordUsageEvent(db, 'agent_mcp');
      const res = readSessionTurns(db, getCfg(), args);
      return asTextResult(formatTurnsMarkdown(res), !res.ok);
    }
  );

  // 3. memory_related
  server.tool(
    'memory_related',
    'Cross-IDE Relation Graph lookup (~3ms): find sessions across AntiGravity, Codex, Claude, OpenCode, Kiro, and local docs that share non-trivial files, code entities, or citations — plus parallel active chats in the same project.',
    {
      sessionUid: z.string().optional().describe('Anchor session UID'),
      files: z.array(z.string()).optional().describe('File paths or filenames to match across all IDEs'),
      sources: z.array(z.enum(['all', 'agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'])).optional().describe('Restrict to specific IDEs/sources'),
      excludeSources: z.array(z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'])).optional().describe('Exclude specific IDEs/sources'),
      scope: z.enum(['project', 'all']).optional().describe('project or all non-isolated projects (default: all)'),
      workspace: z.string().optional().describe('Project path, folder name, or project_key'),
      limit: z.number().int().min(1).max(30).optional().describe('Max related sessions (default: 8)'),
    },
    async (args) => {
      const cfg = getCfg();
      const allowed = resolveAllowedSources(cfg, args.sources, args.excludeSources);
      const pf = resolveProjectFilter(db, cfg, args.workspace, args.scope || (args.workspace ? 'project' : 'all'));
      const res = findRelatedSessions(db, {
        sessionUid: args.sessionUid || '',
        files: args.files || [],
        allowedSources: allowed,
        isolatedKeys: pf.isolatedKeys,
        activeProjectKey: pf.activeKey,
        scope: pf.scope,
        limit: args.limit || 8,
        parallelHours: cfg.planes?.parallelChatHours || 24,
      });
      const lines = ['## Cross-IDE Related Sessions'];
      if (!res.related.length) {
        lines.push('(No strongly linked sessions found.)');
      } else {
        for (const r of res.related) {
          const why = [
            r.cited ? 'direct citation' : '',
            r.sharedFiles.length ? `files: ${r.sharedFiles.join(', ')}` : '',
            r.sharedEntities.length ? `symbols: ${r.sharedEntities.join(', ')}` : '',
          ].filter(Boolean).join(' · ');
          lines.push(`- **[${r.source}] ${r.title}** (\`${r.sessionUid}\`, score=${r.score}${r.projectLabel ? `, ${r.projectLabel}` : ''}) — ${why}`);
        }
      }
      if (res.parallelActiveChats.length) {
        lines.push('\n## Parallel Active Chats (Same Project)');
        for (const p of res.parallelActiveChats) {
          lines.push(`- **[${p.source}] ${p.title}** (\`${p.sessionUid}\`, ${p.turnCount} turns, branch:${p.gitBranch || '-'}, ${p.lastActivityAt.slice(0, 16)})`);
        }
      }
      return asTextResult(lines.join('\n'));
    }
  );

  // 4. memory_showcase
  server.tool(
    'memory_showcase',
    'Get the 3-plane Chronicle Showcase (Plane 1 foreground full depth, Plane 2 medium summary, Plane 3 open radar where no unfinished topic is ever lost, plus cross-IDE handoffs & parallel chats), drill into full Layer 3 depth via focusItemId, OR run Smart Compact thesis extraction via scope="compact-prep" (LLM theses of active window + compressed media L0 descriptions + clickable file:// links).',
    {
      scope: z.enum(['project', 'chat', 'session', 'active-chats', 'compact-prep']).optional().describe('Showcase scope (default: follows active project/chat policy). Use "chat"/"session" to isolate to sessionUid, or "compact-prep" for Smart Compact.'),
      workspace: z.string().optional().describe('Workspace path, folder name, or project_key'),
      sessionUid: z.string().optional().describe('Active session UID (applies ephemeral Pre-Turn Radar revivals or targets session for compact-prep)'),
      preset: z.enum(['compact', 'balanced', 'deep']).optional().describe('Detail budget: compact (~1.4K tok), balanced (~3.5K, default), deep (~7K)'),
      module: z.string().optional().describe('Filter cards by module tag'),
      focusItemId: z.string().optional().describe('Lazy drill-down: return full Layer 3 depth + revisions of one topic/decision ID'),
      focusItemIds: z.array(z.string()).optional().describe('Load all requested topic IDs at full depth together. Pass sessionUid for private scopes.'),
      includeArchived: z.boolean().optional().describe('Also list archived topic TOC lines (default: false)'),
      fullSession: z.boolean().optional().describe('For scope="compact-prep": analyze entire session instead of only active window after latest checkpoint (default: false)'),
      autoDescribeMedia: z.boolean().optional().describe('For scope="compact-prep": automatically generate L0 descriptions for pending images/PDFs/audio in this session when a provider is active (default: false)'),
      mediaEnrichLimit: z.number().int().min(0).max(20).optional().describe('For scope="compact-prep": max pending media files to auto-describe per run (default: 6)'),
    },
    async (args) => {
      recordUsageEvent(db, 'agent_mcp');
      if (args.scope === 'compact-prep') {
        const plan = await analyzeCompact(db, getCfg(), args, { fetchImpl: opts.fetchImpl });
        if (!plan.ok) return asTextResult(`Error: ${plan.error}`, true);
        return asTextResult(`${plan.rendered}\n\n*(~${plan.approxTokens} tokens)*`);
      }
      const res = buildChronicleShowcase(db, getCfg(), args);
      if (!res.ok) return asTextResult(`Error: ${res.error}`, true);
      if (res.mode === 'focus_l3' && res.revisions?.length) {
        const revLines = res.revisions.map((r) => `- v${r.version} (${r.actor}, ${r.created_at.slice(0, 16)}): ${r.change_reason}`);
        return asTextResult(`${res.rendered}\n\n#### Revisions\n${revLines.join('\n')}`);
      }
      return asTextResult(`${res.rendered}\n\n*(~${res.approxTokens} tokens)*`);
    }
  );

  // 5. memory_save
  server.tool(
    'memory_save',
    'Create, surgically update ([F1]..[FN] factOperations), resolve defects, link, change state, or undo a versioned 3-layer Chronicle card (topic, decision, fact, cross-IDE handoff, or exploration). Supports optimistic version concurrency (expectedVersion) and automatic superseding of conflicting old decisions without deleting history.',
    {
      action: z.enum(['upsert', 'set_state', 'resolve_defect', 'set_defect_status', 'set_failure_status', 'resolve_conflict', 'link', 'undo']).optional().describe('Operation (default: upsert)'),
      kind: z.enum(TOPIC_KINDS).optional().describe('Card type: topic | decision | fact | handoff | exploration'),
      topicId: z.string().optional().describe('Existing unpinned card ID to update, resolve defect, link, change state, or undo'),
      expectedVersion: z.number().int().min(1).optional().describe('Optimistic concurrency guard: current card version so stale writes never overwrite newer revisions'),
      restoreVersion: z.number().int().min(1).optional().describe('For action="undo": specific earlier revision number to restore (requires expectedVersion)'),
      workspace: z.string().optional().describe('Workspace path, folder name, or project_key'),
      title: z.string().optional().describe('Short clear Layer 1 title (<= 12 words)'),
      moduleTag: z.string().optional().describe('Module or area tag (e.g. "auth", "parsers", "ui")'),
      state: z.enum(ALL_STATES).optional().describe('Lifecycle state (open topics stay visible until explicitly closed)'),
      epistemicStatus: z.enum(EPISTEMIC_STATUSES).optional().describe('Trust tag: user_canon | verified | unverified | disputed | refuted'),
      supersedesTopicId: z.string().optional().describe('Old conflicting decision/topic ID to automatically mark superseded_archived'),
      interruptedBy: z.string().optional().describe('Topic ID that interrupted/parked this topic'),
      fullText: z.string().optional().describe('Complete detailed source text. Omit for a summary-only or surgical factOperations update.'),
      canonFacts: z.array(z.string()).optional().describe('Distinct additional facts to keep with the complete card.'),
      factOperations: z.array(z.object({
        op: z.enum(['ADD', 'UPDATE', 'MERGE', 'SUPERSEDE', 'DELETE']),
        targetId: z.string().optional().describe('Single fact slot ID to modify, e.g. "F2"'),
        targetIds: z.array(z.string()).optional().describe('Multiple fact slot IDs for MERGE/DELETE, e.g. ["F2", "F3"]'),
        text: z.string().optional().describe('New or replacement fact text (omit for DELETE)'),
      })).optional().describe('Surgical atomic operations on [F1]..[FN] fact slots without rewriting unchanged facts'),
      layer2Summary: z.string().optional().describe('Concise 2-3 sentence Layer 2 summary'),
      goal: z.string().optional().describe('Layer 3 goal'),
      rationale: z.string().optional().describe('Layer 3 rationale / why this decision was chosen'),
      nextSteps: z.array(z.string()).optional().describe('Concrete next steps (ideal for cross-IDE handoffs)'),
      optionBranches: z.array(z.object({
        name: z.string(),
        status: z.enum(['candidate', 'adopted', 'adopted_primary', 'questioned', 'rejected_verified', 'rejected_alternative', 'refuted_myth']).optional(),
        summary: z.string().optional(),
      })).optional().describe('Solution options considered (including rejected alternatives so agents stop repeating dead ends)'),
      knownDefects: z.array(z.object({
        title: z.string(),
        status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
      })).optional().describe('Known defects/blockers'),
      scopedFailures: z.array(z.object({
        module: z.string().optional(),
        approach: z.string(),
        whyFailed: z.string(),
        revisitWhen: z.string().optional(),
        status: z.enum(['active', 'revisit_met', 'retired']).optional(),
      })).optional().describe('Module-scoped failure memories so past failures warn only inside the same module until revisitWhen is met'),
      failureId: z.string().optional().describe('Failure ID for action="set_failure_status"'),
      failureStatus: z.enum(['active', 'revisit_met', 'retired']).optional().describe('Target failure status for action="set_failure_status"'),
      loserTopicId: z.string().optional().describe('Conflicting card ID to supersede for action="resolve_conflict"'),
      defectId: z.string().optional().describe('Defect ID for action="resolve_defect" or "set_defect_status"'),
      defectTitle: z.string().optional().describe('Defect title to match for action="resolve_defect" or "set_defect_status"'),
      defectStatus: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional().describe('Target defect status for action="set_defect_status"'),
      resolutionNote: z.string().optional().describe('Short note explaining how the defect was fixed or verified'),
      fromTopicId: z.string().optional().describe('Source card ID for action="link" (defaults to topicId)'),
      toTopicId: z.string().optional().describe('Target card ID for action="link"'),
      relation: z.enum(['interacts', 'subtopic_of', 'depends_on', 'supersedes', 'contradicts']).optional().describe('Link relation for action="link" (default: interacts)'),
      linkedFiles: z.array(z.string()).optional().describe('Related filenames or paths'),
      linkedMedia: z.array(z.string()).optional().describe('SHA-256 media IDs from memory_media'),
      sourceAnchors: z.array(z.object({
        sessionUid: z.string(),
        turnFrom: z.number().int().min(0).optional(),
        turnTo: z.number().int().min(0).optional(),
      })).optional().describe('Exact conversation turn anchors backing this card'),
      source: z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro', 'user', '']).optional().describe('Originating IDE'),
      sessionUid: z.string().optional().describe('Originating session UID'),
      changeReason: z.string().optional().describe('Short reason recorded in version history / lineage'),
    },
    async (args) => {
      const curCfg = getCfg();
      const sUid = String(args.sessionUid || '').trim();
      const isIso = Boolean(sUid && curCfg?.chronicle?.sessionScopes && curCfg.chronicle.sessionScopes[sUid] === 'chat');
      const res = saveChronicleCard(db, curCfg, {
        ...args,
        enforceScopeSessionUid: isIso ? sUid : '',
        ...(!args.topicId && isIso ? { scopeSessionUid: sUid } : {}),
        actor: 'agent',
      });
      if (res?.ok) {
        recordUsageEvent(db, 'agent_mcp');
        recordUsageEvent(db, 'card');
      }
      return asTextResult(JSON.stringify(res, null, 2), !res.ok);
    }
  );

  // 6. memory_media (dedicated explicit tool #8 for images, PDFs, audio, and docs!)
  server.tool(
    'memory_media',
    'Dedicated lazy multimodal memory for images, screenshots, PDFs, audio recordings, and documents (SHA-256 deduplicated). Search compact L0 summaries, fetch L1 outline/timestamps/page map + file:// link, register a file, scan IDE folders for anchors (0 API calls), or run opt-in batched enrichment.',
    {
      action: z.enum(['search', 'get_l1', 'register', 'scan', 'enrich', 'stats']).describe('search = find indexed files, get_l1 = fetch outline/TOC + original file path, register = index a file, scan = discover Codex/AntiGravity media anchors (0 API calls), enrich = opt-in batched Vision/PDF/Audio L0/L1, stats = index counts'),
      query: z.string().optional().describe('Search keywords for action="search"'),
      kind: z.enum(['all', 'image', 'pdf', 'audio', 'video', 'doc']).optional().describe('Media filter for action="search"'),
      kinds: z.array(z.enum(['image', 'pdf', 'audio'])).optional().describe('Kinds to process for action="enrich" (default: image, pdf, audio)'),
      sources: z.array(z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro'])).optional().describe('Sources to scan for action="scan"'),
      sha256: z.string().optional().describe('Full or prefix SHA-256 hash for action="get_l1"'),
      filePath: z.string().optional().describe('Absolute local path for action="register"'),
      workspace: z.string().optional().describe('Project path, label, or project_key'),
      l0Summary: z.string().optional().describe('Short L0 description / OCR / audio summary for action="register"'),
      l1Structure: z.record(z.any()).optional().describe('Optional L1 structure (PDF TOC, page ranges, audio timestamps, chart notes)'),
      onlySince: z.string().optional().describe('For action="enrich": only process files modified within window ("24h", "7d", "30d") or ISO date'),
      dryRun: z.boolean().optional().describe('For action="enrich": preview which pending files would be sent without calling any API'),
      limit: z.number().int().min(1).max(50).optional().describe('Max results for search (default: 10) or batch size for enrich (default: 10)'),
    },
    async (args) => {
      if (args.action === 'register') {
        const res = registerMedia(db, args);
        return asTextResult(JSON.stringify(res, null, 2), !res.ok);
      }
      if (args.action === 'get_l1') {
        const res = getMediaL1(db, args.sha256);
        return asTextResult(JSON.stringify(res, null, 2), !res.ok);
      }
      if (args.action === 'scan') {
        const res = scanMediaSources(db, getCfg(), { sources: args.sources });
        return asTextResult(JSON.stringify(res, null, 2));
      }
      if (args.action === 'enrich') {
        const res = await enrichPendingMedia(db, getCfg(), {
          limit: args.limit ?? 10,
          onlySince: args.onlySince,
          kinds: args.kinds,
          workspace: args.workspace,
          dryRun: Boolean(args.dryRun),
        });
        return asTextResult(JSON.stringify(res, null, 2), !res.ok);
      }
      if (args.action === 'stats') {
        return asTextResult(JSON.stringify({ ok: true, media: getMediaStats(db) }, null, 2));
      }
      const res = searchMedia(db, args);
      return asTextResult(JSON.stringify(res, null, 2));
    }
  );

  // 7. memory_pipeline (declarative JSON batch — ZERO eval!)
  server.tool(
    'memory_pipeline',
    'Execute a multi-step declarative memory chain (search -> related -> read_turns -> filter -> showcase -> media_search -> project_fields -> consolidate) server-side in ONE tool call (zero eval/code execution). Keeps intermediate dumps out of model context. Supports filter.question zero-output-token scoring when byok-gemini is configured and deterministic sleep consolidation (`op: "consolidate"`, dryRun default true).',
    {
      steps: z.array(z.record(z.any())).min(1).max(10).describe('Ordered list of declarative step objects, each with an `op` field: search | related | read_turns | showcase | media_search | filter | project_fields | consolidate'),
    },
    async (args) => {
      scheduleBackgroundSync();
      const cfg = getCfg();
      const res = await executeMemoryPipeline(db, cfg, args.steps, {
        decideFilter: createPipelineDecideFilter(cfg),
      });
      return asTextResult(JSON.stringify(res, null, 2), !res.ok);
    }
  );

  // 8. memory_status
  server.tool(
    'memory_status',
    'Inspect CrossMem index health, indexed sessions/turns per IDE (AntiGravity, Codex, Claude, OpenCode, Kiro, knowledge), detected Desktop apps, Chronicle provider status (zero secrets), and optionally trigger an incremental or full reindex.',
    {
      reindex: z.boolean().optional().describe('Run indexing right now (default: false)'),
      force: z.boolean().optional().describe('Full rebuild when reindex=true (default: false, incremental)'),
      sources: z.array(z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'])).optional().describe('Limit reindex to selected IDEs/sources'),
    },
    async (args) => {
      const cfg = getCfg();
      let indexReport = null;
      if (args.reindex) {
        indexReport = indexAllSources(db, cfg, { force: Boolean(args.force), sources: args.sources });
        lastSyncMs = Date.now();
      }
      let coreDaemonLock = null;
      try {
        const lockFile = path.join(getPaths().locksDir, 'core-daemon.json');
        if (fs.existsSync(lockFile)) {
          const parsed = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
          if (parsed && parsed.pid) {
            let alive = false;
            try { process.kill(Number(parsed.pid), 0); alive = true; } catch {}
            coreDaemonLock = { running: alive, pid: parsed.pid, port: parsed.port, version: parsed.version };
          }
        }
      } catch {}
      const payload = {
        ok: true,
        version: CROSSMEM_VERSION,
        coreDaemon: coreDaemonLock || { running: false, port: 39229 },
        codexQuota: readCodexLiveQuota(cfg),
        database: getDatabaseStats(db, dbPath),
        media: getMediaStats(db),
        enabledSources: cfg.enabledSources,
        strictWorkspace: cfg.strictWorkspace,
        showcasePreset: cfg.showcasePreset,
        provider: getProviderStatus(cfg),
        desktopApps: detectDesktopApps(cfg),
        ...(indexReport ? { reindex: { elapsedMs: indexReport.elapsedMs, totals: indexReport.totals, bySource: indexReport.bySource } } : {}),
      };
      return asTextResult(JSON.stringify(payload, null, 2));
    }
  );

  let lastNativeProjectSyncMs = 0;
  let lastHostQuickIndexMs = 0;
  let cachedParentHost = '';
  let parentHostProbed = false;
  const parseParentHostName = (stdout) => {
    const low = String(stdout || '').toLowerCase();
    if (/\bcodex\b|openai\.codex/.test(low)) return 'codex';
    if (/claude/.test(low)) return 'claude';
    if (/antigravity|language_server|\bagy\b/.test(low)) return 'agy';
    return '';
  };
  const probeParentHostSyncOnce = () => {
    if (parentHostProbed || opts.hostSource || !(process.ppid > 1)) return cachedParentHost;
    parentHostProbed = true;
    try {
      const cmd = process.platform === 'win32' ? 'tasklist' : 'ps';
      const args = process.platform === 'win32'
        ? ['/FI', `PID eq ${process.ppid}`, '/FO', 'CSV', '/NH']
        : ['-p', String(process.ppid), '-o', 'comm='];
      const out = execFileSync(cmd, args, { windowsHide: true, timeout: 500, encoding: 'utf8' });
      cachedParentHost = parseParentHostName(out);
    } catch {}
    return cachedParentHost;
  };
  // Detect parent IDE process once in background (`codex.exe` -> 'codex', `language_server`/`antigravity` -> 'agy', `claude` -> 'claude')
  // so even if an MCP App host omits env vars or sends a generic clientInfo.name, strict IDE isolation STILL holds 100%!
  if (!opts.hostSource && process.ppid > 1) {
    try {
      const cmd = process.platform === 'win32' ? 'tasklist' : 'ps';
      const args = process.platform === 'win32'
        ? ['/FI', `PID eq ${process.ppid}`, '/FO', 'CSV', '/NH']
        : ['-p', String(process.ppid), '-o', 'comm='];
      execFile(cmd, args, { windowsHide: true, timeout: 1500 }, (err, stdout) => {
        parentHostProbed = true;
        if (err || !stdout) return;
        cachedParentHost = parseParentHostName(stdout);
      });
    } catch {}
  }

  const ensureNativeProjectsSynced = (cfg) => {
    const now = Date.now();
    if (now - lastNativeProjectSyncMs < 60_000) return;
    lastNativeProjectSyncMs = now;
    try { syncNativeProjectsAndAutoLinks(db, cfg, { skipGit: true }); } catch {}
  };

  const detectMcpHostSource = (explicit = '') => {
    const clean = normalizeIdeId(explicit);
    if (clean) return clean;
    const optHost = normalizeIdeId(opts.hostSource || '');
    if (optHost) return optHost;
    try {
      const cv = server?.server?.getClientVersion?.();
      const cname = String(cv?.name || '').toLowerCase();
      if (/codex|openai|chatgpt/.test(cname)) return 'codex';
      if (/claude|anthropic/.test(cname)) return 'claude';
      if (/opencode|open-code/.test(cname)) return 'opencode';
      if (/\bkiro\b|kiro[-_\s]/i.test(cname)) return 'kiro';
      if (/antigravity|\bagy\b/.test(cname)) return 'agy';
    } catch {}
    // ONLY session/runtime-scoped env vars (NEVER global CODEX_HOME / AGY_HOME config paths!)
    if (process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID || process.env.CODEX_SANDBOX || process.env.CODEX_CI) {
      return 'codex';
    }
    if (process.env.CLAUDE_CODE || process.env.CLAUDE_PROJECT_DIR || process.env.CLAUDE_CODE_SSE_PORT) {
      return 'claude';
    }
    if (process.env.OPENCODE || process.env.OPENCODE_CLIENT || process.env.OPENCODE_SERVER) {
      return 'opencode';
    }
    if (process.env.KIRO_SESSION_ID || process.env.KIRO_IDE || process.env.KIRO_CLI) {
      return 'kiro';
    }
    if (process.env.ANTIGRAVITY_LS_ADDRESS || process.env.ANTIGRAVITY_CSRF_TOKEN) {
      return 'agy';
    }
    if (cachedParentHost) return cachedParentHost;
    if (!parentHostProbed) return probeParentHostSyncOnce();
    return '';
  };

  const readProjectsSummary = (activeProjectKey = '') => {
    return listCleanProjects(db, {
      includeUnassigned: false,
      activeProjectKey: String(activeProjectKey || '').trim(),
      limit: 80,
    });
  };

  const resolveActiveSessionContext = (preferredSessionUid = '', ctxOpts = {}) => {
    const host = detectMcpHostSource(ctxOpts.hostSource);
    const envThread = host === 'codex' ? String(process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID || '').trim() : '';
    const sessionUid = preferredSessionUid || (envThread && !envThread.startsWith('codex:') ? 'codex:' + envThread : envThread);
    return resolveActiveSession(db, {
      ...ctxOpts, sessionUid, hostSource: host,
      cwd: ctxOpts.cwd || (host === 'claude' ? process.env.CLAUDE_PROJECT_DIR : ''),
      readCodexRoute: () => {
        if (process.env.CROSSMEM_NO_AUTO_SYNC === '1') return null;
        try { return readLiveCodexActiveRoute(getCfg(host)); } catch { return null; }
      },
      hasCodexRollout: id => Boolean(findCodexRollout(discoverSourceLocations(getCfg(host)).codex.home, id)?.rollout_path),
      readHook: host === 'codex' || host === 'claude' ? undefined : () => getLastHookInjectionState(getPaths().locksDir, '', ''),
    });
  };

  const ensureUiFirstSeen = (cfg) => {
    const ui = (cfg?.ui && typeof cfg.ui === 'object') ? { ...cfg.ui } : { lang: '', firstSeenAt: 0, starPromptDone: false, lastSeenWhatsNewVersion: '' };
    if (!Number(ui.firstSeenAt)) {
      ui.firstSeenAt = Date.now();
      try { patchConfig({ ui: { firstSeenAt: ui.firstSeenAt } }); } catch {}
    }
    return ui;
  };

  const buildOverviewPayload = (cfgRaw, extra = {}) => {
    const hostSource = detectMcpHostSource(extra.hostSource || '');
    const cfg = hostSource ? resolveEffectiveConfig(cfgRaw, hostSource) : cfgRaw;
    ensureNativeProjectsSynced(cfg);
    const activeSession = resolveActiveSessionContext(extra.initialSessionUid || '', {
      hostSource,
      isNewEmptyChat: extra.isNewEmptyChat === true,
      workspace: extra.initialWorkspace || '',
      cwd: extra.initialCwd || '',
    });
    const locs = discoverSourceLocations(cfg);
    const desktopApps = detectDesktopApps(cfg, { locations: locs });
    const client = hostSource === 'claude' ? String(server?.server?.getClientVersion?.()?.name || opts.clientName || '') : '';
    const claudeVariant = opts.claudeVariant || (/claude[-_ ]?desktop/i.test(client) ? 'desktop'
      : (/claude[-_ ]?code/i.test(client) || (hostSource === 'claude' && Boolean(process.env.CLAUDE_CODE || process.env.CLAUDE_PROJECT_DIR || process.env.CLAUDE_CODE_SSE_PORT))) ? 'code' : '');
    const allHookStatuses = getAllIdeHookStatuses({ cfg, locations: locs });
    const hostKeyForHooks = normalizeIdeId(hostSource || activeSession?.source || 'agy') || 'agy';
    const uiPrefs = ensureUiFirstSeen(cfg);
    maybeAutoUpdateInBackground(cfg);
    const liveVersion = getCurrentCrossmemVersion();
    const contextUsage = readSessionContextUsage(db, cfg, activeSession);
    const updateState = getCachedUpdateState(cfg);
    const dbStats = getDatabaseStats(db, dbPath);
    const hasAi = hasCompactProvider(cfg);
    const effHost = hostSource || activeSession?.source || 'agy';
    const usageValue = evaluateStarPromptEligibility({
      stats: readUsageValueStats(db),
      uiPrefs,
      cfg: cfgRaw,
      db,
      hasAiProvider: hasAi,
      vectorEnabled: Boolean(cfg?.search?.vectorEnabled),
      wizardCompleted: Boolean(uiPrefs?.wizardCompleted || cfgRaw?.profiles?.[effHost]?.ui?.wizardCompleted),
      dbStats: dbStats?.totals || dbStats,
      hostSource: effHost,
    });
    if (usageValue.alreadyDone) uiPrefs.starPromptDone = true;
    return {
      ...extra,
      ok: true,
      version: liveVersion,
      features: UI_FEATURES,
      hostSource: effHost,
      envGeminiKeyAvailable: Boolean((process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim()),
      usageValue,
      ...(claudeVariant && { claudeVariant }),
      // An overview refresh can echo the last session's source as its host.
      // Wrapped needs the actual MCP client, or all IDEs when that is unknown.
      wrappedHost: detectMcpHostSource('') || '',
      wrappedPort: Number(opts.coreDaemonPort || process.env.CROSSMEM_DAEMON_PORT) || DEFAULT_CORE_DAEMON_PORT,
      contextUsage,
      updateState,
      database: dbStats,
      media: getMediaStats(db),
      config: { ...cfg, ui: uiPrefs },
      modules: cfg.modules || {},
      searchPrefs: cfg.search || {},
      uiPrefs,
      provider: getProviderStatus(cfg),
      usage: getGeminiUsageReport(cfg),
      cliTools: detectInstalledClis({ fetchModels: false }),
      hotPool: getHotCliPoolStatus(),
      defaultCliModels: DEFAULT_CLI_MODELS,
      curatedCliModels: CURATED_CLI_MODELS,
      hookStatus: allHookStatuses[hostKeyForHooks] || allHookStatuses.agy,
      allHookStatuses,
      recordingProfiles: getRecordingProfiles(getCfg()),
      ideCapabilities: IDE_CAPABILITIES,
      lastHookInjection: activeSession?.sessionUid
        ? getLastHookInjectionState(getPaths().locksDir, activeSession.sessionUid, activeSession.projectKey)
        : null,
      activeSession,
      hasAiProvider: hasCompactProvider(cfg),
      customProvider: getCustomProviderSettings(cfg),
      keys: listMaskedGeminiKeysForApp(),
      platform: process.platform,
      desktopApps,
      projects: readProjectsSummary(activeSession?.projectKey || ''),
      recentSessions: listRecentSessions(db, hostSource),
    };
  };

  // SEP-1865 MCP App UI resource (self-contained HTML, strict default-src 'none' CSP)
  server.registerResource(
    'crossmem_dashboard',
    CROSSMEM_APP_URI,
    {
      title: 'CrossMem Dashboard',
      description: 'Native interactive CrossMem UI (Search, Chronicle Memory, Smart /compact, Media, Settings & API Keys).',
      mimeType: CROSSMEM_APP_MIME,
      _meta: { ui: { prefersBorder: false } },
    },
    async () => {
      let target = MCP_APP_HTML_PATH;
      const override = (process.env.CROSSMEM_APP_HTML || '').trim();
      if (override && /\.html?$/i.test(override)) {
        try {
          const st = fs.statSync(override);
          if (st.isFile() && st.size > 0 && st.size < 10 * 1024 * 1024) target = override;
        } catch {}
      }
      let html = '<!doctype html><html><body><p>CrossMem MCP App HTML not found.</p></body></html>';
      try {
        const st = fs.statSync(target);
        if (st.isFile() && st.size > 0 && st.size < 10 * 1024 * 1024) {
          html = fs.readFileSync(target, 'utf8');
        }
      } catch {}
      return {
        contents: [
          {
            uri: CROSSMEM_APP_URI,
            mimeType: CROSSMEM_APP_MIME,
            text: html,
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      };
    }
  );

  // Native MCP Prompts (appear directly in the `/` slash menu in Codex, Claude Desktop, Claude Code & Cursor!)
  server.registerPrompt(
    'crossmem',
    {
      title: 'CrossMem Dashboard',
      description: 'Interactive CrossMem dashboard (Search, Project Memory, Smart /compact, Media, Settings & API Keys).',
      argsSchema: {
        tab: z.enum(['chronicle', 'search', 'compact', 'media', 'settings']).optional().describe('Initial tab (default: chronicle)'),
      },
    },
    async ({ tab } = {}) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Call the CrossMem MCP tool \`memory_app_open\` with \`tab: "${tab || 'chronicle'}"\` (and pass your current workspace \`cwd\` if known) to open the interactive CrossMem dashboard bound to this chat.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'crossmem-compact',
    {
      title: 'CrossMem Smart /compact',
      description: 'Smart /compact thesis builder: compress this chat cleanly while keeping decisions, pinned rules, and file paths.',
    },
    async () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: 'Call `memory_app_open` with `tab: "compact"` so I can review AI-extracted theses and build a clean `/compact` prompt for this chat.',
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'crossmem-search',
    {
      title: 'CrossMem Cross-IDE Search',
      description: 'Search past decisions, bugs, files, docs, and chats across AntiGravity, Codex, Claude, OpenCode, and Kiro (<50ms offline).',
      argsSchema: {
        query: z.string().optional().describe('Optional search query'),
      },
    },
    async ({ query } = {}) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: query
              ? `Call \`memory_app_open\` with \`tab: "search"\` and \`query: ${JSON.stringify(query)}\` (or run \`memory_search\`) to search across AntiGravity, Codex, Claude, OpenCode, Kiro, and local docs.`
              : 'Call `memory_app_open` with `tab: "search"` to open CrossMem cross-IDE search.',
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'crossmem-setup',
    {
      title: 'CrossMem Setup Wizard',
      description: 'Interactive step-by-step CrossMem Setup Wizard (language, free Google Gemini API key + multi-project quota tip, CLI/Ollama engines, local .md/Obsidian folders).',
    },
    async () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: 'Call `memory_app_open` with `tab: "wizard"` (and pass your current workspace `cwd` if known) to open the step-by-step CrossMem Setup Wizard.',
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'crossmem-chat',
    {
      title: 'CrossMem Chat Settings',
      description: 'Open per-chat CrossMem memory settings (project binding, isolated chat branch, cross-IDE visibility, and injection mode) for the current conversation.',
    },
    async () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: 'Call `memory_app_open` with `tab: "chat-settings"` (and pass your current workspace `cwd` and `sessionUid` if known) to open per-chat memory settings for this conversation.',
          },
        },
      ],
    })
  );

  // 9. memory_app_open (MCP App entrypoint: inline in Codex/Claude/Cursor;
  //    in AntiGravity: NEVER declare `global` sidebar! And suppress `aux_pane` duplicate when
  //    AntiGravity Features v2 or the native chat-bound Sidecar (`crossmem-pane`) is installed!)
  const bootCfg = getCfg();
  const agyFeaturesInfo = opts.detectAntigravityFeatures === false
    ? { installed: false }
    : detectAntigravityFeaturesInstalled(bootCfg);
  const agySidecarExists = opts.detectAntigravityFeatures === false
    ? false
    : fs.existsSync(path.join(getAntigravitySidecarPluginDir(), 'plugin.json'));
  const inRemoteSshHost = isRemoteSshServerEnv(opts.env || process.env, opts.platform || process.platform);
  const exposeAgyAuxEntrypoint = process.env.CROSSMEM_AGY_MCP_ENTRYPOINTS === '1'
    ? true
    : (process.env.CROSSMEM_AGY_MCP_ENTRYPOINTS === '0'
      ? false
      : (inRemoteSshHost || (!agyFeaturesInfo.installed && !agySidecarExists)));

  server.registerTool(
    'memory_app_open',
    {
      title: 'CrossMem',
      description: 'Open the interactive CrossMem dashboard (inline inside MCP App hosts like Claude Desktop/Codex/AntiGravity, or automatically in the local browser for terminal hosts like Claude Code / Kiro CLI): cross-IDE search (<50ms), 3-plane Chronicle project memory, Smart /compact thesis builder, media index, step-by-step Setup Wizard (`tab: "wizard"`), per-chat settings (`tab: "chat-settings"`), and Gemini API key / Subscription CLI / Ollama settings. Call whenever the user asks to open CrossMem, run setup wizard, enable memory, configure this chat, or manage keys.',
      inputSchema: {
        tab: z.enum(['search', 'chronicle', 'compact', 'media', 'settings', 'wizard', 'chat-settings']).optional().describe('Initial view to display (default: chronicle; use "wizard" for step-by-step setup or "chat-settings" for per-chat settings)'),
        query: z.string().optional().describe('Optional initial search query'),
        workspace: z.string().optional().describe('Optional project_key or workspace folder path for the active chat'),
        cwd: z.string().optional().describe('Optional current working directory of this chat to bind exact project & session'),
        sessionUid: z.string().optional().describe('Optional exact conversation sessionUid (e.g. agy:<id>, codex:<id>, claude:<id>)'),
        openBrowser: z.boolean().optional().describe('Force opening the local Web UI in the default browser (auto-enabled for terminal clients like Claude Code and Kiro CLI)'),
      },
      _meta: {
        ui: { resourceUri: CROSSMEM_APP_URI },
        'ui/resourceUri': CROSSMEM_APP_URI,
        ...(exposeAgyAuxEntrypoint
          ? {
              'com.google.antigravity/ui': {
                entrypoints: [
                  { type: 'aux_pane', title: 'CrossMem', hideFloatingComposer: true },
                ],
              },
            }
          : {}),
      },
    },
    async (args = {}) => {
      const cfg = getCfg();
      const hostSource = detectMcpHostSource('');
      // Fast incremental sync for Codex / Claude when DB is already warm so a freshly opened chat is immediately bound!
      if ((hostSource === 'codex' || hostSource === 'claude') && hasAnySessions() && !opts.disableLiveHostIndex && process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && (Date.now() - lastHostQuickIndexMs > 4000)) {
        lastHostQuickIndexMs = Date.now();
        try { indexAllSources(db, cfg, { sources: [hostSource], force: false, skipGit: true }); } catch {}
      } else if (hasAnySessions()) {
        scheduleBackgroundSync(false);
      }
      const enrichOverviewContextUsage = async (payload, cfgObj) => {
        const activeSession = payload?.activeSession;
        if (activeSession?.source === 'opencode' && !activeSession.isNewEmptyChat) {
          const ocSid = String(activeSession.sessionUid || '').replace(/^opencode:/, '').trim();
          if (ocSid) {
            try {
              const hostQuota = await readOpenCodeLiveQuota(cfgObj, { sessionId: ocSid });
              if (hostQuota?.contextStats && hostQuota.contextStats.contextWindow > 0) {
                payload.contextUsage = mergeOpenCodeQuotaContextUsage(payload.contextUsage, hostQuota);
              }
            } catch {}
          }
        }
        return payload;
      };
      const payload = await enrichOverviewContextUsage(buildOverviewPayload(cfg, {
        hostSource,
        initialTab: args.tab || (args.query ? 'search' : 'chronicle'),
        initialQuery: String(args.query || '').trim(),
        initialWorkspace: String(args.workspace || '').trim(),
        initialCwd: String(args.cwd || '').trim(),
        initialSessionUid: String(args.sessionUid || '').trim(),
      }), cfg);
      const tot = payload.database?.totals || {};
      const curVer = getCurrentCrossmemVersion();
      const targetView = args.tab || (args.query ? 'search' : 'chronicle');
      const webQs = new URLSearchParams();
      if (targetView && targetView !== 'chronicle') webQs.set('view', targetView);
      const boundSid = String(payload.activeSession?.sessionUid || '').trim();
      if (boundSid) webQs.set('session', boundSid);
      if (args.query && String(args.query).trim()) webQs.set('q', String(args.query).trim());
      if (hostSource) webQs.set('host', hostSource);

      let activePort = payload.wrappedPort;
      const allowLiveDaemon = opts.disableCoreDaemon !== true
        && process.env.CROSSMEM_NO_DAEMON !== '1'
        && !process.env.NODE_TEST_CONTEXT
        && (!process.env.CROSSMEM_HOME || opts.enableCoreDaemon === true || process.env.CROSSMEM_ENABLE_DAEMON === '1');
      if (allowLiveDaemon) {
        const ensured = await ensureCoreDaemonRunning({ port: activePort, binScript: BIN_SCRIPT_PATH }).catch(() => null);
        if (ensured?.port) activePort = ensured.port;
      }

      const webUrl = `http://127.0.0.1:${activePort}/${webQs.toString() ? '?' + webQs.toString() : ''}`;
      const clientCaps = server?.server?.getClientCapabilities?.() || opts.clientCapabilities || {};
      const hasInlineMcpAppUi = Boolean(
        clientCaps?.extensions?.['io.modelcontextprotocol/ui']
        || clientCaps?.experimental?.['io.modelcontextprotocol/ui']
        || payload.claudeVariant === 'desktop'
        || hostSource === 'agy'
        || hostSource === 'codex'
      );
      const shouldAutoOpenBrowser = args.openBrowser === true
        || (args.openBrowser !== false && (
          payload.claudeVariant === 'code'
          || (!hasInlineMcpAppUi && (hostSource === 'claude' || hostSource === 'kiro'))
        ));

      let browserOpened = false;
      if (shouldAutoOpenBrowser) {
        if (typeof opts.openBrowserImpl === 'function') {
          await opts.openBrowserImpl(webUrl, { view: targetView, hostSource, sessionUid: boundSid });
          browserOpened = true;
        } else if (
          !opts.noOpenBrowser
          && process.env.CROSSMEM_NO_OPEN !== '1'
          && !process.env.CI
          && !process.env.NODE_TEST_CONTEXT
          && !process.env.CROSSMEM_HOME
        ) {
          try {
            if (process.platform === 'win32') {
              spawn('cmd', ['/c', 'start', '', webUrl], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
            } else if (process.platform === 'darwin') {
              spawn('open', [webUrl], { detached: true, stdio: 'ignore' }).unref();
            } else {
              spawn('xdg-open', [webUrl], { detached: true, stdio: 'ignore' }).unref();
            }
            browserOpened = true;
          } catch {}
        }
      }

      payload.webUrl = webUrl;
      payload.browserOpened = browserOpened;
      const cliHint = targetView === 'wizard' ? 'crossmem wizard' : (targetView === 'chat-settings' ? 'crossmem chat-settings' : 'crossmem ui');
      const openLabel = browserOpened ? 'opened in browser & ready' : 'native panel opened';
      const summary = `CrossMem v${curVer} ${openLabel} (view=${targetView}, ${tot.sessions || 0} sessions, ${tot.messages || 0} turns, ${tot.topics || 0} Chronicle topics, provider=${payload.provider?.mode || 'off'}). Direct Web UI link: ${webUrl} (CLI: ${cliHint}).`;
      return asAppResult(payload, summary);
    }
  );

  // App-only tool #1 (hidden from LLM model — zero prompt tokens, zero raw secrets!)
  server.registerTool(
    'memory_app_state',
    {
      title: 'CrossMem App State',
      description: 'Internal MCP App state/query reader (app-only visibility).',
      inputSchema: {
        action: z.enum(['overview', 'chronicle', 'context_preview', 'branch_merge_preview', 'cli_status', 'search', 'turns', 'media', 'media_l1', 'verify_codex_hooks', 'turn_jobs', 'diagnostics', 'bookmarks', 'submitted_bug_reports']),
        projectKey: z.string().optional(),
        query: z.string().optional(),
        source: z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge']).optional(),
        sources: z.array(z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'])).optional(),
        scope: z.enum(['all', 'project', 'current']).optional(),
        role: z.enum(['all', 'user', 'assistant', 'checkpoint', 'error']).optional(),
        includeSubagents: z.boolean().optional(),
        hostSource: z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro']).optional(),
        force: z.boolean().optional(),
        isNewEmptyChat: z.boolean().optional(),
        sessionUid: z.string().optional(),
        turnFrom: z.number().int().min(0).optional(),
        turnTo: z.number().int().min(0).optional(),
        kind: z.enum(['image', 'pdf', 'audio', 'doc', 'video', 'other']).optional(),
        sha256: z.string().optional(),
        limit: z.number().int().min(1).max(60).optional(),
        offset: z.number().int().min(0).optional(),
        viewScope: z.enum(['all', 'project', 'chat']).optional(),
        viewSource: z.string().optional(),
        viewPlane: z.enum(['plane1', 'plane2', 'plane3', 'archive']).optional(),
        viewPinned: z.boolean().optional(),
        viewQuery: z.string().max(300).optional(),
        cardId: z.string().max(128).optional(),
        sourceAnchorIndex: z.number().int().min(0).optional(),
        sourceOffset: z.number().int().min(0).optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args) => {
      const host = detectMcpHostSource(args.hostSource || '');
      const cfg = getCfg(host);
      if (args.action === 'diagnostics') {
        await wakeDaemonLeaseIfNeeded();
        const { runSelfDiagnostics } = await import('./diagnostics.js');
        const report = await runSelfDiagnostics({ db, cfg: getCfg(), hostSource: detectMcpHostSource('') || host });
        // The embedded app needs checks, not local logs or installation paths.
        return asAppResult({ ok: report.ok, checkedAt: report.checkedAt, overall: report.overall, summary: report.summary,
          checks: report.checks.map(({ id, status, summary, readiness, fixable, repairAction }) => ({ id, status, summary, readiness, fixable, repairAction })) });
      }
      if (args.action === 'bookmarks') {
        const sessUid = String(args.sessionUid || '').trim();
        const items = listBookmarks(db, {
          ...(sessUid ? { sessionUid: sessUid } : {}),
          ...(args.projectKey ? { projectKey: args.projectKey } : {}),
          limit: args.limit || 60,
        });
        return asAppResult({ ok: true, items });
      }
      if (args.action === 'submitted_bug_reports') {
        const { checkSubmittedBugReportsStatus } = await import('./diagnostics.js');
        return asAppResult(await checkSubmittedBugReportsStatus({ cfg: getCfg(), force: Boolean(args.force) }));
      }
      if (args.action === 'turn_jobs') {
        return asAppResult(await handleTurnJobs(db, cfg, detectMcpHostSource('') || host, args));
      }
      if (args.action === 'verify_codex_hooks') {
        const ver = await probeCodexHooksVerification({ cfg: loadConfig(), force: Boolean(args.force) });
        return asAppResult(ver);
      }
      if (args.action === 'overview') {
        const ovPayload = buildOverviewPayload(cfg, {
          hostSource: host,
          ...(args.isNewEmptyChat ? { isNewEmptyChat: true } : args.sessionUid ? { initialSessionUid: args.sessionUid } : {}),
        });
        if (ovPayload.activeSession?.source === 'opencode' && !ovPayload.activeSession.isNewEmptyChat) {
          const ocSid = String(ovPayload.activeSession.sessionUid || '').replace(/^opencode:/, '').trim();
          if (ocSid) {
            try {
              const hostQuota = await readOpenCodeLiveQuota(cfg, { sessionId: ocSid });
              if (hostQuota?.contextStats && hostQuota.contextStats.contextWindow > 0) {
                ovPayload.contextUsage = mergeOpenCodeQuotaContextUsage(ovPayload.contextUsage, hostQuota);
              }
            } catch {}
          }
        }
        return asAppResult(ovPayload);
      }
      if (args.action === 'chronicle') {
        ensureNativeProjectsSynced(cfg);
        const rawUid = String(args.sessionUid || '').trim();
        const crossIdeBlocked = Boolean(host && rawUid.includes(':') && !rawUid.startsWith(`${host}:`));
        const active = resolveActiveSessionContext(rawUid, { hostSource: host, isNewEmptyChat: args.isNewEmptyChat });
        const sessUid = String(active?.sessionUid || '').trim();
        const hostSrc = host || active?.source || 'agy';
        const pk = (!crossIdeBlocked && args.projectKey) ? args.projectKey : (active?.projectKey || 'global-unassigned');
        const data = listChronicleCardsByPlanes(db, {
          ...chronicleViewOptions(args),
          projectKey: pk,
          sessionUid: sessUid,
          hostSource: hostSrc,
          cfg,
        });
        const lastHookInjection = sessUid
          ? getLastHookInjectionState(getPaths().locksDir, sessUid, data.filterProjectKey || pk)
          : null;
        return asAppResult({
          ...data,
          hostSource: hostSrc,
          activeSession: active,
          lastHookInjection,
          hookStatus: getIdeHookStatus(hostSrc, { cfg }),
        });
      }
      if (args.action === 'context_preview') {
        const rawUid = String(args.sessionUid || '').trim();
        const crossIdeBlocked = Boolean(host && rawUid.includes(':') && !rawUid.startsWith(`${host}:`));
        const active = resolveActiveSessionContext(rawUid, { hostSource: host, isNewEmptyChat: args.isNewEmptyChat });
        const sessUid = String(active?.sessionUid || '').trim();
        const pk = String((!crossIdeBlocked && args.projectKey) ? args.projectKey : (active?.projectKey || 'global-unassigned')).trim();
        const hostSrc = host || active?.source || 'agy';
        const current = buildChronicleShowcase(db, cfg, {
          workspace: pk,
          sessionUid: sessUid,
          hostSource: hostSrc,
          preset: cfg.showcasePreset || 'compact',
        });
        const lastInjected = !crossIdeBlocked && !active?.isNewEmptyChat && rawUid === sessUid && active?.projectKey === pk
          ? await inspectSessionHookSnapshot(getPaths().locksDir, sessUid, pk, hostSrc, db, cfg) : null;
        return asAppResult({
          ok: true,
          projectKey: pk,
          sessionUid: sessUid,
          currentRendered: current?.ok ? current.rendered : '',
          currentTokens: Number(current?.approxTokens || 0),
          lastInjected,
        });
      }
      if (args.action === 'branch_merge_preview') {
        const rawUid = String(args.sessionUid || '').trim();
        const crossIdeBlocked = Boolean(host && rawUid.includes(':') && !rawUid.startsWith(`${host}:`));
        const active = resolveActiveSessionContext(rawUid, { hostSource: host, isNewEmptyChat: args.isNewEmptyChat });
        const sessUid = String(active?.sessionUid || '').trim();
        const pk = String((!crossIdeBlocked && args.projectKey) ? args.projectKey : (active?.projectKey || '')).trim();
        const res = previewBranchMerge(db, cfg, { projectKey: pk, sessionUid: sessUid });
        return asAppResult(res, '', !res.ok);
      }
      if (args.action === 'cli_status') {
        return asAppResult({
          ok: true,
          cliTools: await refreshInstalledClis({ force: true }),
          hotPool: getHotCliPoolStatus(),
          defaultCliModels: DEFAULT_CLI_MODELS,
          curatedCliModels: CURATED_CLI_MODELS,
        });
      }
      if (args.action === 'search') {
        const q = String(args.query || '').trim();
        if (!q) return asAppResult({ ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 });
        const searchArea = args.scope === 'current' ? 'current' : (args.scope === 'project' ? 'project' : 'all');
        const sourcesArr = Array.isArray(args.sources) && args.sources.length
          ? args.sources
          : (args.source ? [args.source] : undefined);
        const rawUid = String(args.sessionUid || '').trim();
        const active = (searchArea === 'current' || searchArea === 'project')
          ? resolveActiveSessionContext(rawUid, { hostSource: host, isNewEmptyChat: args.isNewEmptyChat, allowRecent: false })
          : null;
        const effSessionUid = searchArea === 'current' ? String(active?.sessionUid || '').trim() : '';
        if (searchArea === 'current' && !effSessionUid) return asAppResult({ ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 });
        const effWorkspace = searchArea === 'project' ? String(args.projectKey || active?.projectKey || '').trim() : '';
        const res = await searchMemoryEnhanced(db, cfg, {
          query: q,
          sources: searchArea === 'current' ? undefined : sourcesArr,
          scope: searchArea === 'project' ? 'project' : 'all',
          workspace: effWorkspace || undefined,
          sessionUid: effSessionUid || undefined,
          activeSessionUid: String(active?.sessionUid || '').trim() || undefined,
          role: args.role || 'all',
          includeSubagents: args.includeSubagents === true,
          limit: args.limit || 20,
          includeChronicle: searchArea !== 'current',
          includeMedia: searchArea !== 'current',
        });
        return asAppResult(res);
      }
      if (args.action === 'turns') {
        const from = Number(args.turnFrom || 0);
        const to = args.turnTo !== undefined ? Number(args.turnTo) : from + 11;
        const r = readSessionTurns(db, cfg, {
          sessionUid: String(args.sessionUid || '').trim(),
          turnFrom: from,
          turnTo: to,
          maxChars: 24_000,
        });
        return asAppResult(r, '', !r.ok);
      }
      if (args.action === 'media') {
        const sr = searchMedia(db, {
          query: args.query || '',
          kind: args.kind,
          limit: args.limit || 24,
        });
        if (sr && sr.ok === false) return asAppResult(sr, '', true);
        return asAppResult({ ok: true, count: Number(sr?.count || 0), items: Array.isArray(sr?.items) ? sr.items : [] });
      }
      if (args.action === 'media_l1') {
        const item = getMediaL1(db, String(args.sha256 || '').trim());
        if (!item || item.ok !== true) {
          return asAppResult({ ok: false, error: item?.error || 'Media item not found' }, '', true);
        }
        return asAppResult({ ok: true, item });
      }
      return asAppResult({ ok: false, error: 'Unknown action' }, '', true);
    }
  );

  // App-only tool #2 (hidden from LLM model — manages config, 0600 API keys, policy, IDE setup & reindex)
  server.registerTool(
    'memory_app_settings',
    {
      title: 'CrossMem App Settings',
      description: 'Internal MCP App settings/keys/setup writer (app-only visibility, never echoes raw secrets).',
      inputSchema: {
        action: z.enum([
          'config', 'ui_prefs', 'apply_profile_all', 'add_key', 'toggle_key', 'delete_key', 'enable_all_keys', 'policy',
          'save_connection', 'delete_connection', 'test_provider',
          'save_card', 'history_sync', 'consolidate_memory', 'extract_chronicle', 'retry_turn_job', 'assign_project', 'branch_merge', 'project_link', 'migrate_project',
          'save_bookmark', 'delete_bookmark', 'repair_diagnostics', 'build_bug_report', 'submit_bug_report', 'mark_bug_report_seen', 'reply_bug_report',
          'setup_ide', 'reindex', 'check_update', 'apply_update',
        ]),
        sections: z.array(z.enum(['ui', 'modules', 'chronicle', 'search'])).optional(),
        sourceIde: z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro']).optional(),
        targetIde: z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro', 'all']).optional(),
        uiLang: z.string().optional(),
        lang: z.string().optional(),
        overlayEnabled: z.boolean().optional(),
        wizardCompleted: z.boolean().optional(),
        wizardDeferred: z.boolean().optional(),
        wizardResume: z.enum(['start','verify_auto','verify_manual','connect_auto','connect_manual']).optional(),
        retryTurnId: z.string().min(1).optional(),
        codexTrustBannerDismissed: z.boolean().optional(),
        dismissedIdePrompts: z.array(z.string()).optional(),
        ctxEnabled: z.boolean().optional(),
        ctxTopbarIndicator: z.boolean().optional(),
        ctxAutoAlert: z.boolean().optional(),
        ctxAlertThreshold: z.number().optional(),
        chatWidth: z.enum(['default', 'wide', 'wider', 'full']).optional(),
        panelTheme: z.enum(['native', 'crossmem']).optional(),
        bookmarksEnabled: z.boolean().optional(),
        quotaEnabled: z.boolean().optional(),
        showLangPill: z.boolean().optional(),
        domTranslationEnabled: z.boolean().optional(),
        showSearchButton: z.boolean().optional(),
        showMemoryButton: z.boolean().optional(),
        showBookmarksButton: z.boolean().optional(),
        showContextButton: z.boolean().optional(),
        modules: z.record(z.string(), z.boolean()).optional(),
        smartSearch: z.boolean().optional(),
        graphEnabled: z.boolean().optional(),
        vectorEnabled: z.boolean().optional(),
        vectorModel: z.string().optional(),
        embeddingProvider: z.enum(['onnx', 'ollama', 'gemini']).optional(),
        ollamaEmbedModel: z.string().optional(),
        geminiEmbedModel: z.string().optional(),
        rerankEnabled: z.boolean().optional(),
        rerankEngine: z.enum(['decision', 'ollama', 'llm']).optional(),
        decisionCap: z.number().optional(),
        keyRotation: z.enum(['failover', 'round-robin']).optional(),
        starPromptDone: z.boolean().optional(),
        lastSeenWhatsNewVersion: z.string().optional(),
        autoUpdate: z.boolean().optional(),
        updateChannel: z.enum(['stable', 'beta']).optional(),
        provider: z.enum(['off', 'byok-gemini', 'openrouter', 'openai-compat', 'anthropic', 'ollama', 'native-light', 'cli:agy', 'cli:codex', 'cli:gemini', 'cli:claude']).optional(),
        model: z.string().optional(),
        decisionGate: z.boolean().optional(),
        recordEnabled: z.boolean().optional(),
        radarEnabled: z.boolean().optional(),
        autoSleepDeep: z.boolean().optional(),
        injectMode: z.enum(['every_turn', 'session_start', 'on_demand']).optional(),
        twoPhase: z.boolean().optional(),
        activeConnectionId: z.string().optional(),
        realtimeStopHook: z.boolean().optional(),
        waitForFreshMemory: z.boolean().optional(),
        routing: z.record(z.string(), z.any()).optional(),
        strictWorkspace: z.boolean().optional(),
        enabledSources: z.array(z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'])).optional(),
        openaiBaseUrl: z.string().optional(),
        openaiApiKey: z.string().optional(),
        clearOpenaiKey: z.boolean().optional(),
        anthropicBaseUrl: z.string().optional(),
        anthropicApiKey: z.string().optional(),
        clearAnthropicKey: z.boolean().optional(),
        ollamaUrl: z.string().optional(),
        keyId: z.string().optional(),
        keyLabel: z.string().optional(),
        keyValue: z.string().optional(),
        connectionId: z.string().optional(),
        connectionProtocol: z.enum(['openai-compat', 'anthropic']).optional(),
        connectionLabel: z.string().optional(),
        connectionBaseUrl: z.string().optional(),
        connectionApiKey: z.string().optional(),
        connectionModel: z.string().optional(),
        connectionBackgroundModel: z.string().optional(),
        reenableOnSuccess: z.boolean().optional(),
        projectKey: z.string().optional(),
        sessionUid: z.string().optional(),
        scope: z.enum(['project', 'chat']).optional(),
        hostSource: z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro']).optional(),
        includeExternal: z.boolean().optional(),
        externalSources: z.array(z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro'])).optional(),
        card: z.record(z.string(), z.any()).optional(),
        history: z.record(z.string(), z.any()).optional(),
        consolidate: z.record(z.string(), z.any()).optional(),
        bookmark: z.record(z.string(), z.any()).optional(),
        bookmarkId: z.string().optional(),
        reportId: z.string().optional(),
        userNote: z.string().optional(),
        message: z.string().optional(),
        targetProjectKey: z.string().optional(),
        moveSessionCards: z.boolean().optional(),
        createManual: z.boolean().optional(),
        topicIds: z.array(z.string().min(1)).optional(),
        resolutions: z.record(z.string(), z.any()).optional(),
        switchToProjectScope: z.boolean().optional(),
        linkAction: z.enum(['link', 'unlink']).optional(),
        projectKeyA: z.string().optional(),
        projectKeyB: z.string().optional(),
        setupTarget: z.enum(['antigravity', 'codex', 'claude', 'claude-code', 'claude-desktop', 'opencode', 'kiro']).optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args) => {
      const host = detectMcpHostSource(args.hostSource || '');
      const current = getCfg(host);
      if (args.action === 'apply_profile_all') {
        const srcIde = args.sourceIde || host || 'agy';
        const sections = Array.isArray(args.sections) && args.sections.length ? args.sections : ['chronicle', 'search', 'ui', 'modules'];
        const res = applyProfileToAllIdes(srcIde, sections);
        if (res?.ok && res.appliedSections?.includes('chronicle')) {
          const failure = syncAllIdeHooksForProfile(res.config, 'all', res.config.chronicle);
          if (failure) Object.assign(res, failure);
        }
        return asAppResult(res, '', !res?.ok);
      }
      if (args.action === 'ui_prefs') {
        const result = saveUiProfile(args, host);
        return asAppResult(result, '', !result.ok);
      }
      if (args.action === 'check_update') {
        const st = await checkCrossmemUpdate(current, { channel: args.updateChannel });
        return asAppResult(st);
      }
      if (args.action === 'apply_update') {
        const res = await applyCrossmemUpdate(current, { channel: args.updateChannel });
        return asAppResult({ ...res, updateState: getCachedUpdateState(getCfg()) }, '', !res.ok);
      }
      if (args.action === 'config') {
        const isValidHttpUrl = (u) => {
          const s = String(u || '').trim();
          return s === '' || /^https?:\/\//i.test(s);
        };
        for (const [field, val] of [
          ['openaiBaseUrl', args.openaiBaseUrl],
          ['anthropicBaseUrl', args.anthropicBaseUrl],
          ['ollamaUrl', args.ollamaUrl],
        ]) {
          if (typeof val === 'string' && !isValidHttpUrl(val)) {
            return asAppResult({ ok: false, error: `Invalid ${field}: must start with http:// or https://` }, '', true);
          }
        }
        if (Array.isArray(args.enabledSources) && args.enabledSources.length === 0) {
          return asAppResult({ ok: false, error: 'Select at least one IDE source.' }, '', true);
        }
        const target = profileTarget(args.targetIde, host);
        const prev = target && target !== 'all' ? getCfg(target) : getCfg();
        const chPatch = chronicleProfilePatch(args, prev.chronicle);
        const searchPatch = {};
        if (typeof args.smartSearch === 'boolean') searchPatch.smartSearch = args.smartSearch;
        if (typeof args.graphEnabled === 'boolean') searchPatch.graphEnabled = args.graphEnabled;
        if (typeof args.vectorEnabled === 'boolean') searchPatch.vectorEnabled = args.vectorEnabled;
        if (typeof args.vectorModel === 'string' && args.vectorModel.trim()) searchPatch.vectorModel = args.vectorModel.trim();
        if (args.embeddingProvider === 'onnx' || args.embeddingProvider === 'ollama' || args.embeddingProvider === 'gemini') {
          searchPatch.embeddingProvider = args.embeddingProvider;
        }
        if (typeof args.ollamaEmbedModel === 'string' && args.ollamaEmbedModel.trim()) {
          searchPatch.ollamaEmbedModel = args.ollamaEmbedModel.trim().slice(0, 120);
        }
        if (typeof args.geminiEmbedModel === 'string' && args.geminiEmbedModel.trim()) {
          searchPatch.geminiEmbedModel = args.geminiEmbedModel.trim().slice(0, 120);
        }
        if (typeof args.rerankEnabled === 'boolean') searchPatch.rerankEnabled = args.rerankEnabled;
        if (args.rerankEngine === 'decision' || args.rerankEngine === 'ollama' || args.rerankEngine === 'llm') {
          searchPatch.rerankEngine = args.rerankEngine;
        }
        const modPatch = {};
        if (args.modules && typeof args.modules === 'object') {
          for (const mk of ['smartSearch', 'projectMemoryEnabled', 'smartCompactEnabled', 'quotaEnabled']) {
            if (typeof args.modules[mk] === 'boolean') modPatch[mk] = args.modules[mk];
          }
        }
        const fullPatch = {
          ...(Array.isArray(args.enabledSources) ? { enabledSources: args.enabledSources } : {}),
          ...(typeof args.strictWorkspace === 'boolean' ? { strictWorkspace: args.strictWorkspace } : {}),
          ...(Object.keys(searchPatch).length ? { search: searchPatch } : {}),
          ...(Object.keys(modPatch).length ? { modules: modPatch } : {}),
          ...(Object.keys(chPatch).length ? { chronicle: chPatch } : {}),
        };
        const saved = target === 'all' ? patchAllIdeProfiles(fullPatch)
          : target ? patchIdeProfile(target, fullPatch) : patchConfig(fullPatch);
        const hookFailure = syncAllIdeHooksForProfile(saved, target, chPatch);
        if (hookFailure) return asAppResult(hookFailure, '', true);
        const prevCp = getCustomProviderSettings(saved);
        const normUrl = (u) => String(u || '').trim().replace(/\/+$/, '');
        const cpPatch = {};
        if (typeof args.openaiBaseUrl === 'string' && normUrl(args.openaiBaseUrl) !== normUrl(prevCp.openaiBaseUrl)) {
          cpPatch.openaiBaseUrl = args.openaiBaseUrl;
        }
        if (typeof args.openaiApiKey === 'string' && args.openaiApiKey.trim()) cpPatch.openaiApiKey = args.openaiApiKey.trim();
        if (args.clearOpenaiKey === true) cpPatch.clearOpenaiKey = true;
        if (typeof args.anthropicBaseUrl === 'string' && normUrl(args.anthropicBaseUrl) !== normUrl(prevCp.anthropicBaseUrl)) {
          cpPatch.anthropicBaseUrl = args.anthropicBaseUrl;
        }
        if (typeof args.anthropicApiKey === 'string' && args.anthropicApiKey.trim()) cpPatch.anthropicApiKey = args.anthropicApiKey.trim();
        if (args.clearAnthropicKey === true) cpPatch.clearAnthropicKey = true;
        if (typeof args.ollamaUrl === 'string' && normUrl(args.ollamaUrl) !== normUrl(prevCp.ollamaUrl)) {
          cpPatch.ollamaUrl = args.ollamaUrl;
        }
        let customProvider = prevCp;
        if (Object.keys(cpPatch).length > 0) {
          cpPatch.activeConnectionId = '';
          if (target && target !== 'all') cpPatch.hostIde = target;
          customProvider = saveCustomProviderSettings(cpPatch);
        }
        const latest = opts.config ? saved : getCfg(target === 'all' ? host : target);
        return asAppResult({
          ok: true,
          config: latest, activeProfile: target,
          provider: getProviderStatus(latest),
          customProvider: getCustomProviderSettings(latest),
          hookStatus: getIdeHookStatus(target && target !== 'all' ? target : host || 'agy', { cfg: latest }),
        });
      }
      if (args.action === 'save_connection') {
        const liveModel = String(args.connectionModel || '').trim();
        const backgroundModel = String(args.connectionBackgroundModel || liveModel).trim();
        const res = saveNamedConnection({
          id: args.connectionId || '',
          protocol: args.connectionProtocol || 'openai-compat',
          label: args.connectionLabel || '',
          baseUrl: args.connectionBaseUrl || '',
          apiKey: args.connectionApiKey || '',
          liveModel,
          backgroundModel,
          targetIde: args.targetIde,
          hostSource: args.hostSource || host,
          activate: true,
        });
        const target = profileTarget(args.targetIde, host);
        const latest = getCfg(target);
        return asAppResult({ ...res, customProvider: getCustomProviderSettings(latest), provider: getProviderStatus(latest) }, '', !res.ok);
      }
      if (args.action === 'delete_connection') {
        const res = deleteNamedConnection(args.connectionId || '', {
          targetIde: args.targetIde,
          hostSource: args.hostSource || host,
        });
        const target = profileTarget(args.targetIde, host);
        const latest = getCfg(target);
        return asAppResult({ ...res, customProvider: getCustomProviderSettings(latest), provider: getProviderStatus(latest) }, '', !res.ok);
      }
      if (args.action === 'test_provider') {
        const cfg = getCfg(profileTarget(args.targetIde, host));
        const res = await testProviderConnection(cfg, {
          provider: args.provider || cfg.chronicle?.provider,
          keyId: args.keyId || undefined,
          connectionId: args.connectionId || undefined,
          model: args.model || undefined,
          reenableOnSuccess: Boolean(args.reenableOnSuccess),
          timeoutMs: 45_000,
        });
        return asAppResult({ ...res, hotPool: getHotCliPoolStatus() }, '', !res.ok);
      }
      if (args.action === 'history_sync') {
        const result = await historySyncAction(db, current, args.history || {}, host);
        return asAppResult(result, '', !result.ok);
      }
      if (args.action === 'consolidate_memory') {
        const result = await consolidateMemoryAction(db, current, args.consolidate || {});
        return asAppResult(result, '', !result?.ok);
      }
      if (args.action === 'save_bookmark') {
        const b = args.bookmark && typeof args.bookmark === 'object' ? args.bookmark : {};
        const r = saveBookmark(db, { ...b, source: b.source || host || 'agy' });
        return asAppResult(r, '', !r?.ok);
      }
      if (args.action === 'delete_bookmark') {
        const r = deleteBookmark(db, String(args.bookmarkId || args.bookmark?.id || ''));
        return asAppResult(r, '', !r?.ok);
      }
      if (args.action === 'repair_diagnostics') {
        await wakeDaemonLeaseIfNeeded();
        const { runSelfRepair } = await import('./diagnostics.js');
        const r = await runSelfRepair({ db, cfg: getCfg(), hostSource: detectMcpHostSource('') || host || 'agy', reloadAgy: false });
        return asAppResult(r, '', !r?.ok);
      }
      if (args.action === 'build_bug_report') {
        await wakeDaemonLeaseIfNeeded();
        const { buildAnonymizedBugReport, runSelfDiagnostics } = await import('./diagnostics.js');
        const diag = await runSelfDiagnostics({ db, cfg: getCfg(), hostSource: detectMcpHostSource('') || host || 'agy' });
        return asAppResult(buildAnonymizedBugReport(diag, { userNote: args.userNote || '' }));
      }
      if (args.action === 'submit_bug_report') {
        await wakeDaemonLeaseIfNeeded();
        const { runSelfDiagnostics, submitBugReportToWorker } = await import('./diagnostics.js');
        const diag = await runSelfDiagnostics({ db, cfg: getCfg(), hostSource: detectMcpHostSource('') || host || 'agy' });
        const r = await submitBugReportToWorker(diag, { cfg: getCfg(), userNote: args.userNote || '' });
        return asAppResult(r, '', !r?.ok);
      }
      if (args.action === 'mark_bug_report_seen') {
        const { markBugReportSeen } = await import('./diagnostics.js');
        return asAppResult(markBugReportSeen(String(args.reportId || '')));
      }
      if (args.action === 'reply_bug_report') {
        const { sendBugReportFollowup } = await import('./diagnostics.js');
        const r = await sendBugReportFollowup({ reportId: String(args.reportId || ''), message: String(args.message || '') }, { cfg: getCfg() });
        return asAppResult(r, '', !r?.ok);
      }
      if (args.action === 'save_card') {
        const cardData = args.card && typeof args.card === 'object' ? args.card : {};
        const r = saveChronicleCard(db, current, { ...cardData, actor: 'user:mcp-app' });
        return asAppResult(r, '', !r.ok);
      }
      if (args.action === 'retry_turn_job') {
        return asAppResult(await handleTurnJobs(db, current, detectMcpHostSource('') || host, args, true));
      }
      if (args.action === 'extract_chronicle') {
        const host = detectMcpHostSource(args.hostSource || '');
        const active = resolveActiveSessionContext(args.sessionUid || '', { hostSource: host });
        const sessUid = String(active?.sessionUid || '').trim();
        if (!sessUid) return asAppResult({ ok: false, error: 'No active chat session found.' }, '', true);
        const source = active.source || host;
        const profile = resolveEffectiveConfig(current, source);
        await requestIndexRefresh(db, profile, source);
        const r = await processCompletedTurns(db, profile, {
          projectKey: args.projectKey || active.projectKey, sessionUid: sessUid, source,
        });
        return asAppResult({ ...r, appliedCount: Array.isArray(r?.applied) ? r.applied.length : 0 }, '', !r?.ok);
      }
      if (args.action === 'assign_project') {
        const host = detectMcpHostSource(args.hostSource || '');
        const active = resolveActiveSessionContext(args.sessionUid || '', { hostSource: host });
        const sessUid = String(active?.sessionUid || '').trim();
        const r = reassignSessionProject(db, current, {
          sessionUid: sessUid,
          targetProjectKey: String(args.targetProjectKey || '').trim(),
          moveSessionCards: args.moveSessionCards !== false,
          createManual: Boolean(args.createManual),
        });
        return asAppResult(r, '', !r?.ok);
      }
      if (args.action === 'branch_merge') {
        const host = detectMcpHostSource(args.hostSource || '');
        const active = resolveActiveSessionContext(args.sessionUid || '', { hostSource: host });
        const sessUid = String(active?.sessionUid || '').trim();
        const pk = String(args.projectKey || active?.projectKey || '').trim();
        const r = mergeBranchToProject(db, current, {
          projectKey: pk,
          sessionUid: sessUid,
          topicIds: args.topicIds,
          resolutions: args.resolutions || {},
          switchToProjectScope: args.switchToProjectScope !== false,
        });
        return asAppResult(r, '', !r?.ok);
      }
      if (args.action === 'project_link') {
        const fn = args.linkAction === 'unlink' ? unlinkProjectsManually : linkProjectsManually;
        const r = fn(db, current, args.projectKeyA || '', args.projectKeyB || '');
        return asAppResult(r, '', !r?.ok);
      }
      if (args.action === 'migrate_project') {
        const host = detectMcpHostSource(args.hostSource || '');
        const active = resolveActiveSessionContext(args.sessionUid || '', { hostSource: host });
        const sessUid = String(active?.sessionUid || '').trim();
        const targetPk = String(args.targetProjectKey || '').trim();
        const moved = reassignSessionProject(db, current, {
          sessionUid: sessUid,
          targetProjectKey: targetPk,
          moveSessionCards: args.moveSessionCards !== false,
          createManual: Boolean(args.createManual),
        });
        if (!moved?.ok) return asAppResult(moved || { ok: false, error: 'Failed to move session' }, '', true);
        const brief = compileProjectMigrationBrief(db, current, {
          sessionUid: sessUid,
          projectKey: moved.projectKey || targetPk,
          targetProjectLabel: moved.projectLabel || targetPk,
        });
        return asAppResult({
          ok: true,
          nativeCreated: false,
          projectKey: moved.projectKey,
          projectLabel: moved.projectLabel,
          movedCards: Number(moved.movedCards || 0),
          briefPrompt: brief?.prompt || brief?.briefPrompt || '',
        });
      }
      if (args.action === 'add_key') {
        const res = manageGeminiKey({
          action: 'add',
          label: args.keyLabel,
          keyValue: args.keyValue,
          targetIde: args.targetIde,
        }, { host });
        return asAppResult(res, '', !res.ok);
      }
      if (args.action === 'toggle_key') {
        const res = manageGeminiKey({ action: 'toggle', id: args.keyId }, { host });
        return asAppResult(res, '', !res.ok);
      }
      if (args.action === 'delete_key') {
        const res = manageGeminiKey({ action: 'remove', id: args.keyId }, { host });
        return asAppResult(res, '', !res.ok);
      }
      if (args.action === 'enable_all_keys') {
        const res = manageGeminiKey({ action: 'enable-all' }, { host });
        return asAppResult(res, '', !res.ok);
      }
      if (args.action === 'policy') {
        const pk = String(args.projectKey || '').trim();
        if (!pk || pk === 'all') return asAppResult({ ok: false, error: 'projectKey is required' }, '', true);
        const extList = Array.isArray(args.externalSources) ? args.externalSources : undefined;
        const incExt = typeof args.includeExternal === 'boolean'
          ? args.includeExternal
          : (extList ? extList.length > 0 : undefined);
        const res = setChronicleMemoryPolicy(
          {
            projectKey: pk,
            ...(args.sessionUid ? { sessionUid: args.sessionUid } : {}),
            ...(args.scope ? { scope: args.scope } : {}),
            ...(args.hostSource ? { hostSource: args.hostSource } : {}),
            ...(typeof incExt === 'boolean' ? { includeExternal: incExt } : {}),
            ...(extList ? { externalSources: extList } : {}),
          },
          { cfg: current }
        );
        if (!res || !res.ok) {
          return asAppResult({ ok: false, error: res?.error || 'Failed to update policy' }, '', true);
        }
        return asAppResult({ ok: true, policy: res.policy });
      }
      if (args.action === 'setup_ide') {
        if (!args.setupTarget) return asAppResult({ ok: false, error: 'setupTarget is required' }, '', true);
        const res = setupProfileApps({
          targets: [args.setupTarget],
          binScript: BIN_SCRIPT_PATH,
        });
        return asAppResult({ ok: res.ok, error: res.error, result: res, desktopApps: detectDesktopApps(getCfg()) }, '', !res.ok);
      }
      if (args.action === 'reindex') {
        const rep = indexAllSources(db, current, { force: false });
        lastSyncMs = Date.now();
        return asAppResult({ ok: true, elapsedMs: rep.elapsedMs, totals: rep.totals });
      }
      return asAppResult({ ok: false, error: 'Unknown action' }, '', true);
    }
  );

  // App-only tool #3 (hidden from LLM model — Smart /compact analyzer right inside the IDE!)
  server.registerTool(
    'memory_app_compact',
    {
      title: 'CrossMem Smart Compact',
      description: 'Internal MCP App Smart /compact builder (app-only visibility).',
      inputSchema: {
        action: z.enum(['analyze', 'compile']),
        sessionUid: z.string().optional(),
        hostSource: z.enum(['agy', 'codex', 'claude', 'opencode', 'kiro']).optional(),
        useAi: z.boolean().optional(),
        isNewEmptyChat: z.boolean().optional(),
        model: z.string().optional(),
        allowFallback: z.boolean().optional(),
        forceRefresh: z.boolean().optional(),
        force: z.boolean().optional(),
        fullSession: z.boolean().optional(),
        autoDescribeMedia: z.boolean().optional(),
        mediaEnrichLimit: z.number().int().min(0).max(48).optional(),
        useDecisionTriage: z.boolean().optional(),
        useCache: z.boolean().optional(),
        workspace: z.string().optional(),
        lang: z.enum(['ru', 'en']).optional(),
        plan: z.record(z.string(), z.any()).optional(),
        overrides: z.record(z.string(), z.any()).optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args) => {
      const host = detectMcpHostSource(args.hostSource || '');
      const cfg = getCfg(host);
      if (args.action === 'compile') {
        const result = compileCompact(args);
        return asAppResult(result, '', !result.ok);
      }
      const active = resolveActiveSessionContext(args.sessionUid, {
        hostSource: host, workspace: args.workspace, isNewEmptyChat: args.isNewEmptyChat,
      });
      const result = await analyzeCompact(db, cfg, {
        ...args, sessionUid: active?.sessionUid || '', hostSource: host, isNewEmptyChat: active?.isNewEmptyChat,
      }, { fetchImpl: opts.fetchImpl });
      return asAppResult(result, '', !result.ok);
    }
  );

  return { server, db, dbPath };
}

export async function startStdioMcpServer(opts = {}) {
  let daemonLease = null;
  const { server, db } = createCrossmemServer({
    ...opts,
    ensureDaemonLease: async () => (daemonLease ? daemonLease.heartbeatNow().catch(() => null) : null),
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  if (opts.disableCliBroker !== true) {
    startHotCliBroker().catch(() => {});
  }
  // Keep bundled SKILL.md + lazy references/*.md fresh across detected IDEs on real user runtime (never in isolated temp-dir tests)
  if (!process.env.CROSSMEM_HOME && process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && opts.skipSkillSync !== true) {
    try { syncBundledCrossmemSkills(); } catch {}
  }
  // Demand-driven Multi-IDE Core Daemon lease:
  // Any IDE MCP server (AntiGravity, Codex, Claude) wakes ONE external CrossMem Core Daemon on demand,
  // holds a live PID lease with heartbeat & self-healing respawn, and releases it cleanly on IDE exit.
  const shouldUseCoreDaemon = opts.disableCoreDaemon !== true
    && process.env.CROSSMEM_NO_DAEMON !== '1'
    && (!process.env.CROSSMEM_HOME || opts.enableCoreDaemon === true || process.env.CROSSMEM_ENABLE_DAEMON === '1');
  if (shouldUseCoreDaemon) {
    try {
      daemonLease = startCoreDaemonLeaseClient({
        port: Number(opts.coreDaemonPort || process.env.CROSSMEM_DAEMON_PORT || DEFAULT_CORE_DAEMON_PORT),
        binScript: BIN_SCRIPT_PATH,
        clientKind: opts.clientKind || detectMcpClientKind(),
        host: opts.host || '',
        autoRespawn: true,
        ...(opts.heartbeatMs ? { heartbeatMs: opts.heartbeatMs } : {}),
        ...(opts.idleGraceMs ? { idleGraceMs: opts.idleGraceMs } : {}),
      });
    } catch {}
  }
  let cleaningUp = false;
  const cleanup = async () => {
    if (cleaningUp) return;
    cleaningUp = true;
    try { await daemonLease?.stop?.(); } catch {}
    try { stopHotCliBroker(); } catch {}
    try { db.close(); } catch {}
    process.exit(0);
  };
  process.on('SIGINT', () => { void cleanup(); });
  process.on('SIGTERM', () => { void cleanup(); });
  process.stdin.on('end', () => { void cleanup(); });
}
