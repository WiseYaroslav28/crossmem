'use strict';
// One list of sources for the Web UI, desktop panels and offline MCP App.
// The installed runtime does not need a build toolchain.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const api = 1;
const capabilities = Object.freeze({ bookmarks: 1, desktop: 1 });
const start = '// ===== [CrossMem shared UI start v1] =====';
const end = '// ===== [CrossMem shared UI end v1] =====';
const views = ['history', 'chronicle', 'search', 'context', 'compact', 'settings', 'wizard', 'chat_settings'];
const styles = ['ui/shared.css', 'ui/chronicle.css', 'ui/styles-settings.css', 'ui/search.css'];
const uiFiles = ['unified_ui.js', ...styles, ...views.map(name => 'ui/' + name + '.js')];
const desktopModules = ['topbar_actions.js', 'desktop_ui.js', 'bookmark_ui.js', 'compact_transport.js'];
const desktopFiles = [...desktopModules, ...uiFiles];
const agyFiles = [...desktopFiles, 'ui_i18n.js', 'http_adapter.js', 'agy_adapter.js'];
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n');

function stamp(dir, files) {
  return files.map(file => {
    const st = fs.statSync(path.join(dir, file));
    return [st.size, st.mtimeMs, st.ctimeMs].join(':');
  }).join('|');
}

// The view functions share a private controller closure. Insert only at named
// slots. Do not parse functions out of an HTML page or expose them on window.
function unifiedSource(dir = __dirname) {
  let result = read(dir, 'unified_ui.js');
  for (const name of views) {
    const chunks = result.split('    // @crossmem-view ' + name + '\n');
    if (chunks.length !== 2) throw Error('Missing or repeated view slot: ' + name);
    const body = read(dir, 'ui/' + name + '.js').trimEnd();
    // A watcher can fire halfway through replacing the views during an upgrade.
    // Keep serving the previous bundle until all controller entry points exist.
    const required = name === 'history' ? ['historyButton', 'historyPanel'] :
      ['render' + name.split('_').map(part => part[0].toUpperCase() + part.slice(1)).join('') + 'View'];
    if (required.some(fn => !body.includes('function ' + fn + '('))) {
      throw new SyntaxError('Incomplete panel view: ' + name);
    }
    result = chunks[0] + body + '\n' + chunks[1];
  }
  const css = styles.map(file => {
    const content = read(dir, file);
    if (!content.trim()) throw Error('Missing panel styles: ' + file);
    return content;
  }).join('\n');
  if (!result.includes('/* @crossmem-styles */')) throw Error('Missing common styles slot');
  return result.replace('/* @crossmem-styles */', () => '` + ' + JSON.stringify(css) + ' + `');
}

function desktopSource(dir = __dirname) {
  return [...desktopModules.map(file => read(dir, file)), unifiedSource(dir)].join('\n;\n');
}

function agyPanel(dir = __dirname) {
  const dictionary = read(dir, 'ui_i18n.js').replace(/^export (?=const |function )/gm, '');
  const i18n = vm.runInNewContext(dictionary + '\nrenderBrowserI18nScript();', Object.create(null), {
    filename: 'ui_i18n.js', timeout: 5000, contextCodeGeneration: { strings: false, wasm: false },
  });
  const body = [...desktopModules.map(file => read(dir, file)), 'function installCrossmemUi() {',
    i18n, unifiedSource(dir), '}', read(dir, 'http_adapter.js'), read(dir, 'agy_adapter.js')].join('\n');
  for (const entry of ['mountCrossmemUnifiedUi','mountAgyCrossmemPanel','createCrossmemHttpAdapter','bindCrossmemTopbar','createCrossmemBookmarks','createCrossmemBookmarkStore','createCrossmemBookmarkMirror','createButtons','contextAlert','quotaPanel','panelController','smartCompactSlash','welcomeToast','starToast']) {
    if (!body.includes('function ' + entry + '(')) throw Error('Missing panel entry: ' + entry);
  }
  const hash = crypto.createHash('sha256').update(body).digest('hex');
  const code = [start, 'window.__agy_crossmem_panel_hash = "' + hash + '";', body, end].join('\n');
  new vm.Script(code, { filename: 'crossmem-agy-panel.js' });
  return { api, code, hash };
}

function replacePanel(shell, panel) {
  const from = shell.indexOf(start);
  const to = shell.indexOf(end);
  if (panel.api !== api || from < 0 || to < from || from !== shell.lastIndexOf(start) || to !== shell.lastIndexOf(end)) {
    throw Error('The AntiGravity shell does not support CrossMem panel API ' + api);
  }
  const code = shell.slice(0, from) + panel.code + shell.slice(to + end.length);
  new vm.Script(code, { filename: 'localization_injected.js' });
  return code;
}

function createAgyDelivery() {
  let previous;
  return function deliver(shell, dir = __dirname) {
    const key = stamp(dir, agyFiles);
    if (previous?.shell === shell && previous.key === key) return previous;
    const panel = agyPanel(dir);
    const content = replacePanel(shell, panel);
    if (key !== stamp(dir, agyFiles)) throw Error('CrossMem changed while preparing the panel');
    previous = { shell, key, hash: panel.hash, content };
    return previous;
  };
}

module.exports = { api, capabilities, start, end, uiFiles, desktopFiles, agyFiles, stamp, unifiedSource, desktopSource,
  agyPanel, replacePanel, createAgyDelivery };
