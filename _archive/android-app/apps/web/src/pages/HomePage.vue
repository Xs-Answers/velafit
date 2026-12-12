<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, type Entry, type Me } from '../api/client.ts';
import { activityApi, type Activity } from '../api/activity.ts';
import { useAppStore } from '../stores/app.ts';

const store = useAppStore();
const router = useRouter();

const me = ref<Me | null>(null);
const water = ref(0);
const waterGoal = ref(2000);
const weight = ref<{ currentKg: number | null; targetKg: number | null }>({ currentKg: null, targetKg: null });
const activities = ref<Activity[]>([]);
const plan = ref<any>(null);

const today = new Date();
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const dateLabel = `${today.getMonth() + 1} 月 ${today.getDate()} 日 ${WEEK[today.getDay()]}`;

const day = computed(() => store.day);
const intake = computed(() => Math.round(day.value?.totals.kcal ?? 0));
const goalKcal = computed(() => Math.round(day.value?.goals.kcal ?? 2000));
const remain = computed(() => Math.max(0, goalKcal.value - intake.value));
const pct = computed(() => Math.min(100, Math.round((intake.value / Math.max(1, goalKcal.value)) * 100)));

const burn = computed(() => activities.value.reduce((s, a) => s + a.kcal, 0));

const carb = computed(() => ({ v: Math.round(day.value?.totals.carb_g ?? 0), g: Math.round(day.value?.goals.carb_g ?? 0) }));
const protein = computed(() => ({ v: Math.round(day.value?.totals.protein_g ?? 0), g: Math.round(day.value?.goals.protein_g ?? 0) }));
const fat = computed(() => ({ v: Math.round(day.value?.totals.fat_g ?? 0), g: Math.round(day.value?.goals.fat_g ?? 0) }));

const initials = computed(() => {
  const n = me.value?.profile.name ?? 'YS';
  return n.slice(0, 2).toUpperCase();
});

const todayIndex = computed(() => {
  const d = new Date().getDay();
  return d === 0 ? 7 : d;
});
const planDay = computed(() => plan.value?.days?.find((d: any) => d.dayIndex === todayIndex.value) ?? null);
const trainLabel = computed(() => (planDay.value?.kind === 'rest' ? '今天休息' : (planDay.value?.title ?? '还没有训练计划')));
const trainMeta = computed(() => {
  if (!planDay.value || planDay.value.kind === 'rest') return '休息也是训练的一部分，明天再练';
  const n = planDay.value.exercises.length;
  const sets = planDay.value.exercises.reduce((s: number, e: any) => s + (e.sets ?? 0), 0);
  return `${n} 个动作 · ${sets} 组 · 约 ${Math.max(15, n * 8)} 分钟`;
});

/** 最近的一条运动记录（今天优先） */
const recentActs = computed(() => activities.value.slice(0, 3));

const meals = computed(() => {
  const order = ['breakfast', 'lunch', 'dinner', 'snack', 'supper'];
  const labels: Record<string, string> = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '加餐', supper: '夜宵' };
  return order
    .map((m) => {
      const items = (day.value?.entries ?? []).filter((e: Entry) => e.meal === m);
      return { key: m, label: labels[m]!, kcal: items.reduce((s, e) => s + e.kcal, 0), items };
    })
    .filter((g) => g.items.length > 0);
});

function timeOf(e: Entry): string {
  const raw = (e as unknown as { created_at?: string }).created_at;
  if (!raw) return '';
  const dt = new Date(raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`);
  return Number.isNaN(dt.getTime()) ? '' : `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

function startTraining() {
  if (planDay.value && planDay.value.kind === 'train') router.push(`/workout/session/${planDay.value.dayIndex}`);
  else router.push('/plan');
}

function actIcon(a: Activity): { icon: string; color: string } {
  const map: Record<string, { icon: string; color: string }> = {
    cardio: { icon: '🏃', color: 'var(--color-water)' },
    gym: { icon: '🏋️', color: 'var(--color-run)' },
    outdoor: { icon: '🥾', color: 'var(--color-food)' },
    other: { icon: '🧘', color: 'var(--color-sleep)' }
  };
  return map[a.category] ?? map.other!;
}

onMounted(async () => {
  await store.load();
  const date = store.date;
  const [m, w, wt, acts, p] = await Promise.all([
    api.getMe(),
    api.getWater(date),
    api.getWeight(),
    activityApi.list({ from: date, to: date }),
    api.getPlan()
  ]);
  me.value = m;
  water.value = w.ml;
  waterGoal.value = w.goalMl;
  weight.value = { currentKg: wt.currentKg, targetKg: wt.targetKg };
  activities.value = acts.items;
  plan.value = p.plan;
});
</script>

<template>
  <div class="page">
    <header class="topbar">
      <div class="topbar-row">
        <div class="greet">
          <span class="date">{{ dateLabel }}</span>
          <h1 class="page-title">今天</h1>
        </div>
        <div class="top-actions">
          <button class="dot-btn" type="button" aria-label="数据趋势" @click="router.push('/stats')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15.5 9 10l3.6 3.4L20 5.6M20 5.6h-4.4M20 5.6V10" /></svg>
          </button>
          <button class="avatar" type="button" aria-label="我的" @click="router.push('/me')">{{ initials }}</button>
        </div>
      </div>
      <div class="segmented">
        <a class="is-active">按天</a>
        <a @click="router.push('/stats?range=week')">按周</a>
        <a @click="router.push('/stats?range=month')">按月</a>
      </div>
    </header>

    <main class="content">
      <!-- 能量环 -->
      <section class="card hero">
        <div class="hero-top">
          <div class="ring-wrap">
            <svg viewBox="0 0 160 160" aria-hidden="true">
              <defs>
                <linearGradient id="ringgrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#8fa5ff" />
                  <stop offset="60%" stop-color="#6b85f8" />
                  <stop offset="100%" stop-color="#4a63d8" />
                </linearGradient>
              </defs>
              <circle class="ring-track" cx="80" cy="80" r="66" />
              <circle
                class="ring-val"
                cx="80"
                cy="80"
                r="66"
                stroke-dasharray="414.7"
                :stroke-dashoffset="414.7 - (414.7 * pct) / 100"
              />
            </svg>
            <div class="ring-center">
              <span class="lbl">还可以吃</span>
              <span class="val num">{{ remain }}</span>
              <span class="unit">kcal</span>
            </div>
          </div>
          <div class="hero-stats">
            <div class="hs">
              <span class="hs-lbl">摄入热量</span>
              <span class="hs-line"><span class="hs-val num">{{ intake.toLocaleString() }}</span><span class="hs-unit">kcal</span></span>
              <div class="bar"><i :style="{ width: `${pct}%` }" /></div>
            </div>
            <div class="hs">
              <span class="hs-lbl">运动消耗</span>
              <span class="hs-line"><span class="hs-val num">{{ burn.toLocaleString() }}</span><span class="hs-unit">kcal</span></span>
              <div class="bar"><i class="burn" :style="{ width: `${Math.min(100, Math.round((burn / 500) * 100))}%` }" /></div>
            </div>
          </div>
        </div>
        <div class="hero-foot">
          <span>热量摄入（上限 <b>{{ goalKcal.toLocaleString() }}</b> kcal）</span>
          <span>今日目标 <b>{{ Math.round(goalKcal - burn).toLocaleString() }}</b> kcal</span>
        </div>
      </section>

      <!-- 三大营养素 -->
      <section class="card macros">
        <div class="m">
          <span class="m-name">碳水</span>
          <div class="m-top"><span class="m-val num">{{ carb.v }}</span><span class="m-max">/ {{ carb.g }} g</span></div>
          <div class="bar"><i class="carb" :style="{ width: `${Math.min(100, (carb.v / Math.max(1, carb.g)) * 100)}%` }" /></div>
        </div>
        <div class="m">
          <span class="m-name">蛋白质</span>
          <div class="m-top"><span class="m-val num">{{ protein.v }}</span><span class="m-max">/ {{ protein.g }} g</span></div>
          <div class="bar"><i class="pro" :style="{ width: `${Math.min(100, (protein.v / Math.max(1, protein.g)) * 100)}%` }" /></div>
        </div>
        <div class="m">
          <span class="m-name">脂肪</span>
          <div class="m-top"><span class="m-val num">{{ fat.v }}</span><span class="m-max">/ {{ fat.g }} g</span></div>
          <div class="bar"><i class="fat" :style="{ width: `${Math.min(100, (fat.v / Math.max(1, fat.g)) * 100)}%` }" /></div>
        </div>
      </section>

      <!-- 今日训练 -->
      <div class="sec-head">
        <h2>今日训练</h2>
        <button type="button" @click="router.push('/plan')">查看计划 ›</button>
      </div>
      <section class="card train">
        <div class="train-main">
          <span class="train-ic">🏋️</span>
          <div class="train-body">
            <h3>{{ trainLabel }}</h3>
            <span class="train-meta">{{ trainMeta }}</span>
          </div>
        </div>
        <button class="btn btn--block" type="button" @click="startTraining">
          {{ planDay?.kind === 'rest' ? '看看训练计划' : '开始训练' }}
        </button>
      </section>

      <!-- 今日进度 -->
      <div class="sec-head">
        <h2>今日进度</h2>
        <button type="button" @click="router.push('/stats')">全部数据 ›</button>
      </div>
      <section class="metrics">
        <button class="metric" type="button" @click="router.push('/log')">
          <div class="metric-head">
            <span class="metric-ic ic-water">💧</span>
            <span class="metric-name">饮水</span>
          </div>
          <div class="metric-val"><b>{{ (water / 1000).toFixed(1) }}</b><span>/ {{ (waterGoal / 1000).toFixed(1) }} L</span></div>
          <div class="bar"><i class="water" :style="{ width: `${Math.min(100, (water / Math.max(1, waterGoal)) * 100)}%` }" /></div>
        </button>
        <button class="metric" type="button" @click="router.push('/me')">
          <div class="metric-head">
            <span class="metric-ic ic-weight">⚖️</span>
            <span class="metric-name">体重</span>
          </div>
          <div class="metric-val"><b>{{ weight.currentKg ?? '—' }}</b><span>/ 目标 {{ weight.targetKg ?? '—' }} kg</span></div>
          <div class="bar"><i class="weight" style="width: 64%" /></div>
        </button>
        <button class="metric" type="button" @click="router.push('/workout')">
          <div class="metric-head">
            <span class="metric-ic ic-run">🔥</span>
            <span class="metric-name">本周训练</span>
          </div>
          <div class="metric-val"><b>{{ me?.workout.thisWeek ?? 0 }}</b><span>/ 计划 {{ plan?.days.filter((d: any) => d.kind === 'train').length ?? 0 }} 次</span></div>
          <div class="bar"><i class="run" :style="{ width: `${Math.min(100, ((me?.workout.thisWeek ?? 0) / Math.max(1, plan?.days.filter((d: any) => d.kind === 'train').length ?? 1)) * 100)}%` }" /></div>
        </button>
        <button class="metric" type="button" @click="router.push('/log')">
          <div class="metric-head">
            <span class="metric-ic ic-protein">🍗</span>
            <span class="metric-name">蛋白质</span>
          </div>
          <div class="metric-val"><b>{{ protein.v }}</b><span>/ {{ protein.g }} g</span></div>
          <div class="bar"><i class="protein" :style="{ width: `${Math.min(100, (protein.v / Math.max(1, protein.g)) * 100)}%` }" /></div>
        </button>
      </section>

      <!-- 运动记录 -->
      <div class="sec-head">
        <h2>运动记录</h2>
        <button type="button" @click="router.push('/workout')">全部 ›</button>
      </div>
      <section v-if="recentActs.length" class="card acts">
        <div v-for="a in recentActs" :key="a.id" class="act">
          <span class="act-ic" :style="{ background: 'var(--tint-primary)', color: actIcon(a).color }">{{ actIcon(a).icon }}</span>
          <div class="act-body">
            <span class="act-name">{{ a.name }}</span>
            <span class="act-meta">
              {{ Math.round(a.duration_sec / 60) }} 分钟<i />
              <template v-if="a.distance_km">{{ a.distance_km }} km<i /></template>
              {{ a.start_time ? new Date(a.start_time).getHours() + ':00' : '今天' }}
            </span>
          </div>
          <div class="act-kcal">{{ a.kcal }}<span>kcal</span></div>
        </div>
      </section>
      <section v-else class="card empty">
        <p class="cap">今天还没有运动记录</p>
        <button class="btn btn--ghost btn--sm" type="button" @click="router.push('/workout/add')">记一次运动</button>
      </section>

      <!-- 今天吃了 -->
      <div class="sec-head">
        <h2>今天吃了</h2>
        <button type="button" @click="router.push('/log')">去看饮食 ›</button>
      </div>
      <section v-if="meals.length" class="card meals">
        <div v-for="g in meals" :key="g.key" class="meal">
          <div class="meal-head">
            <span class="meal-name">{{ g.label }}</span>
            <span class="meal-kcal num">{{ Math.round(g.kcal) }}<i>kcal</i></span>
          </div>
          <button v-for="e in g.items" :key="e.id" class="entry" type="button" @click="router.push(`/food/${e.food_id ?? e.id}`)">
            <span class="entry-name">{{ e.name }}</span>
            <span class="entry-time">{{ timeOf(e) }}</span>
            <span class="entry-kcal num">{{ Math.round(e.kcal) }}</span>
          </button>
        </div>
      </section>
      <section v-else class="card empty">
        <p class="cap">今天还没记录吃的</p>
        <button class="btn btn--accent btn--sm" type="button" @click="router.push('/capture')">记一餐</button>
      </section>
    </main>
  </div>
</template>

<style scoped>
.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  padding: var(--sp-2) 0 var(--sp-3);
  background: linear-gradient(to bottom, var(--color-bg) 62%, rgba(245, 246, 250, 0));
  backdrop-filter: blur(14px) saturate(160%);
}

.topbar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  min-height: 40px;
}

.greet {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.greet .date {
  font-size: var(--text-caption);
  font-weight: 500;
  color: var(--color-text-2);
  letter-spacing: 0.02em;
}

.page-title {
  font-family: var(--font-display);
  font-size: var(--text-h1);
  line-height: 1.15;
  letter-spacing: 0.01em;
  font-weight: 800;
}

.top-actions {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
}

.dot-btn {
  width: 44px;
  height: 44px;
  border-radius: var(--r-pill);
  display: grid;
  place-items: center;
  background: var(--color-surface);
  box-shadow: inset 0 0 0 1px var(--color-line);
  color: var(--color-ink-soft);
}

.dot-btn svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.avatar {
  width: 44px;
  height: 44px;
  border-radius: var(--r-pill);
  background: linear-gradient(150deg, #dfe6ff, #eef1fe 60%, #f6f7ff);
  display: grid;
  place-items: center;
  box-shadow: inset 0 0 0 1px var(--color-line);
  font-family: var(--font-num);
  font-size: var(--text-caption);
  font-weight: 700;
  color: var(--color-primary-deep);
}

.segmented {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  background: var(--color-surface-3);
  border-radius: var(--r-pill);
  margin-top: var(--sp-3);
}

.segmented a {
  padding: 9px 15px;
  border-radius: var(--r-pill);
  font-size: var(--text-caption);
  line-height: 1;
  font-weight: 500;
  color: var(--color-text-2);
}

.segmented a.is-active {
  background: var(--color-surface);
  color: var(--color-text);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(11, 26, 51, 0.08);
}

.content {
  display: flex;
  flex-direction: column;
  gap: var(--gap-card);
}

/* 能量环 */
.hero {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  padding: var(--sp-5) var(--sp-4) var(--sp-4);
}

.hero-top {
  display: flex;
  align-items: center;
  gap: var(--sp-4);
}

.ring-wrap {
  position: relative;
  width: 152px;
  height: 152px;
  flex: 0 0 152px;
}

.ring-wrap svg {
  width: 152px;
  height: 152px;
  display: block;
}

.ring-track {
  fill: none;
  stroke: var(--color-surface-3);
  stroke-width: 11;
}

.ring-val {
  fill: none;
  stroke: url(#ringgrad);
  stroke-width: 11;
  stroke-linecap: round;
  transform: rotate(-90deg);
  transform-origin: 80px 80px;
  transition: stroke-dashoffset var(--dur-base) var(--ease-out);
}

.ring-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
}

.ring-center .lbl {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  font-weight: 500;
}

.ring-center .val {
  font-size: var(--text-display);
  font-weight: 700;
  line-height: 1;
}

.ring-center .unit {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.hero-stats {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.hs {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.hs-lbl {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  font-weight: 500;
}

.hs-line {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.hs-val {
  font-size: var(--text-h2);
  font-weight: 700;
  line-height: 1;
}

.hs-unit {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.bar {
  height: 6px;
  border-radius: var(--r-pill);
  background: var(--color-surface-3);
  overflow: hidden;
}

.bar > i {
  display: block;
  height: 100%;
  border-radius: var(--r-pill);
  background: var(--color-primary);
}

.hs .bar i.burn {
  background: var(--color-burn);
}

.hero-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: var(--sp-3);
  border-top: 1px solid var(--color-line);
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.hero-foot b {
  font-family: var(--font-num);
  font-weight: 700;
  color: var(--color-ink-soft);
}

/* 营养素 */
.macros {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--sp-4);
}

.m {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.m-name {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  font-weight: 500;
}

.m-top {
  display: flex;
  align-items: baseline;
  gap: 2px;
  white-space: nowrap;
}

.m-val {
  font-size: 17px;
  font-weight: 700;
  line-height: 1;
}

.m-max {
  font-size: var(--text-caption);
  color: var(--color-text-3);
}

.m .bar {
  height: 5px;
}

.m .bar i.carb {
  background: var(--color-carb);
}

.m .bar i.pro {
  background: var(--color-protein);
}

.m .bar i.fat {
  background: var(--color-fat);
}

/* 分区标题 */
.sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 2px 0;
}

.sec-head h2 {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.sec-head button {
  border: 0;
  background: none;
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

/* 今日训练 */
.train {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.train-main {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
}

.train-ic {
  width: 62px;
  height: 62px;
  border-radius: var(--r-md);
  display: grid;
  place-items: center;
  font-size: 28px;
  background: var(--tint-primary);
  flex: 0 0 62px;
}

.train-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.train-body h3 {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.train-meta {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.train .btn {
  height: 46px;
}

/* 指标网格 */
.metrics {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--sp-3);
}

.metric {
  background: var(--color-surface);
  border-radius: var(--r-md);
  padding: 13px 14px;
  box-shadow: var(--shadow-1);
  display: flex;
  flex-direction: column;
  gap: 9px;
  border: 0;
  text-align: left;
}

.metric-head {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
}

.metric-ic {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  flex: 0 0 30px;
  font-size: 15px;
}

.metric-name {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  font-weight: 500;
}

.metric-val {
  display: flex;
  align-items: baseline;
  gap: 3px;
  white-space: nowrap;
}

.metric-val b {
  font-family: var(--font-num);
  font-size: var(--text-h2);
  font-weight: 700;
  line-height: 1;
}

.metric-val span {
  font-size: var(--text-caption);
  color: var(--color-text-3);
}

.metric .bar {
  height: 4px;
}

.ic-water {
  background: var(--tint-water);
}

.ic-weight {
  background: var(--tint-burn);
}

.ic-run {
  background: var(--tint-run);
}

.ic-protein {
  background: var(--tint-food);
}

.bar > i.water {
  background: var(--color-water);
}

.bar > i.weight {
  background: var(--color-weight);
}

.bar > i.run {
  background: var(--color-run);
}

.bar > i.protein {
  background: var(--color-protein);
}

/* 运动记录 */
.acts {
  padding: 4px var(--sp-4);
}

.act {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: 13px 0;
  border-top: 1px solid var(--color-line);
}

.act:first-child {
  border-top: 0;
}

.act-ic {
  width: 42px;
  height: 42px;
  border-radius: var(--r-pill);
  flex: 0 0 42px;
  display: grid;
  place-items: center;
  font-size: 20px;
}

.act-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.act-name {
  font-size: var(--text-body);
  font-weight: 600;
  letter-spacing: -0.01em;
}

.act-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.act-meta i {
  width: 1px;
  height: 9px;
  background: var(--color-line-strong);
  display: block;
}

.act-kcal {
  font-family: var(--font-num);
  font-size: var(--text-body);
  font-weight: 700;
  text-align: right;
}

.act-kcal span {
  display: block;
  font-size: var(--text-caption);
  color: var(--color-text-3);
  font-weight: 500;
}

/* 今天吃了 */
.meals {
  padding: 4px var(--sp-4) var(--sp-2);
}

.meal {
  padding: var(--sp-3) 0;
  border-top: 1px solid var(--color-line);
}

.meal:first-child {
  border-top: 0;
}

.meal-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 2px;
}

.meal-name {
  font-size: var(--text-body);
  font-weight: 700;
}

.meal-kcal {
  font-size: var(--text-small);
  font-weight: 700;
}

.meal-kcal i {
  font-style: normal;
  font-size: var(--text-caption);
  color: var(--color-text-3);
  margin-left: 2px;
  font-weight: 500;
}

.entry {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  width: 100%;
  min-height: 40px;
  border: 0;
  background: none;
  text-align: left;
  font-size: var(--text-small);
}

.entry-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.entry-time {
  font-size: var(--text-caption);
  color: var(--color-text-3);
}

.entry-kcal {
  font-size: var(--text-small);
  color: var(--color-text-2);
  min-width: 34px;
  text-align: right;
}

.empty {
  display: grid;
  gap: var(--sp-3);
  justify-items: center;
  padding: var(--sp-5) var(--sp-4);
}

.cap {
  font-size: var(--text-small);
  color: var(--color-text-2);
}
</style>
