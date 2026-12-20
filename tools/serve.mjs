import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

const web = new URL('../.artifacts/web/', import.meta.url);
const offline = new URL('../index.html', import.meta.url);
const port = Number(process.env.PORT || 3000);

// Safari and mobile browsers use byte ranges to buffer and seek in MP3s.
function rangeFor(header, size) {
  if (!header) return [0, size - 1];
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end ? [start, end] : null;
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const studio = ['/studio.html', '/studio23.html'].includes(pathname);
  const song = /^\/music\/[A-Z0-9]+\.mp3$/.test(pathname);
  if (
    !['GET', 'HEAD'].includes(req.method) ||
    (!song && !studio && !['/', '/index.html'].includes(pathname))
  ) {
    res.writeHead(404).end();
    return;
  }
  try {
    let path = new URL(song || studio ? pathname.slice(1) : 'index.html', web);
    if (!song && !(await stat(path).catch(() => null)))
      path = studio ? new URL(pathname.slice(1), offline) : offline;
    const { size } = await stat(path);
    const range = song && req.headers.range;
    const bounds = rangeFor(range, size);
    if (!bounds) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end();
      return;
    }
    const [start, end] = bounds;
    res.writeHead(range ? 206 : 200, {
      'Content-Type': song ? 'audio/mpeg' : 'text/html; charset=utf-8',
      'Content-Length': end - start + 1,
      'Cache-Control': song ? 'private, max-age=31536000, immutable' : 'no-cache',
      ...(song && { 'Accept-Ranges': 'bytes' }),
      ...(range && { 'Content-Range': 'bytes ' + start + '-' + end + '/' + size }),
    });
    if (req.method === 'HEAD') return res.end();
    await pipeline(createReadStream(path, { start, end }), res);
  } catch (error) {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Build unavailable.');
  }
}).listen(port, '0.0.0.0', () => console.log('Serving the game on port ' + port));
