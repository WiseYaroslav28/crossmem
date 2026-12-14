/**
 * Single source of truth for all supported AI IDEs / Agents in CrossMem.
 * Eliminates hardcoded IDE lists across config, settings, hooks, setup, diagnostics, MCP, and UI.
 * Any new parser added to `src/parsers/` MUST be registered here (enforced by `test/ide_parity_contract.test.js`).
 */

export const IDE_CAPABILITIES = Object.freeze({
  agy: Object.freeze({
    id: 'agy',
    appKey: 'antigravity',
    settingsScope: 'ide:antigravity',
    label: 'AntiGravity',
    shortLabel: 'AGY',
    desktopLabel: 'AntiGravity',
    parserFile: 'antigravity.js',
    beta: false,
    aliases: Object.freeze(['agy', 'antigravity', 'mcp-agy', 'antigravity-ide']),
    capabilities: Object.freeze({
      parser: true,
      mcp: true,
      skills: true,
      hooks: true,
      hookEngine: 'agy-hooks-json',
      hookEvents: Object.freeze(['SessionStart', 'PreInvocation', 'Stop']),
      hookRequiresTrustApproval: false,
      postCompactReinject: true,
      nativeTopbar: 'features-or-sidecar',
      quotaBar: true,
      bookmarksInChat: true,
      hostDomTranslation: true,
    }),
  }),
  codex: Object.freeze({
    id: 'codex',
    appKey: 'codex',
    settingsScope: 'ide:codex',
    label: 'Codex',
    shortLabel: 'Codex',
    desktopLabel: 'Codex Desktop / CLI',
    parserFile: 'codex.js',
    beta: false,
    aliases: Object.freeze(['codex', 'mcp-codex', 'codex-desktop', 'codex-cli']),
    capabilities: Object.freeze({
      parser: true,
      mcp: true,
      skills: true,
      hooks: true,
      hookEngine: 'codex-hooks-json',
      hookEvents: Object.freeze(['SessionStart', 'UserPromptSubmit', 'PostCompact', 'Stop']),
      hookRequiresTrustApproval: true,
      postCompactReinject: true,
      nativeTopbar: 'cdp-zero-patch',
      quotaBar: true,
      bookmarksInChat: true,
      hostDomTranslation: false,
    }),
  }),
  claude: Object.freeze({
    id: 'claude',
    appKey: 'claude',
    settingsScope: 'ide:claude',
    label: 'Claude',
    shortLabel: 'Claude',
    desktopLabel: 'Claude Desktop / Code',
    parserFile: 'claude.js',
    beta: false,
    aliases: Object.freeze(['claude', 'mcp-claude', 'claude-code', 'claude-desktop']),
    capabilities: Object.freeze({
      parser: true,
      mcp: true,
      skills: true,
      hooks: true,
      hookEngine: 'claude-settings-json',
      hookEvents: Object.freeze(['SessionStart', 'SessionStart:compact', 'UserPromptSubmit', 'Stop']),
      hookRequiresTrustApproval: false,
      postCompactReinject: true,
      nativeTopbar: 'mcp-app-only',
      quotaBar: false,
      bookmarksInChat: false,
      hostDomTranslation: false,
    }),
  }),
  opencode: Object.freeze({
    id: 'opencode',
    appKey: 'opencode',
    settingsScope: 'ide:opencode',
    label: 'OpenCode',
    shortLabel: 'OpenCode',
    desktopLabel: 'OpenCode Desktop',
    parserFile: 'opencode.js',
    beta: false,
    aliases: Object.freeze(['opencode', 'open-code', 'mcp-opencode', 'opencode-desktop']),
    capabilities: Object.freeze({
      parser: true,
      mcp: true,
      skills: true,
      hooks: true,
      hookEngine: 'opencode-plugin-js',
      hookEvents: Object.freeze(['experimental.chat.messages.transform', 'session.idle', 'experimental.session.compacting', 'session.hook:compaction']),
      hookRequiresTrustApproval: false,
      postCompactReinject: false,
      nativeTopbar: 'asar-patch',
      quotaBar: true,
      bookmarksInChat: true,
      hostDomTranslation: false,
    }),
  }),
  kiro: Object.freeze({
    id: 'kiro',
    appKey: 'kiro',
    settingsScope: 'ide:kiro',
    label: 'Kiro',
    shortLabel: 'Kiro',
    desktopLabel: 'Kiro IDE / CLI',
    parserFile: 'kiro.js',
    beta: true,
    aliases: Object.freeze(['kiro', 'kiro-ide', 'kiro-cli', 'mcp-kiro']),
    capabilities: Object.freeze({
      parser: true,
      mcp: true,
      skills: true,
      hooks: true,
      hookEngine: 'kiro-hooks-json',
      hookEvents: Object.freeze(['UserPromptSubmit', 'Stop']),
      hookRequiresTrustApproval: false,
      postCompactReinject: false,
      nativeTopbar: 'mcp-app-only',
      quotaBar: false,
      bookmarksInChat: false,
      hostDomTranslation: false,
    }),
  }),
});

export const IDE_IDS = Object.freeze(Object.keys(IDE_CAPABILITIES));
// Integration maturity is independent of the installed package's update channel.
// Preserve the full registry for search, existing profiles and explicit setup.
export const PRIMARY_IDE_IDS = Object.freeze(IDE_IDS.filter(id => !IDE_CAPABILITIES[id].beta));
export const IDE_APP_KEYS = Object.freeze(IDE_IDS.map((id) => IDE_CAPABILITIES[id].appKey));

const ALIAS_TO_ID = new Map();
for (const entry of Object.values(IDE_CAPABILITIES)) {
  ALIAS_TO_ID.set(entry.id, entry.id);
  ALIAS_TO_ID.set(entry.appKey, entry.id);
  ALIAS_TO_ID.set(entry.settingsScope, entry.id);
  for (const a of entry.aliases) {
    ALIAS_TO_ID.set(a, entry.id);
  }
}

/**
 * Normalizes any IDE identifier (`antigravity`, `ide:agy`, `mcp-codex`, `claude-code`,
 * `open-code`, `kiro-cli`, etc.) to its canonical IDE ID (`agy|codex|claude|opencode|kiro`) or `''`.
 */
export function normalizeIdeId(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (ALIAS_TO_ID.has(s)) return ALIAS_TO_ID.get(s);
  const stripped = s.replace(/^(?:ide:|mcp-)/, '');
  if (ALIAS_TO_ID.has(stripped)) return ALIAS_TO_ID.get(stripped);
  if (stripped.startsWith('antigravity') || stripped === 'agy') return 'agy';
  if (stripped.startsWith('codex')) return 'codex';
  if (stripped.startsWith('claude')) return 'claude';
  if (stripped.startsWith('opencode') || stripped.startsWith('open-code')) return 'opencode';
  if (stripped.startsWith('kiro')) return 'kiro';
  return '';
}

export function ideIdToAppKey(raw) {
  const id = normalizeIdeId(raw);
  return id ? IDE_CAPABILITIES[id].appKey : '';
}

export function ideIdToSettingsScope(raw) {
  const id = normalizeIdeId(raw);
  return id ? IDE_CAPABILITIES[id].settingsScope : '';
}

export function getIdeCapability(raw) {
  const id = normalizeIdeId(raw);
  return id ? IDE_CAPABILITIES[id] : null;
}

export function listIdeCapabilities() {
  return IDE_IDS.map((id) => IDE_CAPABILITIES[id]);
}

export function getIdeLabel(raw, field = 'label') {
  const cap = getIdeCapability(raw);
  if (!cap) return String(raw || '');
  return String(cap[field] || cap.label);
}
