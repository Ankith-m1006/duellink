// Server: serves public/ and routes /api/<name> to api/<name>.js. Used for local dev and as the
// Vercel entrypoint (same handlers either way). Pretty routes: /d/<id> (vote), /v/<id> (verdict), /lab.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, 'public');

// minimal .env loader (no dependency); never prints values
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.txt': 'text/plain', '.woff2': 'font/woff2' };
const CRAWLER_RE = /whatsapp|facebookexternalhit|facebot|twitterbot|slackbot|telegrambot|linkedinbot|discordbot|skypeuripreview|embedly|redditbot|googlebot|bingbot|applebot/i;

async function runApi(name, req, res) {
  const file = path.join(root, 'api', `${name}.js`);
  if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('{"error":"not found"}'); }
  try {
    const mod = await import(pathToFileURL(file).href);
    return await mod.default(req, res);
  } catch (e) {
    console.error(e);
    res.statusCode = 500;
    return res.end(JSON.stringify({ error: 'server error' }));
  }
}

function serveFile(res, rel) {
  const file = path.resolve(publicDir, '.' + rel);
  if (!file.startsWith(publicDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return fs.createReadStream(path.join(publicDir, '404.html')).pipe(res);
  }
  res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
  if (/\/(vendor|css|js)\//.test(rel)) res.setHeader('Cache-Control', 'public, max-age=300');
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  if (p.startsWith('/api/')) return runApi(p.slice(5).replace(/[^a-z-]/g, ''), req, res);
  const pretty = p.match(/^\/(d|v)\/([a-z0-9]{5,10})\/?$/);
  if (pretty) {
    if (CRAWLER_RE.test(req.headers['user-agent'] || '')) {
      req.url = `/api/page?kind=${pretty[1] === 'v' ? 'verdict' : 'duel'}&id=${pretty[2]}`;
      return runApi('page', req, res);
    }
    return serveFile(res, pretty[1] === 'v' ? '/verdict.html' : '/duel.html');
  }
  let rel = p === '/' ? '/index.html' : decodeURIComponent(p);
  if (!path.extname(rel)) rel += '.html';
  return serveFile(res, rel);
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => {
  console.log(`DuelLink on http://localhost:${port}  (flags: ${process.env.FLAGSMITH_CLIENT_KEY ? 'live Flagsmith' : 'MOCK'}, store: ${process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL ? 'upstash' : 'memory'})`);
});
