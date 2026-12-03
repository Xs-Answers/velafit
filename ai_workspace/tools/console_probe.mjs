/**
 * 用 Edge/Chrome 的无头模式抓页面控制台错误（Vue 渲染异常在这里能看到）。
 * 用法：node ai_workspace/tools/console_probe.mjs http://localhost:5173/
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const PORT = 9333;

const candidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
];
const exe = candidates.find((p) => existsSync(p));
if (!exe) throw new Error('没有找到 Edge/Chrome');

const child = spawn(
  exe,
  ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`, '--user-data-dir=' + process.env.TEMP + '\\dsh-console-probe', url],
  { stdio: 'ignore', detached: false }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets = [];
for (let i = 0; i < 30; i += 1) {
  await sleep(500);
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    targets = await res.json();
    if (targets.some((t) => t.type === 'page')) break;
  } catch {
    /* 还没起来 */
  }
}
const page = targets.find((t) => t.type === 'page');
if (!page) {
  child.kill();
  throw new Error('拿不到调试目标');
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});

let seq = 0;
const pending = new Map();
const logs = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    logs.push(['EXCEPTION', d.exception?.description ?? d.text]);
  }
  if (msg.method === 'Runtime.consoleAPICalled') {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ');
    logs.push([msg.params.type.toUpperCase(), text]);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Page.reload', { ignoreCache: true });
await sleep(4000);

// 顺便看看首页 DOM 有没有内容
const dom = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ path: location.pathname, pageLen: (document.querySelector('.page')?.innerText || '').length, tabbar: !!document.querySelector('nav.tabbar') })`,
  returnByValue: true
});
console.log('DOM:', dom.result.value);

console.log('\n--- console / exceptions ---');
if (logs.length === 0) console.log('(无输出)');
for (const [kind, text] of logs) console.log(`[${kind}] ${String(text).slice(0, 600)}`);

ws.close();
child.kill();
process.exit(0);
