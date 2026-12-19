import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.PORT || 3000);
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!['GET', 'HEAD'].includes(req.method) || !['/', '/index.html'].includes(url.pathname)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const doc = await readFile(new URL('../index.html', import.meta.url));
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': doc.length,
      'Cache-Control': 'no-cache',
    });
    res.end(doc);
  } catch (err) {
    console.error(err);
    res.writeHead(500).end('Build unavailable.');
  }
}).listen(port, '0.0.0.0', () => console.log('Serving the game on port ' + port));
