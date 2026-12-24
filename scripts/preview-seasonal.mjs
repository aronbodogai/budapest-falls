import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['preview.html', 'text/html']],
  ['/gallery', ['gallery.html', 'text/html']],
  ['/preview.mjs', ['preview.mjs', 'text/javascript']],
  ['/calendar.mjs', ['calendar.mjs', 'text/javascript']],
  ['/decorate.mjs', ['decorate.mjs', 'text/javascript']],
  ['/accents.css', ['accents.css', 'text/css']],
]);
createServer(async (req, res) => {
  const file = files.get(req.url);
  if (!file || req.method !== 'GET') return res.writeHead(404).end();
  const [name, type] = file;
  try {
    const body = await readFile(new URL(`../seasonal/${name}`, import.meta.url));
    res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body);
  } catch {
    res.writeHead(500).end();
  }
}).listen(4180, '127.0.0.1', () => console.log('Seasonal preview: http://127.0.0.1:4180'));
