// A portable copy for local file URLs. Keep the deployed site code-split.
import { build } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

const { output } = await build({
  build: {
    write: false,
    assetsInlineLimit: Infinity,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const chunks = output.filter(file => file.type === 'chunk');
const styles = output.filter(file => file.fileName.endsWith('.css'));
assert.equal(chunks.length, 1);
assert.equal(styles.length, 1);
const js = chunks[0].code.replace(/<\/script/gi, '<\\/script');
const css = styles[0].source;
let html = output.find(file => file.fileName === 'index.html').source;
html = html
  .replace(/<script [^>]*src="[^"]+\.js"[^>]*><\/script>/, () => `<script type="module">${js}</script>`)
  .replace(/<link [^>]*href="[^"]+\.css"[^>]*>/, () => `<style>${css}</style>`);
assert.ok(html.includes(js) && html.includes(css), 'Missing application code or styles');
for (const [, url] of css.matchAll(/url\(["']?([^"')]+)/g)) {
  assert.ok(url.startsWith('data:'), 'Expected inline assets');
}

for (const [path, mime] of [
  ['brand/horizontal-navy.svg', 'image/svg+xml'], ['favicon.svg', 'image/svg+xml'],
  ['favicon.ico', 'image/x-icon'], ['apple-touch-icon.png', 'image/png'],
]) {
  const data = await readFile('src/public/' + path, 'base64');
  html = html.replaceAll('"/' + path + '"', '"data:' + mime + ';base64,' + data + '"');
}

const notices = ['MakerNik Maze Generator by Nik Chaphalkar\n' + await readFile('LICENSE', 'utf8')];
for (const path of [
  'three/LICENSE', 'pdf-lib/LICENSE.md', '@pdf-lib/standard-fonts/LICENSE.md',
  '@pdf-lib/upng/LICENSE', 'pako/LICENSE', 'tslib/LICENSE.txt',
  '@fontsource/space-grotesk/LICENSE', '@fontsource/ibm-plex-sans/LICENSE', '@fontsource/ibm-plex-mono/LICENSE',
]) {
  notices.push(path + '\n' + await readFile('node_modules/' + path, 'utf8'));
}
const licenses = notices.join('\n\n').replace(/<\/script/gi, '<\\/script');
html = html.replace('</body>', () => `<script type="text/plain" id="licenses">${licenses}</script></body>`);
await mkdir('dist-offline', { recursive: true });
await writeFile('dist-offline/MazeMaker.html', html);
console.log('Created dist-offline/MazeMaker.html');
