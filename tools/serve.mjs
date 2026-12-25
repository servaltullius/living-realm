// 게임을 켜는 작은 서버. 외부 패키지 없이 Node만 쓴다.
//   node tools/serve.mjs [--port 5320] [--open] [--dev]
// --open 이면 준비된 뒤 Edge 앱 창으로 게임을 연다. 이미 떠 있으면 창만 새로 열고, 다른 프로그램이 자리를 쓰고 있으면 다음 자리로 옮긴다. 게임 창을 모두 닫으면 서버도 스스로 꺼진다.
// --dev 이면 게임이 보낸 화면을 .shots 폴더에 저장한다. 만드는 동안에만 쓴다.
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { stat, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const portArg = args.indexOf('--port');
let port = Number(portArg >= 0 ? args[portArg + 1] : process.env.PORT) || 5320;
const LAST_PORT = port + 10; // --open 일 때 자리가 찼으면 여기까지 옮겨 가며 찾는다
const DEV = args.includes('--dev'), OPEN = args.includes('--open');
const LINGER = 6000; // 마지막 창이 닫힌 뒤 새로고침을 기다려 주는 시간(ms)
const WARMUP = 30000; // 게임을 다시 켰을 때 새 창이 뜨기를 기다려 주는 시간(ms)
const ID = `living-realm ${createHash('sha256').update(ROOT).digest('hex')}`; // 이 폴더의 게임이라는 표시
const home = () => `http://127.0.0.1:${port}/`;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wgsl': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.bin': 'application/octet-stream',
};

/** 게임에 필요한 폴더만 내보낸다. */
const PUBLIC = [/^\/index\.html$/, /^\/src\//, /^\/assets\//, ...(DEV ? [/^\/tools\/stage\//] : [])];

/** 열려 있는 게임 창. 창마다 연결 하나를 붙들고 있다가 닫히면 끊긴다. */
const windows = new Set(); let closing = null, until = 0;
/** 창이 하나도 없으면 ms 뒤에 끈다. 이미 더 늦게 끄기로 했으면 그대로 둔다. */
function closeAfter(ms) {
  until = Math.max(until, Date.now() + ms); clearTimeout(closing); closing = setTimeout(() => process.exit(0), until - Date.now());
}
function hold(req, res) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(': 켜짐\n\n'); windows.add(res); clearTimeout(closing); closing = null; until = 0;
  req.on('close', () => { windows.delete(res); if (OPEN && !windows.size) closeAfter(LINGER); });
}

function openWindow() {
  const candidates = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ];
  const exe = candidates.find((p) => existsSync(p));
  if (exe) {
    spawn(exe, [`--app=${home()}`, '--start-maximized'], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('cmd', ['/c', 'start', '', home()], { detached: true, stdio: 'ignore' }).unref();
  }
}

let job = null; // tools/shoot.mjs가 맡긴 촬영 일감
async function answer(req, res) {
  const url = new URL(req.url, home());
  let pathname = decodeURIComponent(url.pathname);
  if (closing) closeAfter(pathname === '/__hello' ? WARMUP : LINGER); // 새 창이 게임을 받는 동안에는 끄지 않는다
  if (pathname === '/__hello') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end(ID); return; }
  if (req.method === 'POST' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) { res.writeHead(403).end('다른 곳에서 온 요청이다'); return; } // 맡긴 일감은 촬영 페이지가 그대로 돌린다. 다른 웹페이지가 코드를 넣지 못하게 한다
  if (DEV && req.method === 'POST' && pathname === '/__shot') {
    const name = (url.searchParams.get('name') ?? 'shot').replace(/[^\w.-]/g, '_');
    const parts = [];
    for await (const chunk of req) parts.push(chunk);
    await mkdir(path.join(ROOT, '.shots'), { recursive: true });
    await writeFile(path.join(ROOT, '.shots', name), Buffer.concat(parts));
    res.writeHead(200).end(name);
    return;
  }
  if (DEV && pathname === '/__job') {
    if (req.method === 'POST') { const parts = []; for await (const chunk of req) parts.push(chunk); job = Buffer.concat(parts); res.writeHead(200).end(); return; }
    if (!job) { res.writeHead(204).end(); return; } res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }).end(job); return;
  }
  if (pathname === '/__window') { hold(req, res); return; }
  if (pathname === '/') pathname = '/index.html';
  const file = path.join(ROOT, pathname), info = PUBLIC.some((re) => re.test(pathname)) && !pathname.includes('..') ? await stat(file).catch(() => null) : null;
  if (!info?.isFile()) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, {
    'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    'content-length': info.size,
    'cache-control': 'no-store',
  });
  await pipeline(createReadStream(file), res);
}

// 요청 하나가 잘못되어도 서버는 계속 돈다. 받던 쪽이 끊은 것도 여기로 온다.
const server = createServer((req, res) => answer(req, res).catch(() => { if (res.headersSent) res.destroy(); else res.writeHead(400).end('bad request'); }));

/** 그 자리에서 이 폴더의 게임이 돌고 있는가. */
async function running() {
  try { const r = await fetch(`${home()}__hello`, { signal: AbortSignal.timeout(2000) }); return (await r.text()) === ID; } catch { return false; }
}

/** 이 창은 작게 떠서 곧 닫히므로, 못 켠 까닭은 새 창에 띄운다. */
function explain(text) {
  spawn('cmd', ['/c', `start "living-realm" cmd /c "chcp 65001 >nul & echo ${text} & pause"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
}

server.on('error', async (err) => {
  if (OPEN && ['EADDRINUSE', 'EACCES'].includes(err.code)) {
    if (await running()) { openWindow(); return; }
    if (port < LAST_PORT) { port++; listen(); return; }
    explain('게임을 켤 자리를 찾지 못했습니다. 컴퓨터를 다시 켠 뒤 play.cmd를 눌러 주세요.');
  }
  console.error(err.message);
  process.exitCode = 1;
});

const listen = () => server.listen(port, '127.0.0.1');
server.on('listening', () => {
  console.log(`living-realm ${home()}`);
  if (OPEN) openWindow();
});
listen();
