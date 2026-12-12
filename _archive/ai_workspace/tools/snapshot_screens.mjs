/**
 * 把运行中的应用逐屏「冻结」成静态 HTML，存进设计工作台，并把各屏用 <a href> 串起来。
 *
 * - 冻结：无头浏览器打开 dev server 的每一屏 → 序列化 DOM → 去掉 <script>
 *        （Vite 开发时样式是内联 <style>，所以序列化后自带样式，单文件可开）
 * - 串联：序列化前在真实 DOM 里把按钮/行替换成 <a href="xxx.html">，
 *        连属性一起复制（含 Vue 的 data-v-*），所以样式不变、能点
 * - 另生成 index.html 屏目录，每屏右下角有「屏目录」小链接
 *
 * 用法：node ai_workspace/tools/snapshot_screens.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'http://localhost:5173';
const OUT = 'C:/Users/Answers/Desktop/Orea/design/app';
const PORT = 9335;

/** [文件名, 路由, 屏名, 说明, 连线脚本] */
const SCREENS = [
  ['home', '/', '首页 · 饮食', '今日饮食：热量/剩余三大营养素、建议、按餐分组', `
    linkSel('.bar-actions .round', 0, 'capture.html');
    linkSel('.bar-actions .round', 1, 'log.html');
    linkAll('.meal .item', 'food.html');
    linkText('剩余碳水', 'log.html');
  `],
  ['log', '/log', '饮食记录', '周历选天 + 当日明细 + 剩余营养素小环', `
    linkAll('.wd', 'home.html');
    linkAll('.item', 'food.html');
  `],
  ['capture', '/capture', '记一餐', '扫码 / 营养表 / 搜索 / 语音，四条记录入口', `
    linkText('保存', 'log.html');
  `],
  ['food', '/food/1', '食物详情', '每 100g 营养成分、来源与置信度', `
    linkText('记入', 'log.html');
    linkText('返回', 'log.html');
  `],
  ['stats', '/stats', '统计', '按周/月的摄入与体重、目标线', `
    linkText('周报', 'report.html');
  `],
  ['report', '/report', '周报', '周报正文与建议', ``],
  ['workout', '/workout', '运动 · 周视图', '一周消耗柱、时长/次数、本周已运动', `
    linkSel('.head .round', 0, 'activity-picker.html');
    linkSelAll('.seg-item', 0, 'workout.html');
    linkSelAll('.seg-item', 1, 'workout-month.html');
    linkAll('.rec', 'activity-form.html');
    linkText('进入训练计划', 'plan.html');
    linkText('动作库', 'library.html');
  `],
  ['workout-month', '/workout?range=month', '运动 · 月视图', '整月日历，有运动的那天显示项目图标', `
    linkSel('.head .round', 0, 'activity-picker.html');
    linkSelAll('.seg-item', 0, 'workout.html');
    linkSelAll('.seg-item', 1, 'workout-month.html');
    linkText('进入训练计划', 'plan.html');
    linkText('动作库', 'library.html');
  `],
  ['activity-picker', '/workout/add', '活动类型', '有氧 / 健身房 / 户外 / 其他，最近使用置顶', `
    linkAll('.row-btn', 'activity-form.html');
  `],
  ['activity-form', '/workout/add/outdoor_run', '添加活动', '卡路里、距离、起止时间 → 保存', `
    linkSel('.type-row', 0, 'activity-picker.html');
    linkText('保存', 'workout.html');
  `],
  ['plan', '/plan', '训练计划', '当前计划 + 分化模式 + 两种排法', `
    linkAll('.pick', 'plan-edit.html');
    linkAll('.day', 'plan-edit.html');
    linkText('按这个分化一键生成', 'workout.html');
  `],
  ['plan-edit', '/plan/edit', '编辑计划', '7 天，训练/休息、挑动作、改组次歇', `
    linkAll('.add-ex', 'library.html');
    linkText('保存并设为当前计划', 'plan.html');
  `],
  ['library', '/library', '动作库', '自有 468 + 开源 1324，带 GIF 缩略图', `
    linkText('＋ 添加动作', 'library-new.html');
    linkAll('.hit', 'library-detail.html');
  `],
  ['library-new', '/library/new', '添加动作', '自己的动作 + 图片/GIF/视频，存在本机', ``],
  ['meals-calendar', '/meals-calendar', '饮食日历', '整月日历 + 当天明细 + 日均/最高', `
    linkAll('.cell--has', 'meals-calendar.html');
    linkText('返回饮食', 'log.html');
    linkText('创建训练计划', 'plan.html');
  `],
  ['paywall', '/paywall', '高级版', '七项权益 + 三档价格（示例）', `
    linkText('开启 3 天免费试用', 'me.html');
    linkText('以后再说', 'me.html');
  `],
  ['me', '/me', '我的', '档案、快捷入口、开发连接', `
    linkText('高级版', 'paywall.html');
    linkText('饮食日历', 'meals-calendar.html');
    linkText('统计', 'stats.html');
    linkText('训练计划', 'plan.html');
    linkText('动作库', 'library.html');
    linkText('周报', 'report.html');
  `]
];

/** 页内注入的连线工具；返回被替换掉的数量，便于日志 */
const LINKER = `
window.__snapLink = (() => {
  const link = (el, href) => {
    if (!el) return false;
    const a = document.createElement('a');
    for (const attr of el.attributes) a.setAttribute(attr.name, attr.value);
    a.setAttribute('href', href);
    a.style.textDecoration = 'none';
    a.style.color = 'inherit';
    a.style.display = el.style.display || '';
    a.innerHTML = el.innerHTML;
    el.replaceWith(a);
    return true;
  };
  window.linkSel = (sel, idx, href) => link(document.querySelectorAll(sel)[idx], href);
  window.linkSelAll = (sel, idx, href) => link(document.querySelectorAll(sel)[idx], href);
  window.linkAll = (sel, href) => {
    const list = [...document.querySelectorAll(sel)];
    list.forEach((el) => link(el, href));
    return list.length;
  };
  window.linkText = (text, href) => {
    const all = [...document.querySelectorAll('button, a, [class]')];
    const hits = all.filter((e) => e.textContent && e.textContent.trim().includes(text) && !e.querySelector('a'));
    hits.sort((a, b) => a.textContent.trim().length - b.textContent.trim().length);
    return link(hits[0], href);
  };
  window.linkList = (sel, hrefs) => {
    [...document.querySelectorAll(sel)].forEach((el, i) => link(el, hrefs[i]));
  };
  return true;
})();
true;
`;

const CHIP = `
(() => {
  const a = document.createElement('a');
  a.href = 'index.html';
  a.textContent = '屏目录';
  a.className = 'snap-index-chip';
  const s = document.createElement('style');
  s.textContent = '.snap-index-chip{position:fixed;right:10px;bottom:calc(var(--tabbar-total,90px) + 10px);z-index:50;' +
    'font:11px/1 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:#8a8f98;background:rgba(255,255,255,.92);' +
    'border:1px solid #eceef2;border-radius:999px;padding:5px 9px;text-decoration:none;box-shadow:0 2px 8px rgba(20,22,26,.06)}' +
    '.snap-index-chip:hover{color:#14161a}';
  document.head.appendChild(s);
  document.body.appendChild(a);
})();
true;
`;

/** 每屏的返回按钮去向 */
const BACK = {
  home: 'index.html',
  log: 'home.html',
  capture: 'home.html',
  food: 'log.html',
  stats: 'me.html',
  report: 'stats.html',
  workout: 'home.html',
  'workout-month': 'workout.html',
  'activity-picker': 'workout.html',
  'activity-form': 'activity-picker.html',
  plan: 'workout.html',
  'plan-edit': 'plan.html',
  library: 'workout.html',
  'library-detail': 'library.html',
  'library-new': 'library.html',
  me: 'home.html'
};
/** tab bar 五个位置固定连到五个主屏 */
const TABBAR = `linkList('.tabbar .tab', ['home.html','log.html','capture.html','workout.html','me.html']);`;

const candidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
];
const exe = candidates.find((p) => existsSync(p));
if (!exe) throw new Error('没找到 Edge / Chrome');

const child = spawn(
  exe,
  ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`, '--user-data-dir=' + process.env.TEMP + '\\dsh-snapshot', 'about:blank'],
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
const evalJs = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, userGesture: true })).result?.value;

await send('Page.enable');
await send('Runtime.enable');
mkdirSync(OUT, { recursive: true });

const SERIALIZE = `(() => {
  const doc = document.documentElement.cloneNode(true);
  doc.querySelectorAll('script, link[rel="modulepreload"]').forEach(n => n.remove());
  doc.querySelectorAll('*').forEach(n => {
    if (n.tagName === 'STYLE') return;
    n.removeAttribute && [...n.attributes].forEach(a => { if (a.name.startsWith('on')) n.removeAttribute(a.name); });
  });
  const head = doc.querySelector('head');
  if (!head.querySelector('base')) {
    const base = document.createElement('base');
    base.setAttribute('href', '${BASE}/');
    head.appendChild(base);
  }
  return '<!DOCTYPE html>\\n' + doc.outerHTML;
})()`;

async function capture(name, route) {
  await send('Page.navigate', { url: `${BASE}${route}` });
  await sleep(2500);
  return evalJs(SERIALIZE);
}

const settings = {};

for (const [name, route, title, desc, links] of SCREENS) {
  await send('Page.navigate', { url: `${BASE}${route}` });
  await sleep(2500);
  await evalJs(LINKER);
  await evalJs(TABBAR);
  await evalJs(`linkSel('.topbar .back', 0, '${BACK[name]}'); linkSel('.head .back', 0, '${BACK[name]}');`);
  if (links.trim()) await evalJs(links);
  await evalJs(CHIP);
  // 动作库：先把第一行点开抓详情（必须在把行换成 <a> 之前点），再回到列表继续
  if (name === 'library') {
    await send('Page.navigate', { url: `${BASE}${route}` });
    await sleep(2500);
    const opened = await evalJs(`(() => { const h = document.querySelector('.hit'); if (!h) return false; h.click(); return true; })()`);
    if (opened) {
      await sleep(2600);
      await evalJs(LINKER);
      await evalJs(`linkSel('.close', 0, 'library.html'); linkText('用我的素材', 'library-new.html'); linkText('恢复内置示范', 'library.html'); linkSel('.topbar .back', 0, 'workout.html');`);
      await evalJs(CHIP);
      const detailRaw = await evalJs(SERIALIZE);
      const detail = detailRaw.replace(/<base[^>]*>/, '');
      writeFileSync(join(OUT, 'library-detail.html'), detail, 'utf8');
      settings['library-detail.html'] = { original: { kind: 'app', size: '390x844' } };
      const hasSheet = detail.includes('class="sheet"') || detail.includes('示范对象');
      console.log(`✔ /library（详情）-> library-detail.html  详情打开=${hasSheet}`);
      await send('Page.navigate', { url: `${BASE}${route}` });
      await sleep(2400);
      await evalJs(LINKER);
      await evalJs(TABBAR);
      await evalJs(`linkSel('.topbar .back', 0, '${BACK[name]}');`);
      await evalJs(links);
      await evalJs(CHIP);
    }
  }

  const html = (await evalJs(SERIALIZE)).replace(/<base[^>]*>/, '');
  writeFileSync(join(OUT, `${name}.html`), html, 'utf8');
  settings[`${name}.html`] = { original: { kind: 'app', size: '390x844' } };

  console.log(`✔ ${route.padEnd(28)} -> ${name}.html (${Math.round(html.length / 1024)} KB)`);
}

writeFileSync(
  join(OUT, 'page-settings.json'),
  JSON.stringify({ screens: settings, devices: ['390x844'], format: 'dsh-design-studio/page-settings@1' }, null, 2),
  'utf8'
);

/* ── 屏目录 ── */
const cards = [...SCREENS.map(([n, r, t, d]) => [n, r, t, d]), ['library-detail', '/library（点开一行）', '动作示范详情', 'GIF / 中文分步说明 / 示范对象，可换成本机素材']]
  .map(
    ([n, r, t, d], i) => `      <a class="item" href="${n}.html">
        <span class="no">${String(i + 1).padStart(2, '0')}</span>
        <span class="body">
          <span class="t">${t}</span>
          <span class="d">${d}</span>
          <span class="r">${r}</span>
        </span>
        <span class="arrow">→</span>
      </a>`
  )
  .join('\n');

writeFileSync(
  join(OUT, 'index.html'),
  `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Orea · 吃与练 —— 屏目录</title>
<style>
  :root { --ink:#14161a; --ink2:#8a8f98; --line:#eceef2; --bg:#fff; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif; }
  .wrap { max-width: 560px; margin: 0 auto; padding: 28px 20px 48px; }
  h1 { font-size: 30px; font-weight: 800; letter-spacing: -0.03em; margin: 0 0 4px; }
  .sub { color: var(--ink2); font-size: 13px; margin: 0 0 22px; }
  .item { display:flex; align-items:center; gap:14px; padding:14px 4px; border-top:1px solid var(--line); text-decoration:none; color:inherit; }
  .item:last-child { border-bottom:1px solid var(--line); }
  .item:hover .t { color:#2f80ed; }
  .no { font-size:11px; color:var(--ink2); width:20px; }
  .body { flex:1; display:grid; gap:2px; min-width:0; }
  .t { font-size:15px; font-weight:600; }
  .d { font-size:12px; color:var(--ink2); }
  .r { font-size:11px; color:#b9bec7; font-family:ui-monospace,Menlo,monospace; }
  .arrow { color:var(--ink2); }
</style>
</head>
<body>
  <div class="wrap">
    <h1>Orea · 吃与练</h1>
    <p class="sub">16 屏静态快照 · 点任意一屏进去，屏里也能互相跳（底栏、按钮、卡片都可以点）</p>
${cards}
  </div>
</body>
</html>
`,
  'utf8'
);

ws.close();
child.kill();
console.log(`\n共 ${SCREENS.length + 1} 屏 + index.html，存到 ${OUT}`);
process.exit(0);
