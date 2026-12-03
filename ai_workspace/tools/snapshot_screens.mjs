/**
 * 把运行中的应用逐屏「冻结」成静态 HTML，存进设计工作台的设计目录。
 * 做法：无头浏览器打开 dev server 的每一屏 → 序列化 DOM → 去掉所有 <script>
 *      （Vite 开发时样式是内联 <style>，所以序列化后自带样式，能离线/单文件打开）
 *
 * 用法：node ai_workspace/tools/snapshot_screens.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'http://localhost:5173';
const OUT = 'C:/Users/Answers/Desktop/Orea/design/app';
const PORT = 9335;

const ROUTES = [
  ['home', '/'],
  ['log', '/log'],
  ['capture', '/capture'],
  ['stats', '/stats'],
  ['report', '/report'],
  ['workout', '/workout'],
  ['workout-month', '/workout?range=month'],
  ['activity-picker', '/workout/add'],
  ['activity-form', '/workout/add/outdoor_run'],
  ['plan', '/plan'],
  ['plan-edit', '/plan/edit'],
  ['library', '/library'],
  ['library-new', '/library/new'],
  ['food', '/food/1'],
  ['me', '/me']
];

const candidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
];
const exe = candidates.find((p) => existsSync(p));
if (!exe) throw new Error('没找到 Edge / Chrome');

const child = spawn(exe, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`, '--user-data-dir=' + process.env.TEMP + '\\dsh-snapshot', 'about:blank'], {
  stdio: 'ignore'
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 30; i += 1) {
  await sleep(500);
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    page = list.find((t) => t.type === 'page');
    if (page) break;
  } catch {}
}
if (!page) {
  child.kill();
  throw new Error('拿不到调试目标');
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res) => ws.addEventListener('open', res, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evalJs = async (expression, awaitPromise = false) =>
  (await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true })).result?.value;

await send('Page.enable');
await send('Runtime.enable');

mkdirSync(OUT, { recursive: true });
const screens = {};

for (const [name, route] of ROUTES) {
  await send('Page.navigate', { url: `${BASE}${route}` });
  await sleep(2600);
  // 冻结：去掉脚本、把 body 上可能的动画类清掉
  const html = await evalJs(`(() => {
    const doc = document.documentElement.cloneNode(true);
    doc.querySelectorAll('script, link[rel="modulepreload"], style[data-vite-dev-id]').forEach(n => {
      if (n.tagName === 'STYLE') { const s = document.createElement('style'); s.textContent = n.textContent; n.replaceWith(s); }
      else n.remove();
    });
    doc.querySelectorAll('style[data-vite-dev-id]').forEach(n => n.removeAttribute('data-vite-dev-id'));
    const head = doc.querySelector('head');
    head.querySelectorAll('script').forEach(n => n.remove());
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'dsh-snapshot');
    meta.setAttribute('content', '${route}');
    head.appendChild(meta);
    return '<!DOCTYPE html>\\n' + doc.outerHTML;
  })()`);

  const file = join(OUT, `${name}.html`);
  writeFileSync(file, html, 'utf8');
  screens[`${name}.html`] = { original: { kind: 'app', size: '390x844' } };
  console.log(`✔ ${route} -> ${file} (${Math.round(html.length / 1024)} KB)`);
}

writeFileSync(
  join(OUT, 'page-settings.json'),
  JSON.stringify({ screens, devices: ['390x844'], format: 'dsh-design-studio/page-settings@1' }, null, 2),
  'utf8'
);

ws.close();
child.kill();
console.log(`\n共 ${ROUTES.length} 屏，已存到 ${OUT}`);
process.exit(0);
