// Build the offline MCP App from the same renderer that serves local panels.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import uiBundle from '../src/ui_bundle.cjs';

const uiTools = new URL('../dev/ui-tools/package.json', import.meta.url);
const { build } = createRequire(uiTools)('esbuild');
const root = fileURLToPath(new URL('../', import.meta.url));
const { outputFiles } = await build({
  absWorkingDir: root, entryPoints: ['scripts/mcp_app_client.js'],
  nodePaths: [path.join(root, 'dev/ui-tools/node_modules'), ...(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)],
  plugins: [{
    name: 'crossmem-shared-ui',
    setup(builder) {
      builder.onLoad({ filter: /[\\/]unified_ui\.js$/ }, () => ({ contents: uiBundle.unifiedSource() }));
    },
  }],
  platform: 'browser', format: 'iife', bundle: true, minify: true, charset: 'utf8',
  legalComments: 'inline', write: false,
});
const body = outputFiles[0].text;
if (/<\/script/i.test(body)) throw Error('Unexpected closing script tag in the app bundle');
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>CrossMem — Shared Local Memory</title>
</head>
<body>
<div id="app"></div>
<script>
${body}
</script>
</body>
</html>
`;
const output = path.join(root, 'src/mcp_app.html');
if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8').replace(/\r\n/g, '\n') !== html) {
    throw Error('The MCP App is stale. Run npm run build:ui.');
  }
} else {
  fs.writeFileSync(output, html);
}
const panel = uiBundle.agyPanel();
console.log('CrossMem UI ready (AntiGravity API %s, fingerprint %s)', panel.api, panel.hash.slice(0, 12));
