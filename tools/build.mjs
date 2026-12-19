import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// Bundle even the lazy imports into the document. Opening index.html from disk
// and hosting it under a GitHub Pages subdirectory must work equally well.
export async function documentFor({ test = false } = {}) {
  const { outputFiles } = await build({
    entryPoints: ['src/main.js'],
    bundle: true,
    write: false,
    outfile: 'app.js',
    format: 'iife',
    platform: 'browser',
    target: 'es2021',
    minify: !test,
    legalComments: 'none',
    define: { __TEST__: String(test) },
    loader: { '.woff2': 'dataurl', '.webp': 'dataurl', '.svg': 'text' },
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
  return html
    .replace('<!--styles-->', () => '<style>' + asset('.css') + '</style>')
    .replace(
      '<!--app-->',
      () => '<script>' + asset('.js') + '</script>\n<!--\n' + licenses.join('\n') + '\n-->'
    );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = await documentFor();
  await writeFile('index.html', html);
  console.log('Built index.html (' + Buffer.byteLength(html) + ' bytes)');
}
