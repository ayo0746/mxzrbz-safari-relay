// Local relay for iOS Safari. It injects the Android WebView UA upstream and
// serves the existing H5 on the LAN so the phone browser only talks to this server.
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { URL } from 'node:url';

const PORT = Number(process.env.PORT || 8787);
const RELAY_KEY = String(process.env.RELAY_KEY || '');
const SITE = 'miniapp.mxzrbz.com';
const API = 'nonoapi.szkrj.com';
const IMG = 'imfile.dtthsp.com';
const HLS = 'hstream.dianyundou.com';
const COS = 'api-files-1306281965.cos.ap-guangzhou.myqcloud.com';
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36';

function lanIps() {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) {
        out.push({ name, address: a.address });
      }
    }
  }
  const score = (ip) => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  return out.sort((a, b) => score(a.address) - score(b.address));
}

const baseHeaders = (host, extra = {}) => ({
  'User-Agent': UA,
  'Accept': '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  'Accept-Encoding': 'identity',
  'Host': host,
  ...extra,
});

function upstream(host, path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: host,
      port: 443,
      path,
      method: options.method || 'GET',
      headers: baseHeaders(host, options.headers || {}),
      timeout: 25000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 502, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => req.destroy(new Error('upstream timeout')));
    req.on('error', reject);
    if (options.body && options.body.length) req.write(options.body);
    req.end();
  });
}

function pickHeaders(upHeaders) {
  const out = {};
  for (const k of ['content-type', 'cache-control', 'accept-ranges', 'content-range', 'last-modified', 'etag']) {
    if (upHeaders[k] != null) out[k] = upHeaders[k];
  }
  return out;
}

function send(res, status, headers, body) {
  res.writeHead(status, headers);
  res.end(body);
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function rewriteJs(text) {
  return text
    .replaceAll('https://nonoapi.szkrj.com', '')
    .replaceAll('https://imfile.dtthsp.com', '/imfile')
    .replaceAll('https://hstream.dianyundou.com', '/hstream')
    .replaceAll('https://api-files-1306281965.cos.ap-guangzhou.myqcloud.com', '/cos')
    // Safari relay is the modified H5: disable the client-side 180-second guest cutoff.
    .replaceAll('enabled:!0,totalSeconds:180', 'enabled:!1,totalSeconds:180');
}

async function handle(req, res) {
  const incoming = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  const path = incoming.pathname;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto || (req.socket.encrypted ? 'https' : 'http');
  const origin = `${proto}://${req.headers.host || `127.0.0.1:${PORT}`}`;

  if (req.method === 'OPTIONS') {
    return send(res, 204, {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    }, '');
  }

  if (path === '/healthz') {
    return send(res, 200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, '{"ok":true}');
  }

  if (RELAY_KEY) {
    const suppliedKey = incoming.searchParams.get('key') || '';
    const cookieKey = parseCookies(req).mxz_relay_key || '';
    if (suppliedKey === RELAY_KEY) {
      incoming.searchParams.delete('key');
      const secure = proto === 'https' ? '; Secure' : '';
      const location = incoming.pathname + (incoming.search ? '?' + incoming.searchParams.toString() : '');
      res.writeHead(302, {
        'Set-Cookie': `mxz_relay_key=${encodeURIComponent(RELAY_KEY)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`,
        'Location': location,
        'Cache-Control': 'no-store',
      });
      return res.end();
    }
    if (cookieKey !== RELAY_KEY) {
      return send(res, 403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, 'forbidden: open the relay URL with ?key=YOUR_RELAY_KEY first');
    }
  }

  if (path === '/') {
    res.writeHead(302, { Location: '/videoList?uid=1' });
    return res.end();
  }

  if (path === '/videoList' || path === '/videoDetail' || path === '/videoTest') {
    if (!incoming.searchParams.get('uid')) {
      incoming.searchParams.set('uid', '1');
      res.writeHead(302, { Location: incoming.pathname + '?' + incoming.searchParams.toString() });
      return res.end();
    }
  }

  if (path === '/rest_get' || path === '/rest_post') {
    const body = req.method === 'POST' ? await readRequestBody(req) : null;
    const up = await upstream(API, req.url, {
      method: req.method,
      body,
      headers: {
        'Origin': 'https://miniapp.mxzrbz.com',
        'Referer': 'https://miniapp.mxzrbz.com/',
        'server-name': 'im-api-video',
        ...(req.headers['content-type'] ? { 'Content-Type': req.headers['content-type'] } : {}),
        ...(req.headers.accept ? { 'Accept': req.headers.accept } : {}),
      },
    });
    let out = up.body.toString('utf8');
    out = out.replaceAll('https://imfile.dtthsp.com', `${origin}/imfile`);
    out = out.replaceAll('https://api-files-1306281965.cos.ap-guangzhou.myqcloud.com', `${origin}/cos`);
    return send(res, up.status, { ...pickHeaders(up.headers), 'content-type': up.headers['content-type'] || 'application/json; charset=utf-8', 'cache-control': 'no-store' }, out);
  }

  if (path === '/hls/m3u8') {
    const up = await upstream(API, req.url, { headers: { 'Referer': 'https://miniapp.mxzrbz.com/' } });
    const text = up.body.toString('utf8').replace(/https?:\/\/hstream\.dianyundou\.com\//g, '/hstream/');
    return send(res, up.status, { ...pickHeaders(up.headers), 'content-type': up.headers['content-type'] || 'application/vnd.apple.mpegurl', 'cache-control': 'no-store' }, text);
  }

  if (path === '/hls/key') {
    const up = await upstream(API, req.url, { headers: { 'Referer': 'https://miniapp.mxzrbz.com/' } });
    return send(res, up.status, { ...pickHeaders(up.headers), 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }, up.body);
  }

  if (path.startsWith('/hstream/')) {
    return await pipeBinary(req, res, HLS, req.url.slice('/hstream'.length), { 'Referer': 'https://miniapp.mxzrbz.com/' });
  }

  if (path.startsWith('/imfile/')) {
    return await pipeBinary(req, res, IMG, req.url.slice('/imfile'.length), {});
  }

  if (path.startsWith('/cos/')) {
    return await pipeBinary(req, res, COS, req.url.slice('/cos'.length), {});
  }

  if (path.startsWith('/assets/')) {
    const up = await upstream(SITE, req.url, { headers: { 'Referer': 'https://miniapp.mxzrbz.com/' } });
    let out = up.body;
    if (path.endsWith('.js')) out = Buffer.from(rewriteJs(out.toString('utf8')), 'utf8');
    return send(res, up.status, pickHeaders(up.headers), out);
  }

  if (path === '/favicon.ico' || path === '/vconsole.min.js') {
    const up = await upstream(SITE, req.url, { headers: { 'Referer': 'https://miniapp.mxzrbz.com/' } });
    return send(res, up.status, pickHeaders(up.headers), up.body);
  }

  // Vue Router history routes: serve the SPA shell from the upstream host.
  const up = await upstream(SITE, req.url, { headers: { 'Accept': 'text/html,application/xhtml+xml' } });
  let html = up.body.toString('utf8');
  return send(res, up.status, { ...pickHeaders(up.headers), 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, html);
}

async function pipeBinary(req, res, host, path, extraHeaders) {
  await new Promise((resolve) => {
    const headers = baseHeaders(host, {
      ...extraHeaders,
      ...(req.headers.range ? { Range: req.headers.range } : {}),
    });
    const upReq = https.request({ hostname: host, port: 443, path, method: req.method, headers, timeout: 25000 }, (upRes) => {
      const headersOut = pickHeaders(upRes.headers);
      res.writeHead(upRes.statusCode || 502, headersOut);
      upRes.pipe(res);
      upRes.on('end', resolve);
    });
    upReq.on('timeout', () => { upReq.destroy(new Error('upstream timeout')); resolve(); });
    upReq.on('error', () => { if (!res.headersSent) send(res, 502, { 'content-type': 'text/plain' }, 'upstream error'); resolve(); });
    upReq.end();
  });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error('[relay]', req.method, req.url.slice(0, 160), err.message);
    if (!res.headersSent) send(res, 502, { 'content-type': 'text/plain; charset=utf-8' }, `relay error: ${err.message}`);
    else res.end();
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('mxzrbz iPhone relay is running.');
  for (const { name, address } of lanIps()) {
    console.log(`  ${name}: http://${address}:${PORT}/videoList?uid=1`);
  }
  console.log(`  PC local: http://127.0.0.1:${PORT}/videoList?uid=1`);
  console.log('Open the LAN URL in iPhone Safari. Keep this window open.');
});
