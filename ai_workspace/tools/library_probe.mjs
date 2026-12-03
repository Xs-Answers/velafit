/**
 * 验证动作库详情：点开第一个「开源库」动作，看 GIF 是否真的加载出来。
 * 用法：node ai_workspace/tools/library_probe.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const PORT = 9334;
const candidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
];
const exe = candidates.find((p) => existsSync(p));
const child = spawn(
  exe,
  ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`, '--user-data-dir=' + process.env.TEMP + '\\dsh-lib-probe', 'http://localhost:5173/library'],
  { stdio: 'ignore' }
);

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
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res) => ws.addEventListener('open', res, { once: true }));
let seq = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evalJs = async (expression) =>
  (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })).result?.value;

await send('Runtime.enable');
await sleep(3000);

// 切到开源库，点第一条
await evalJs(`[...document.querySelectorAll('.chips button')].find(b => b.textContent.includes('开源库')).click()`);
await sleep(1800);
const rowInfo = await evalJs(`(() => { const h = document.querySelectorAll('.hit')[0]; return h ? h.innerText.replace(/\\n/g, ' | ') : 'no rows'; })()`);
await evalJs(`document.querySelectorAll('.hit')[0].click()`);
await sleep(2500);

const sheet = await evalJs(`(() => {
  const img = document.querySelector('.media img');
  const tagrow = document.querySelector('.tagrow')?.innerText.replace(/\\n/g, ' / ') ?? '';
  const steps = document.querySelectorAll('.steps li').length;
  const caption = document.querySelector('.sheet .instructions')?.textContent?.slice(0, 40) ?? '';
  return JSON.stringify({
    hasImg: !!img,
    imgSrc: img?.currentSrc?.slice(0, 120) ?? '',
    naturalW: img?.naturalWidth ?? 0,
    naturalH: img?.naturalHeight ?? 0,
    tags: tagrow,
    steps,
    captionLen: caption.length
  });
})()`);

console.log('第一条自动作:', rowInfo);
console.log('详情:', sheet);
console.log('页面异常:', errors.length ? errors.join(' | ').slice(0, 300) : '无');
ws.close();
child.kill();
process.exit(0);
