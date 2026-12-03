<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import EmptyList from '../components/EmptyState.vue';
import { activityApi, type ActivitiesResponse, type ActivityType } from '../api/activity.ts';
import { api } from '../api/client.ts';
import { useAppStore } from '../stores/app.ts';

type Session = { id: number; date: string; title: string | null; started_at: string; ended_at: string | null; intensity: number | null; volume_kg: number; sets_json: string | null };

const router = useRouter();
const route = useRoute();
const store = useAppStore();

const range = ref<'week' | 'month'>(route.query.range === 'month' ? 'month' : 'week');
const anchor = ref(new Date());
const acts = ref<ActivitiesResponse | null>(null);
const sessions = ref<Session[]>([]);
const types = ref<ActivityType[]>([]);
const weightKg = ref(58);

const WEEKDAY = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayIso = iso(new Date());

const bounds = computed(() => {
  const a = new Date(anchor.value);
  if (range.value === 'week') {
    const day = a.getDay();
    const start = new Date(a);
    start.setDate(a.getDate() + (day === 0 ? -6 : 1 - day));
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { start, end };
  }
  return { start: new Date(a.getFullYear(), a.getMonth(), 1), end: new Date(a.getFullYear(), a.getMonth() + 1, 0) };
});

const rangeLabel = computed(() => {
  const { start, end } = bounds.value;
  if (range.value === 'week') return `${start.getMonth() + 1}月${start.getDate()}日 – ${end.getMonth() + 1}月${end.getDate()}日`;
  return `${start.getFullYear()}年${start.getMonth() + 1}月`;
});

/** 月历格子：按周一起算，前后补空 */
const monthCells = computed(() => {
  const { start, end } = bounds.value;
  const firstDow = (start.getDay() + 6) % 7;
  const cells: Array<{ key: string; dom: number | null; icons: Array<{ icon: string; color: string }>; count: number; isToday: boolean }> = [];
  for (let i = 0; i < firstDow; i += 1) cells.push({ key: `pad-${i}`, dom: null, icons: [], count: 0, isToday: false });
  for (let d = 1; d <= end.getDate(); d += 1) {
    const date = iso(new Date(end.getFullYear(), end.getMonth(), d));
    const hit = dayMap.value.get(date);
    cells.push({ key: date, dom: d, icons: hit?.icons ?? [], count: hit?.count ?? 0, isToday: date === todayIso });
  }
  return cells;
});

const weekCells = computed(() => {
  const { start } = bounds.value;
  return WEEKDAY.map((label, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const key = iso(d);
    const hit = dayMap.value.get(key);
    return {
      key,
      label,
      dom: d.getDate(),
      icons: hit?.icons ?? [],
      count: hit?.count ?? 0,
      isToday: key === todayIso
    };
  });
});

/** 消耗柱：周 7 根 / 月按周聚合（一个月 30 根太细） */
const bars = computed(() => {
  if (!acts.value) return [];
  const map = new Map([...dayMap.value.entries()].map(([date, v]) => [date, v.kcal]));
  if (range.value === 'week') {
    const { start } = bounds.value;
    return WEEKDAY.map((label, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      return { key: iso(d), label: label.slice(1), value: map.get(iso(d)) ?? 0 };
    });
  }
  const { end } = bounds.value;
  const buckets = new Map<number, number>();
  for (let d = 1; d <= end.getDate(); d += 1) {
    const week = Math.floor((d - 1) / 7);
    buckets.set(week, (buckets.get(week) ?? 0) + (map.get(iso(new Date(end.getFullYear(), end.getMonth(), d))) ?? 0));
  }
  return [...buckets.entries()].map(([w, v]) => ({ key: `w${w}`, label: `${w * 7 + 1}`, value: v }));
});

const maxBar = computed(() => Math.max(1, ...bars.value.map((b) => b.value)));

const durationText = computed(() => {
  const m = totals.value.minutes;
  if (!m) return '0 分钟';
  const h = Math.floor(m / 60);
  return h ? `${h}小时${m % 60 ? ` ${m % 60}分钟` : ''}` : `${m} 分钟`;
});

const typeMap = computed(() => new Map(types.value.map((t) => [t.id, t])));

/** 力量训练也折成消耗与时长：MET 按强度 3.5+0.8×强度，时长按 session 起止 */
function sessionMetrics(s: Session) {
  const weight = weightKg.value;
  const minutes = s.started_at && s.ended_at
    ? Math.max(5, Math.round((new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()) / 60000))
    : Math.max(20, setsOf(s) * 3);
  const met = 3.5 + (s.intensity ?? 3) * 0.8;
  return { minutes, kcal: Math.round((met * 3.5 * weight) / 200 * minutes) };
}

const sessionsInRange = computed(() =>
  sessions.value.filter((x) => x.date >= iso(bounds.value.start) && x.date <= iso(bounds.value.end))
);

/** 按天合并：运动记录 + 力量训练 */
const dayMap = computed(() => {
  const map = new Map<string, { kcal: number; minutes: number; count: number; icons: Array<{ icon: string; color: string }> }>();
  for (const d of acts.value?.days ?? []) {
    map.set(d.date, { kcal: d.kcal, minutes: d.minutes, count: d.count, icons: [...d.icons] });
  }
  for (const s of sessionsInRange.value) {
    const m = sessionMetrics(s);
    const cur = map.get(s.date) ?? { kcal: 0, minutes: 0, count: 0, icons: [] };
    cur.kcal += m.kcal;
    cur.minutes += m.minutes;
    cur.count += 1;
    if (cur.icons.length < 3 && !cur.icons.some((x) => x.icon === '🏋️')) cur.icons.push({ icon: '🏋️', color: '#6c5ce7' });
    map.set(s.date, cur);
  }
  return map;
});

const totals = computed(() => {
  let kcal = 0;
  let minutes = 0;
  let count = 0;
  for (const v of dayMap.value.values()) {
    kcal += v.kcal;
    minutes += v.minutes;
    count += v.count;
  }
  const days = dayMap.value.size;
  return { kcal: Math.round(kcal), minutes, count, activeDays: days, avgKcal: days ? Math.round(kcal / days) : 0 };
});

/** 记录列表：运动记录 + 力量训练 session 混排 */
const rows = computed(() => {
  const a = (acts.value?.items ?? []).map((x) => {
    const t = typeMap.value.get(x.type_id);
    return {
      key: `a${x.id}`,
      date: x.date,
      icon: t?.icon ?? '🏃',
      color: t?.color ?? 'var(--color-text-2)',
      title: x.name,
      meta: `${weekdayOf(x.date)} · ${Math.round(x.duration_sec / 60)} 分钟${x.distance_km ? ` · ${x.distance_km} km` : ''}`,
      kcal: x.kcal,
      activityId: x.id
    };
  });
  const s = sessions.value
    .filter((x) => x.date >= iso(bounds.value.start) && x.date <= iso(bounds.value.end))
    .map((x) => ({
      key: `s${x.id}`,
      date: x.date,
      icon: '🏋️',
      color: 'var(--color-sleep)',
      title: x.title ?? '力量训练',
      meta: `${weekdayOf(x.date)} · ${setsOf(x)} 组· ${x.volume_kg} kg`,
      kcal: null as number | null,
      activityId: null as number | null
    }));
  return [...a, ...s].sort((p, q) => q.date.localeCompare(p.date));
});

function weekdayOf(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  return WEEKDAY[(d.getDay() + 6) % 7];
}

function setsOf(s: Session): number {
  const list = JSON.parse(s.sets_json ?? '[]') as Array<{ done?: boolean }>;
  return list.filter((x) => x.done !== false).length;
}

function setRange(next: 'week' | 'month') {
  range.value = next;
  router.replace({ query: { ...route.query, range: next } });
  load();
}

function shift(delta: number) {
  const a = new Date(anchor.value);
  if (range.value === 'week') a.setDate(a.getDate() + delta * 7);
  else a.setMonth(a.getMonth() + delta);
  anchor.value = a;
  load();
}

async function load() {
  const month = `${anchor.value.getFullYear()}-${pad(anchor.value.getMonth() + 1)}`;
  const [res, ses] = await Promise.all([
    activityApi.list(
      range.value === 'month'
        ? { month }
        : { from: iso(bounds.value.start), to: iso(bounds.value.end) }
    ),
    api.getSessions(200)
  ]);
  acts.value = res;
  sessions.value = (ses.sessions as Session[]).filter((x) => x.sets_json);
}

onMounted(async () => {
  const [t, me] = await Promise.all([activityApi.types(), api.getMe()]);
  types.value = t.types;
  weightKg.value = me.profile.weightKg ?? 58;
  await load();
});

async function removeActivity(id: number) {
  await activityApi.remove(id);
  await load();
}
</script>

<template>
  <div class="page">
    <header class="head">
      <h1>运动</h1>
      <button class="round" type="button" aria-label="添加运动记录" @click="router.push('/workout/add')">＋</button>
    </header>

    <div class="seg">
      <button class="seg-item" :class="{ 'seg-item--on': range === 'week' }" type="button" @click="setRange('week')">按周查看</button>
      <button class="seg-item" :class="{ 'seg-item--on': range === 'month' }" type="button" @click="setRange('month')">按月查看</button>
    </div>

    <div class="datenav">
      <button class="nav" type="button" @click="shift(-1)">‹</button>
      <span class="date">{{ rangeLabel }}</span>
      <button class="nav" type="button" @click="shift(1)">›</button>
    </div>

    <!-- 运动消耗 -->
    <section class="card">
      <div class="burn">
        <div>
          <div class="label"><span>🔥</span> 运动消耗</div>
          <div class="burn-value">
            <span class="bignum">{{ totals.kcal }}</span>
            <span class="unit">kcal</span>
          </div>
          <div class="caption">日均消耗：{{ totals.avgKcal }} kcal</div>
        </div>
        <div class="chart">
          <div v-for="b in bars" :key="b.key" class="col" :title="`${b.label}: ${b.value} kcal`">
            <div class="col-bar" :class="{ 'col-bar--max': b.value === maxBar && b.value > 0 }" :style="{ height: `${Math.max(8, (b.value / maxBar) * 100)}%` }" />
          </div>
        </div>
      </div>
    </section>

    <div class="two">
      <section class="card mini">
        <div class="label"><span>⏱</span> 运动时长</div>
        <div class="mini-value">{{ durationText }}</div>
      </section>
      <section class="card mini">
        <div class="label"><span>💪</span> 平均强度</div>
        <div class="mini-value">{{ totals.avgIntensity ? totals.avgIntensity.toFixed(1) : '—' }} <span class="unit">/ 5</span></div>
      </section>
    </div>

    <!-- 周视图：一周小条 -->
    <section v-if="range === 'week'" class="card">
      <div class="label"><span>📅</span> 本周已运动</div>
      <div class="count"><span class="bignum">{{ totals.count }}</span><span class="unit">次</span></div>
      <div class="strip">
        <div v-for="d in weekCells" :key="d.key" class="wd" :class="{ 'wd--today': d.isToday }">
          <span class="wd-label">{{ d.label.slice(1) }}</span>
          <span v-if="d.icons.length" class="wd-badge" :style="{ background: `${d.icons[0]!.color}1f`, color: d.icons[0]!.color }">{{ d.icons[0]!.icon }}</span>
          <span v-else class="wd-empty">{{ d.dom }}</span>
        </div>
      </div>
    </section>

    <!-- 月视图：整月日历 -->
    <section v-else class="card">
      <div class="label"><span>📅</span> 本月已运动</div>
      <div class="count"><span class="bignum">{{ totals.count }}</span><span class="unit">次</span></div>
      <div class="cal-head">
        <span v-for="w in WEEKDAY" :key="w">{{ w.slice(1) }}</span>
      </div>
      <div class="cal">
        <div v-for="c in monthCells" :key="c.key" class="cell" :class="{ 'cell--today': c.isToday, 'cell--empty': !c.dom }">
          <template v-if="c.dom">
            <span class="cell-dom">{{ c.dom }}</span>
            <span v-if="c.icons.length" class="cell-icons">
              <i v-for="(ic, i) in c.icons" :key="i" :style="{ color: ic.color }">{{ ic.icon }}</i>
            </span>
          </template>
        </div>
      </div>
    </section>

    <!-- 记录列表 -->
    <section v-if="rows.length" class="card">
      <div class="rec" v-for="r in rows" :key="r.key">
        <span class="rec-icon" :style="{ background: `${r.color}1f`, color: r.color }">{{ r.icon }}</span>
        <div class="rec-body">
          <div class="rec-name">{{ r.title }}</div>
          <div class="rec-meta">{{ r.meta }}</div>
        </div>
        <div class="rec-kcal">
          <template v-if="r.kcal !== null">{{ r.kcal }} kcal</template>
          <button v-else class="del" type="button" aria-label="查看" @click="router.push('/plan')">›</button>
        </div>
        <button v-if="r.activityId" class="del" type="button" aria-label="删除" @click="removeActivity(r.activityId)">×</button>
      </div>
    </section>

    <section v-else class="card">
      <EmptyList title="这个区间还没有运动记录" subtitle="点右上角 ＋ 选一个运动项目，填一下时长就记上了" />
    </section>

    <!-- 计划入口 -->
    <section class="card">
      <div class="row row--between">
        <div class="label"><span>🏋️</span> 健身房训练计划</div>
        <button class="link" type="button" @click="router.push('/library')">动作库</button>
      </div>
      <p class="caption">三分化 / 五分化 / 自由分化；可以自己排，也可以用样例计划改。</p>
      <button class="btn btn--block btn--accent" type="button" @click="router.push('/plan')">进入训练计划</button>
    </section>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-2) 0 var(--sp-3);
}

h1 {
  font-family: var(--font-display);
  font-size: var(--text-h1);
  line-height: var(--lh-h1);
  font-weight: 800;
  letter-spacing: -0.03em;
}

.round {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--color-line-strong);
  border-radius: 50%;
  background: var(--color-surface);
  font-size: var(--text-h2);
  line-height: 1;
}

.seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: var(--r-pill);
  background: var(--color-surface-2);
  margin-bottom: var(--sp-3);
}

.seg-item {
  min-height: 40px;
  border: 0;
  border-radius: var(--r-pill);
  background: none;
  color: var(--color-text-2);
  font-size: var(--text-small);
  font-weight: 600;
}

.seg-item--on {
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: 0 2px 8px rgba(20, 22, 26, 0.08);
}

.datenav {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-4);
  margin-bottom: var(--sp-3);
}

.nav {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--color-surface-2);
  color: var(--color-text-2);
  font-size: var(--text-h2);
  line-height: 1;
}

.date {
  font-size: var(--text-small);
  font-weight: 600;
}

.label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.burn {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-4);
}

.burn-value {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin: 6px 0 2px;
}

.burn-value .bignum {
  font-size: var(--text-h1);
}

.unit {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.chart {
  display: flex;
  align-items: flex-end;
  gap: 5px;
  height: 68px;
  min-width: 132px;
}

.col {
  display: flex;
  align-items: flex-end;
  height: 100%;
  flex: 1 1 auto;
}

.col-bar {
  width: 100%;
  border-radius: 4px;
  background: #ffe1da;
  min-height: 8px;
}

.col-bar--max {
  background: var(--color-energy);
}

.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--gap-card);
  margin-top: var(--gap-card);
}

.mini {
  display: grid;
  gap: 6px;
}

.mini-value {
  font-size: var(--text-h2);
  font-weight: 800;
  letter-spacing: -0.02em;
}

.count {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin: 6px 0 var(--sp-3);
}

.count .bignum {
  font-size: var(--text-h1);
}

.strip {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}

.wd {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 4px 0;
  border-radius: var(--r-sm);
}

.wd--today {
  background: var(--color-surface-2);
}

.wd-label {
  font-size: 11px;
  color: var(--color-text-2);
}

.wd-badge {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-size: 14px;
}

.wd-empty {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  font-size: 11px;
  color: var(--color-text-3);
}

.cal-head,
.cal {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}

.cal-head {
  margin-bottom: 4px;
}

.cal-head span {
  font-size: 11px;
  color: var(--color-text-2);
  text-align: center;
}

.cell {
  display: grid;
  justify-items: center;
  gap: 1px;
  min-height: 46px;
  padding: 4px 0;
  border-radius: var(--r-sm);
  background: var(--color-surface-2);
}

.cell--empty {
  background: none;
}

.cell--today {
  background: var(--color-primary-weak);
  box-shadow: inset 0 0 0 1px var(--color-text);
}

.cell-dom {
  font-size: 11px;
  color: var(--color-text-2);
}

.cell-icons {
  display: flex;
  gap: 1px;
  font-size: 12px;
  line-height: 1;
}

.cell-icons i {
  font-style: normal;
}

.rec {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-2) 0;
}

.rec + .rec {
  border-top: 1px solid var(--color-line);
}

.rec-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  font-size: 17px;
  flex: 0 0 auto;
}

.rec-body {
  flex: 1 1 auto;
  min-width: 0;
}

.rec-name {
  font-size: var(--text-body);
}

.rec-meta {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.rec-kcal {
  font-size: var(--text-small);
  color: var(--color-text-2);
  white-space: nowrap;
}

.del {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--color-surface-2);
  color: var(--color-text-3);
  font-size: var(--text-body);
  line-height: 1;
}

.link {
  min-height: 32px;
  border: 0;
  background: none;
  color: var(--color-text-2);
  font-size: var(--text-caption);
}
</style>
