'use strict';

/**
 * A local stand-in for the Vercel routing in vercel.json, so /example/<slug>
 * and its OG image can be opened in a browser without deploying.
 *
 *   node scripts/dev-server.js [port]
 *
 * Routes mirror vercel.json: /example/:slug/og.png -> api/og.js,
 * /example/:slug -> api/example.js, everything else served from disk.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.argv[2] || process.env.PORT || 3123);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

const example = require('../api/example.js');
const og = require('../api/og.js');

function serveStatic(req, res, pathname) {
  const candidates = [pathname, pathname + '.html', path.join(pathname, 'index.html')];
  for (const c of candidates) {
    const file = path.join(ROOT, c.replace(/^\/+/, ''));
    if (!file.startsWith(ROOT)) break;                 // no traversal
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
      res.end(fs.readFileSync(file));
      return true;
    }
  }
  return false;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = decodeURIComponent(url.pathname);

  try {
    let m = /^\/example\/([^/]+)\/og\.png$/.exec(p);
    if (m) {
      req.url = `/api/og?slug=${encodeURIComponent(m[1])}`;
      return void (await og(req, res));
    }
    m = /^\/example\/([^/]+)\/?$/.exec(p);
    if (m) {
      req.url = `/api/example?slug=${encodeURIComponent(m[1])}`;
      return void (await example(req, res));
    }
    // Preview photos straight from the fetch cache, before anything is uploaded.
    const ph = /^\/photo-cache\/(.+\.jpg)$/.exec(p);
    if (ph) {
      const base = process.env.PHOTO_CACHE
        || path.join(process.env.TMPDIR || '/tmp', 'school-photos');
      const f = path.join(base, 'img', path.basename(ph[1]));
      if (fs.existsSync(f)) {
        res.setHeader('Content-Type', 'image/jpeg');
        res.end(fs.readFileSync(f));
        return;
      }
    }

    if (p === '/' || p === '') {
      if (serveStatic(req, res, '/index.html')) return;
    }
    if (serveStatic(req, res, p)) return;

    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('not found: ' + p);
  } catch (err) {
    console.error('[dev-server]', p, err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('error: ' + err.message);
  }
}).listen(PORT, () => {
  console.log(`dev server on http://localhost:${PORT}`);
  console.log(`  try http://localhost:${PORT}/example/danbury-high-school`);
});
