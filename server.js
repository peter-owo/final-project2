import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const files = { '/': ['index.html', 'text/html; charset=utf-8'], '/index.html': ['index.html', 'text/html; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'], '/sim.js': ['sim.js', 'text/javascript; charset=utf-8'] };
async function addScripts(directory) {
  for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) await addScripts(path);
    else if (entry.isFile() && entry.name.endsWith('.js')) files[`/${path}`] = [path, 'text/javascript; charset=utf-8'];
  }
}
await addScripts('rules');
await addScripts('src');
const port = Number(process.env.PORT || 4173);

createServer(async (req, res) => {
  const [path, type] = files[new URL(req.url, 'http://localhost').pathname] || [];
  if (!path) { res.writeHead(404); res.end('Not found'); return; }
  try {
    const data = await readFile(join(root, path));
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(500); res.end('Server error');
  }
}).listen(port, '127.0.0.1', () => console.log(`Island Chronicle: http://localhost:${port}`));
