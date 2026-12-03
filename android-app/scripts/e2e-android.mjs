/**
 * Android WebView 上的端到端验证：通过 Chrome DevTools Protocol 驱动 App，
 * 不依赖 adb 的软键盘/坐标，直接操作 DOM。
 *
 * 用法（APK 已安装并在模拟器/真机运行）：
 *   node scripts/e2e-android.mjs
 *
 * 前置：adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
 *      （脚本会自己找 pid 并建转发）
 */
import { execFileSync } from 'node:child_process';

const ADB = process.env.ADB ?? 'C:/Users/Answers/android-toolchain/android-sdk/platform-tools/adb.exe';
const PKG = 'com.orea.healthmerge';
const PORT = 9222;

function adb(...args) {
  return execFileSync(ADB, args, { encoding: 'utf8' }).trim();
}

function findPid() {
  try {
    return adb('shell', 'pidof', PKG).split(/\s+/)[0];
  } catch {
    return '';
  }
}

async function listTargets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return res.json();
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (r.exceptionDetails) {
      throw new Error(`JS 异常：${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    }
    return r.result?.value;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const pid = findPid();
  if (!pid) throw new Error('App 没在运行：先 adb shell am start -n com.orea.healthmerge/.MainActivity');
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);

  const targets = await listTargets();
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('没找到 WebView 页面（debug 包才开 devtools）');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  const cdp = new Cdp(ws);
  await cdp.send('Runtime.enable');

  const results = [];
  const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? '✔' : '✖'} ${name.padEnd(30)} ${detail}`);
  };

  // 0) 先回首页，确认拿到了真实数据（说明 API 通了）
  await cdp.eval(`history.pushState({}, '', '/'); window.dispatchEvent(new PopStateEvent('popstate'))`);
  await sleep(1200);
  const homeKcal = await cdp.eval(`document.querySelector('.kcal')?.textContent?.trim() ?? ''`);
  const hasError = await cdp.eval(`!!document.querySelector('.error')`);
  record('首页渲染', !!homeKcal && !hasError, `kcal=${homeKcal} error=${hasError}`);

  // 1) 进「记点吃的」（点底栏 ＋）
  await cdp.eval(`document.querySelectorAll('nav.tabbar button')[2].click()`);
  await sleep(800);
  const onCapture = await cdp.eval(`location.pathname`);
  record('进入记一餐', onCapture === '/capture', `path=${onCapture}`);

  // 2) 搜索（用英文别名 chicken，走 LIKE/FTS 兜底路径）
  await cdp.eval(`(() => {
    const input = document.querySelector('.searchbar input');
    input.value = 'chicken';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.searchbar button').click();
  })()`);
  await sleep(1200);
  const hitCount = await cdp.eval(`document.querySelectorAll('.hit').length`);
  const firstHit = await cdp.eval(`document.querySelector('.hit .hit-name')?.textContent?.trim() ?? ''`);
  record('搜索 chicken', hitCount > 0, `命中 ${hitCount} 条，首位=${firstHit}`);

  // 3) 选中第一条 → 改克数 → 记入
  await cdp.eval(`document.querySelector('.hit').click()`);
  await sleep(400);
  const beforeKcal = await cdp.eval(`document.querySelector('.fkcal') ? '' : '' + (document.querySelector('strong.num, .num')?.textContent ?? '')`);
  await cdp.eval(`(() => {
    const grams = [...document.querySelectorAll('input[type=number]')][0];
    grams.value = '150';
    grams.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(300);
  const selName = await cdp.eval(`document.querySelector('.card strong')?.textContent?.trim() ?? ''`);
  await cdp.eval(`[...document.querySelectorAll('button.btn')].find(b => b.textContent.includes('记入')).click()`);
  await sleep(1500);
  const toast = await cdp.eval(`document.querySelector('.banner--ok')?.textContent?.trim() ?? ''`);
  record('记入 150g', toast.includes('已记入'), `${selName} → ${toast || '（无提示）'}`);

  // 4) 回首页看总量变化
  await cdp.eval(`document.querySelectorAll('nav.tabbar button')[0].click()`);
  await sleep(1500);
  const afterKcal = await cdp.eval(`document.querySelector('.kcal')?.textContent?.trim() ?? ''`);
  record('首页刷新', !!afterKcal, `kcal=${afterKcal}（记录前 ${homeKcal}）`);

  // 5) 统计页
  await cdp.eval(`document.querySelectorAll('nav.tabbar button')[3].click()`);
  await sleep(1500);
  const bars = await cdp.eval(`document.querySelectorAll('.bar-track').length`);
  const avg = await cdp.eval(`document.querySelector('.grid .big')?.textContent?.trim() ?? ''`);
  record('统计页', bars === 7, `7 天柱=${bars}，日均=${avg}`);

  // 6) 周报
  await cdp.eval(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('周报')).click()`);
  await sleep(1800);
  const headline = await cdp.eval(`document.querySelector('.headline')?.textContent?.trim() ?? ''`);
  const status = await cdp.eval(`document.querySelector('.chip')?.textContent?.trim() ?? ''`);
  record('周报', !!headline, `${status} · ${headline}`);

  // 7) 训练页
  await cdp.eval(`history.pushState({}, '', '/workout'); window.dispatchEvent(new PopStateEvent('popstate'))`);
  await sleep(1500);
  const planName = await cdp.eval(`document.querySelector('.topbar p')?.textContent?.trim() ?? ''`);
  const weekCells = await cdp.eval(`document.querySelectorAll('.week .day').length`);
  record('训练页', weekCells === 7, `${planName} · ${weekCells} 天`);

  // 8) 动作库
  await cdp.eval(`history.pushState({}, '', '/library'); window.dispatchEvent(new PopStateEvent('popstate'))`);
  await sleep(1500);
  const exCount = await cdp.eval(`document.querySelector('.topbar p')?.textContent?.trim() ?? ''`);
  const rows = await cdp.eval(`document.querySelectorAll('.hit').length`);
  record('动作库', rows > 0, `${exCount}，当前列出 ${rows} 条`);

  const fail = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fail.length}/${results.length} passed`);
  ws.close();
  process.exit(fail.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('E2E 失败：', err.message);
  process.exit(1);
});
