/**
 * 通过 CDP 给运行中的 Android App 逐屏截图（只截 WebView 内容，不带系统状态栏）。
 * 用法：node scripts/shot-android.mjs [route ...]
 * 默认截 / /capture /stats /report /workout /library
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const ADB = process.env.ADB ?? 'C:/Users/Answers/android-toolchain/android-sdk/platform-tools/adb.exe';
const PKG = 'com.orea.healthmerge';
const PORT = 9222;
const OUT = 'docs/screenshots';
const routes = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/capture', '/stats', '/report', '/workout', '/library'];

const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pid = adb('shell', 'pidof', PKG).split(/\s+/)[0];
if (!pid) throw new Error('App 没在运行');
adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});

let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

mkdirSync(OUT, { recursive: true });
await send('Page.enable');
await send('Runtime.enable');

for (const route of routes) {
  await send('Runtime.evaluate', {
    expression: `history.pushState({}, '', '${route}'); window.dispatchEvent(new PopStateEvent('popstate'));`,
    userGesture: true
  });
  await sleep(1600);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const name = route === '/' ? 'android-home' : `android-${route.replace(/\//g, '')}`;
  const file = `${OUT}/${name}.png`;
  writeFileSync(file, Buffer.from(shot.data, 'base64'));
  console.log(`✔ ${route} -> ${file}`);
}

ws.close();
process.exit(0);
