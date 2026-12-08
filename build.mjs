import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const template = await readFile('index.html', 'utf8');
const languages = ['de', 'en'];
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Only the unqualified home URL negotiates a language. Shared language links are stable.
const redirect = `<script>
  let preferred;
  try { preferred = localStorage.getItem('brunnenweg.language'); } catch {}
  const supported = ['de', 'en'];
  if (!supported.includes(preferred)) {
    preferred = (navigator.languages || [navigator.language])
      .map(tag => tag.toLowerCase().split('-')[0]).find(lang => supported.includes(lang)) || 'en';
  }
  location.replace('/' + preferred + '/' + location.search + location.hash);
</script>`;

await mkdir('dist', { recursive: true });
const assets = ['style.css', 'app.js', 'location.mjs', 'note-helper.js', 'photo.js', 'manifest.webmanifest',
  'icons/brunnenweg-192.png', 'icons/brunnenweg-512.png'];
await mkdir('dist/icons', { recursive: true });
for (const asset of assets) await copyFile(asset, 'dist/' + asset);

// Host every runtime asset on this origin. Only the build contacts Mozilla.
const modelDir = 'dist/mt/v1';
const engine = 'node_modules/@browsermt/bergamot-translator';
await mkdir(modelDir, { recursive: true });
await cp(engine + '/worker', modelDir + '/worker', { recursive: true });
await copyFile(engine + '/translator.js', modelDir + '/translator.js');
for (const name of ['NOTICE.txt', 'LICENSE.txt']) await copyFile('translation/' + name, modelDir + '/' + name);
const files = JSON.parse(await readFile('translation/files.json', 'utf8'));
const registry = {};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
await Promise.all(Object.entries(files).map(async ([part, spec]) => {
  const path = modelDir + '/' + spec.file;
  let bytes = await readFile(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!bytes || sha256(bytes) !== spec.sha256) {
    const url = 'https://firefox-settings-attachments.cdn.mozilla.net/main-workspace/translations-models/' + spec.attachment;
    const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error('Model download failed: ' + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
    if (sha256(bytes) !== spec.sha256) throw new Error('Model checksum mismatch: ' + spec.file);
    await writeFile(path, bytes);
  }
  registry[part] = { name: '/mt/v1/' + spec.file, expectedSha256Hash: spec.sha256, size: bytes.length };
}));
await writeFile(modelDir + '/registry.json', JSON.stringify({ ende: registry }));
for (const lang of languages) {
  const copy = JSON.parse(await readFile('locales/' + lang + '.json', 'utf8'));
  const values = { ...copy, lang, deCurrent: lang === 'de' ? 'page' : 'false', enCurrent: lang === 'en' ? 'page' : 'false' };
  const html = template.replace(/{{(\w+)}}/g, (_, key) => {
    if (typeof values[key] !== 'string') throw new Error('Missing ' + lang + ' translation for ' + key);
    return escape(values[key]);
  });
  await mkdir('dist/' + lang, { recursive: true });
  await writeFile('dist/' + lang + '/index.html', html.replace('<!-- language redirect -->', ''));
  if (lang === 'en') await writeFile('dist/index.html', html.replace('<!-- language redirect -->', redirect));
}

const worker = await readFile('sw.js', 'utf8');
const version = createHash('sha256').update(worker);
const offlineFiles = ['/', '/de/', '/en/', ...assets.map(path => '/' + path)];
for (const path of offlineFiles) {
  const file = 'dist' + path + (path.endsWith('/') ? 'index.html' : '');
  version.update(path).update(await readFile(file));
}
await writeFile('dist/sw.js', worker.replace('{{version}}', version.digest('hex').slice(0, 16))
  .replace('{{files}}', JSON.stringify(offlineFiles)));
