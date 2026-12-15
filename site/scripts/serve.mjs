// Serves the build folder over http://localhost for previewing the page.
//
// Usage: node scripts/serve.mjs [port]   (default 8737)

import http from 'http';
import fs from 'fs';
import path from 'path';
import { loadConfig } from './config.mjs';

const { workDir } = loadConfig();
const root = path.join(workDir, 'build');
const port = Number(process.argv[2]) || 8737;
const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.css': 'text/css' };

http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'dev/3gpp-atlas-dev.html';
  const file = path.resolve(root, rel);
  if (!file.startsWith(path.resolve(root)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} on http://localhost:${port}/`));
