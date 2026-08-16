/* =========================================================
 * server.js — 极简静态文件服务器（手机局域网测试用）
 * 用法：node server.js   →  http://<本机IP>:8080/
 * ========================================================= */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = 8080;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon'
};

const server = http.createServer(function (req, res) {
  // 基准数据信标：/__bench?fps=..&draw=..&tri=..&q=.. 记录到 stdout 与 bench.log
  if ((req.url || '').indexOf('/__bench') === 0) {
    console.log('[bench] ' + req.url);
    try {
      fs.appendFileSync(path.join(ROOT, 'bench.log'), Date.now() + ' ' + req.url + '\n');
    } catch (e2) {}
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*' });
    res.end();
    return;
  }
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.normalize(path.join(ROOT, urlPath));
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }
  fs.readFile(filePath, function (err, data) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found: ' + urlPath);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', function () {
  console.log('[wukong-server] listening on 0.0.0.0:' + PORT + '  root=' + ROOT);
});
server.on('error', function (e) {
  console.error('[wukong-server] error:', e.message);
});
