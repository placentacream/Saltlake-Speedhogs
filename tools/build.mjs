import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { editionFor } from './edition.mjs';

// The playable branch includes Copper Pass. A custom pack replaces that
// slot, leaving the original races available in the same menu.
export async function defaultEdition() {
  const data = JSON.parse(await readFile('examples/copper-pass.json', 'utf8'));
  const poster = await readFile('src/title/copper.webp', 'base64');
  return { ...editionFor(data), poster: 'data:image/webp;base64,' + poster };
}

// Bundle workers separately so the standalone document keeps working offline
// and worker references survive identifier minification.
async function workerSource(entry) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2021',
    minify: true,
    legalComments: 'none',
    loader: { '.json': 'text' },
  });
  return JSON.stringify(outputFiles[0].text);
}

// Bundle even the lazy imports into the document. Opening index.html from disk
// and hosting it under a GitHub Pages subdirectory must work equally well.
export async function webBuild({ test = false, edition } = {}) {
  if (edition === undefined) edition = await defaultEdition();
  // package.json holds the only copy of the version number.
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const { outputFiles } = await build({
    entryPoints: ['src/main.js'],
    bundle: true,
    write: false,
    outfile: 'app.js',
    assetNames: 'music/[hash]',
    format: 'iife',
    platform: 'browser',
    target: 'es2021',
    minify: !test,
    legalComments: 'none',
    define: {
      __TEST__: String(test),
      __PARK_WORKER__: await workerSource('src/park/mesh-worker.js'),
      __ISLAND_WORKER__: await workerSource('src/island/mesh-worker.js'),
      __EDITION__: JSON.stringify(edition),
      __VERSION__: JSON.stringify(version),
    },
    loader: { '.json': 'text', '.mp3': 'file', '.woff2': 'dataurl', '.webp': 'dataurl', '.svg': 'text' },
  });
  const asset = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;
  const licenses = await Promise.all(
    [
      'node_modules/three/LICENSE',
      'node_modules/@fontsource/barlow/LICENSE',
      'node_modules/@fontsource/barlow-condensed/LICENSE',
    ].map((file) => readFile(file, 'utf8'))
  );
  licenses.push((await readFile('src/vendor/cannon.js', 'utf8')).match(/\/\*[\s\S]+?\*\//)[0]);
  const html = await readFile('src/index.html', 'utf8');
  const page = html
    .replaceAll('__VERSION__', version)
    .replace('<!--styles-->', () => '<style>' + asset('.css') + '</style>')
    .replace(
      '<!--app-->',
      () => '<script>' + asset('.js') + '</script>\n<!--\n' + licenses.join('\n') + '\n-->'
    );

  // Both builds use the same original recordings. A hosted game can start
  // immediately and stream one song at a time. The portable copy embeds them.
  const songs = new Map();
  for (const file of outputFiles) {
    if (file.path.endsWith('.mp3')) songs.set('music/' + basename(file.path), Buffer.from(file.contents));
  }
  return { page, songs };
}

function standalone({ page, songs }) {
  for (const [path, contents] of songs) {
    if (!page.includes('./' + path)) throw Error('Missing track reference ' + path);
    page = page.replaceAll('./' + path, 'data:audio/mpeg;base64,' + contents.toString('base64'));
  }
  return page;
}

export async function documentFor(options) {
  return standalone(await webBuild(options));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const web = await webBuild();
  const html = standalone(web);
  await mkdir('.artifacts/web/music', { recursive: true });
  for (const [path, contents] of web.songs) await writeFile('.artifacts/web/' + path, contents);
  await writeFile('.artifacts/web/index.html', web.page);
  for (const studio of ['studio.html', 'studio23.html']) await copyFile(studio, '.artifacts/web/' + studio);
  await writeFile('index.html', html);
  console.log('Built index.html (' + Buffer.byteLength(html) + ' bytes)');
}
