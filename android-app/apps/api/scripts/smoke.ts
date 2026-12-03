/**
 * 端到端冒烟测试：把所有对外接口真跑一遍，打印状态与关键字段。
 * 用法（先起服务）：node scripts/smoke.ts
 */
const BASE = process.env.OREA_API ?? 'http://127.0.0.1:8787';

type Check = { name: string; ok: boolean; detail: string };

const checks: Check[] = [];

async function hit(
  name: string,
  path: string,
  init?: { method?: string; body?: unknown },
  pick?: (json: any) => string,
  expectFail = false
): Promise<any> {
  try {
    const headers: Record<string, string> = init?.body ? { 'content-type': 'application/json' } : {};
    const res = await fetch(`${BASE}${path}`, {
      method: init?.method ?? 'GET',
      headers,
      body: init?.body ? JSON.stringify(init.body) : undefined
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text.slice(0, 200) };
    }
    const detail = pick ? pick(json) : `${res.status} ${text.slice(0, 120)}`;
    const ok = expectFail ? res.status >= 400 && res.status < 500 : res.ok;
    checks.push({ name, ok: ok && !!json, detail: `${res.status} · ${detail}` });
    return json;
  } catch (err) {
    checks.push({ name, ok: false, detail: `ERR ${err instanceof Error ? err.message : String(err)}` });
    return null;
  }
}

const today = new Date();
const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

await hit('health', '/api/health', undefined, (j) => `foods=${j.counts?.foods} exercises=${j.counts?.exercises}`);

await hit('foods 搜索 鸡胸', `/api/foods?q=${encodeURIComponent('鸡胸')}`, undefined, (j) => {
  const first = j.items?.[0];
  return `${j.count} 条 · 首位=${first?.name_zh} ${first?.kcal}kcal (${first?.match})`;
});

await hit('foods 搜索 西兰花（3 字走 FTS）', `/api/foods?q=${encodeURIComponent('西兰花')}`, undefined, (j) => {
  const first = j.items?.[0];
  return `首位=${first?.name_zh} ${first?.kcal}kcal (${first?.match})`;
});

const labelText = `营养成分表
项目 每100克 NRV%
能量 577kJ 7%
蛋白质 6.0g 10%
脂肪 3.2g 5%
—饱和脂肪 1.1g 6%
碳水化合物 20.0g 7%
—糖 5.0g
膳食纤维 2.1g 8%
钠 400mg 20%`;

await hit('label 解析', '/api/label/parse', { method: 'POST', body: { text: labelText } }, (j) => {
  return `kcal=${j.per100?.kcal} 蛋白=${j.per100?.protein_g}g basis=${j.energyBasis} 置信=${j.confidence} 警告=${j.warnings?.length ?? 0}`;
});

const saved = await hit(
  'label 保存为自定义食物',
  '/api/label/save',
  { method: 'POST', body: { text: labelText, name: '全麦吐司（标签样例）', brand: 'Demo', servingG: 30 } },
  (j) => `foodId=${j.foodId} ${j.food?.name_zh} ${j.food?.kcal}kcal`
);

const barcode = await hit('条码 · 本地/缓存/OFF', '/api/foods/barcode/3017620422003', undefined, (j) => {
  return j.found ? `${j.food?.name_zh} ${j.food?.kcal}kcal · ${j.provider} · 依据=${j.food?.energy_basis}` : `not found: ${j.reason}`;
});

await hit('条码 · 校验位错误应 400', '/api/foods/barcode/4006381333932', undefined, (j) => j.reason ?? 'no reason', true);

const foodId = saved?.foodId ?? barcode?.food?.id;
await hit(
  '写入一条饮食记录',
  '/api/entries',
  { method: 'POST', body: { date: iso, meal: 'lunch', foodId, grams: 80, quantityLabel: '2 片', source: 'barcode' } },
  (j) => `${j.entry?.name} ${j.entry?.kcal}kcal → 当日合计 ${j.totals?.kcal}kcal`
);

await hit('当日记录', `/api/entries?date=${iso}`, undefined, (j) => `${j.entries?.length} 条 · ${j.totals?.kcal}kcal`);
await hit('日统计', `/api/stats/day?date=${iso}`, undefined, (j) => `进度 ${j.progress?.kcal}% 剩余 ${j.remaining?.kcal}kcal`);
await hit('区间统计', '/api/stats/range', undefined, (j) => {
  return `${j.label} · 有记录 ${j.averages?.basisDays} 天 · 日均 ${j.averages?.kcal}kcal`;
});

const weekStart = (() => {
  const d = new Date(today);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();
await hit('周报', `/api/reports/${weekStart}`, undefined, (j) => `${j.status} · ${j.headline ?? ''}`);

await hit('动作库筛选（胸）', '/api/exercises?bodyPart=bp_chest&limit=5', undefined, (j) => {
  return `${j.total} 个 · ${j.items?.slice(0, 2).map((x: any) => x.name_zh).join('/')}`;
});
await hit('动作库检索（深蹲）', `/api/exercises?q=${encodeURIComponent('深蹲')}`, undefined, (j) => `${j.total} 个`);
await hit('动作库分类法', '/api/exercises/taxonomy', undefined, (j) => {
  return `部位 ${j.bodyParts?.length} · 器械 ${j.equipments?.length} · 难度 ${j.difficulties?.map((d: any) => d.id).join(',')}`;
});

const plan = await hit('训练计划（预览生成）', '/api/workout/plan/generate', { method: 'POST', body: { daysPerWeek: 3, level: 'beginner', dryRun: true } }, (j) => {
  const train = j.plan?.days?.filter((d: any) => d.kind === 'train') ?? [];
  return `${train.length} 训练日 · 首日 ${train[0]?.exercises?.length} 个动作`;
});

await hit('当前计划', '/api/workout/plan', undefined, (j) => `${j.plan?.name ?? '无'} · ${j.plan?.days?.length ?? 0} 天`);

const firstEx = plan?.plan?.days?.[1]?.exercises?.[1];
await hit(
  '记录一次训练',
  '/api/workout/sessions',
  {
    method: 'POST',
    body: {
      date: iso,
      intensity: 3,
      title: plan?.plan?.days?.[1]?.title,
      sets: [
        { exerciseId: firstEx?.exerciseId ?? 1, exerciseName: firstEx?.name ?? '深蹲', weightKg: 20, reps: 12 },
        { exerciseId: firstEx?.exerciseId ?? 1, exerciseName: firstEx?.name ?? '深蹲', weightKg: 20, reps: 10 }
      ]
    }
  },
  (j) => `session=${j.session?.id} 容量 ${j.session?.volume_kg}kg · 本周 ${j.stats?.thisWeek} 次`
);

const transcript = '中午吃了一碗米饭和一份鸡胸肉，还有一个鸡蛋';
await hit('Agent 解析（不落库）', '/api/agent/log', { method: 'POST', body: { text: transcript, date: iso } }, (j) => {
  const items = (j.items ?? []).map((i: any) => `${i.foodName ?? i.query}×${i.grams}g`).join(' + ');
  const sum = (j.items ?? []).reduce((s: number, i: any) => s + (i.nutrition?.kcal ?? 0), 0);
  return `${j.intent} · ${items} · 本次合计 ${Math.round(sum)}kcal`;
});

await hit('Agent 解析并落库', '/api/agent/log', { method: 'POST', body: { text: transcript, date: iso, commit: true } }, (j) => {
  return `committed=${j.committed} ids=${j.createdIds?.join(',')} 当日 ${j.totals?.kcal}kcal`;
});

await hit('Agent 语音记水', '/api/agent/log', { method: 'POST', body: { text: '喝了一杯水', commit: true } }, (j) => `water=${j.waterMl}ml`);
await hit('Agent 记体重', '/api/agent/log', { method: 'POST', body: { text: '体重57.8公斤', commit: true } }, (j) => `weight=${j.weightKg}kg`);
await hit('Agent 交互日志', '/api/agent/turns?limit=3', undefined, (j) => `${j.turns?.length} 条`);

await hit('我的资料', '/api/me', undefined, (j) => `${j.profile?.nickname} · ${j.goals?.kcal}kcal · ${j.goalType ?? j.profile?.goalType}`);
await hit('重算目标', '/api/me/targets', { method: 'POST' }, (j) => `${j.calorieGoal}kcal P${j.proteinG}/F${j.fatG}/C${j.carbG} bmr=${j.bmr}`);

const fail = checks.filter((c) => !c.ok);
console.log('\n===== Orea API smoke =====');
for (const c of checks) console.log(`${c.ok ? '✔' : '✖'} ${c.name.padEnd(28)} ${c.detail}`);
console.log(`\n${checks.length - fail.length}/${checks.length} passed`);
process.exit(fail.length === 0 ? 0 : 1);
