<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import Donut from '../components/Donut.vue';
import MiniRing from '../components/MiniRing.vue';
import EmptyState from '../components/EmptyState.vue';
import { api, type Entry } from '../api/client.ts';
import { useAppStore } from '../stores/app.ts';

const store = useAppStore();
const router = useRouter();
const entries = ref<Entry[]>([]);

const mealOrder = ['breakfast', 'lunch', 'dinner', 'snack', 'supper'];
const mealLabels: Record<string, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
  supper: '夜宵'
};

const d = computed(() => new Date(`${store.date}T00:00:00`));
const isToday = computed(() => store.date === new Date().toISOString().slice(0, 10));
const dateText = computed(() => (isToday.value ? `今天，${d.value.getMonth() + 1}月${d.value.getDate()}日` : `${d.value.getMonth() + 1}月${d.value.getDate()}日 周${['日', '一', '二', '三', '四', '五', '六'][d.value.getDay()]}`));

const kcal = computed(() => Math.round(store.day?.totals.kcal ?? 0));
const goalKcal = computed(() => Math.round(store.day?.goals.kcal ?? 2000));
const over = computed(() => Math.max(0, kcal.value - goalKcal.value));
const remainKcal = computed(() => Math.max(0, goalKcal.value - kcal.value));

const carbLeft = computed(() => Math.max(0, Math.round((store.day?.goals.carb_g ?? 0) - (store.day?.totals.carb_g ?? 0))));
const fatLeft = computed(() => Math.max(0, Math.round((store.day?.goals.fat_g ?? 0) - (store.day?.totals.fat_g ?? 0))));
const proteinLeft = computed(() => Math.max(0, Math.round((store.day?.goals.protein_g ?? 0) - (store.day?.totals.protein_g ?? 0))));

const carbPct = computed(() => ((store.day?.totals.carb_g ?? 0) / (store.day?.goals.carb_g || 1)) * 100);
const fatPct = computed(() => ((store.day?.totals.fat_g ?? 0) / (store.day?.goals.fat_g || 1)) * 100);
const proteinPct = computed(() => ((store.day?.totals.protein_g ?? 0) / (store.day?.goals.protein_g || 1)) * 100);

const groups = computed(() =>
  mealOrder
    .map((meal) => ({
      meal,
      label: mealLabels[meal] ?? meal,
      items: entries.value.filter((e) => e.meal === meal),
      kcal: entries.value.filter((e) => e.meal === meal).reduce((s, e) => s + e.kcal, 0)
    }))
    .filter((g) => g.items.length > 0)
);

/** 今日建议：按今天的数字生成，不吹牛也不说空话 */
const tip = computed(() => {
  const t = store.day?.totals;
  if (!t || t.entries === 0) return '今天还没有记录。拍一张、扫个码，或者直接说一句「中午吃了一碗米饭」，几秒钟就记完了。';
  if (over.value > 0) {
    return `今天已经吃到 ${kcal.value} kcal，超出上限 ${over.value} kcal。剩下的一餐建议以蔬菜和蛋白质为主，主食减半，避免夜里再补一顿。`;
  }
  if (proteinLeft.value > (store.day?.goals.protein_g ?? 100) * 0.4) {
    return `热量还剩 ${remainKcal.value} kcal，但蛋白质还差 ${proteinLeft.value} g。下一餐优先补一份鸡胸、鸡蛋或希腊酸奶，比再加主食更划算。`;
  }
  if (remainKcal.value < goalKcal.value * 0.15) {
    return `已经接近今天的上限（还剩 ${remainKcal.value} kcal）。想吃点东西就选低热量的水果或酸奶，别拖到晚餐前饿狠了再吃。`;
  }
  return `今天吃了 ${kcal.value} kcal，还剩 ${remainKcal.value} kcal，蛋白质还差 ${proteinLeft.value} g。整体节奏不错，保持这个吃法就行。`;
});

function shiftDay(delta: number) {
  const nd = new Date(`${store.date}T00:00:00`);
  nd.setDate(nd.getDate() + delta);
  const p = (n: number) => String(n).padStart(2, '0');
  store.date = `${nd.getFullYear()}-${p(nd.getMonth() + 1)}-${p(nd.getDate())}`;
  load();
}

function timeOf(e: Entry): string {
  const raw = (e as unknown as { created_at?: string }).created_at;
  if (!raw) return '';
  const iso = raw.includes('T') ? raw : raw.replace(' ', 'T') + 'Z';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

async function load() {
  await store.load();
  entries.value = store.day?.entries ?? [];
}

onMounted(load);

async function removeEntry(id: number) {
  await api.deleteEntry(id);
  await load();
}
</script>

<template>
  <div class="page">
    <!-- 顶栏：标题 + 两个圆钮 -->
    <header class="bar">
      <h1>{{ isToday ? '饮食' : '饮食' }}</h1>
      <div class="bar-actions">
        <button class="round" type="button" aria-label="扫码" @click="router.push('/capture?tab=barcode')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16" />
          </svg>
        </button>
        <button class="round" type="button" aria-label="日历" @click="router.push('/log')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="4" y="5" width="16" height="15" rx="3" />
            <path d="M4 10h16M9 3v4M15 3v4M9 15h2M14 15h1" />
          </svg>
        </button>
      </div>
    </header>

    <!-- 日期切换 -->
    <div class="datenav">
      <button class="nav" type="button" aria-label="前一天" @click="shiftDay(-1)">‹</button>
      <span class="date">{{ dateText }}</span>
      <button class="nav" type="button" aria-label="后一天" @click="shiftDay(1)">›</button>
    </div>

    <div v-if="store.error" class="error">{{ store.error }}</div>

    <!-- 主卡：热量 + 剩余三大营养素 -->
    <section class="card sum">
      <div class="sum-top">
        <div>
          <div class="sum-value">
            <span class="bignum">{{ kcal }}</span>
            <span class="unit">kcal</span>
          </div>
          <div class="sum-label">热量摄入（上限 {{ goalKcal }} kcal）</div>
        </div>
        <Donut
          :segments="[
            { value: store.day?.totals.carb_g ?? 0, color: 'var(--color-carb)' },
            { value: store.day?.totals.protein_g ?? 0, color: 'var(--color-protein)' },
            { value: store.day?.totals.fat_g ?? 0, color: 'var(--color-fat)' }
          ]"
          :size="62"
          :thickness="9"
        />
      </div>

      <div class="lefts">
        <div class="left-item">
          <MiniRing :percent="100 - carbPct" color="var(--color-carb)" :size="24" :thickness="2.6" />
          <div>
            <div class="left-val num">{{ carbLeft }}<i>g</i></div>
            <div class="left-label">剩余碳水</div>
          </div>
        </div>
        <div class="left-item">
          <MiniRing :percent="100 - fatPct" color="var(--color-fat)" :size="24" :thickness="2.6" />
          <div>
            <div class="left-val num">{{ fatLeft }}<i>g</i></div>
            <div class="left-label">剩余脂肪</div>
          </div>
        </div>
        <div class="left-item">
          <MiniRing :percent="100 - proteinPct" color="var(--color-protein)" :size="24" :thickness="2.6" />
          <div>
            <div class="left-val num">{{ proteinLeft }}<i>g</i></div>
            <div class="left-label">剩余蛋白质</div>
          </div>
        </div>
      </div>
    </section>

    <!-- 今日建议 -->
    <section class="card tip">
      <span class="spark">✦</span>
      <p>{{ tip }}</p>
    </section>

    <!-- 按餐分组 -->
    <div v-if="groups.length === 0" class="card">
      <EmptyState title="这一天还没有记录" subtitle="扫码、营养表、搜索或说一句话都能记">
        <button class="btn btn--sm btn--accent" type="button" @click="router.push('/capture')">去记录</button>
      </EmptyState>
    </div>

    <section v-for="g in groups" :key="g.meal" class="card meal">
      <div class="meal-head">
        <span class="meal-name">{{ g.label }}</span>
        <span class="meal-kcal">
          <span class="flame">🔥</span>
          <span class="num">{{ Math.round(g.kcal) }}</span> kcal
        </span>
      </div>
      <div v-for="e in g.items" :key="e.id" class="item">
        <div class="thumb">{{ e.name.slice(0, 1) }}</div>
        <div class="item-body">
          <div class="item-name">{{ e.name }}</div>
          <div class="item-meta">{{ timeOf(e) || `${Math.round(e.quantity_g)}g` }}</div>
        </div>
        <div class="item-kcal num">{{ Math.round(e.kcal) }} kcal</div>
        <button class="del" type="button" aria-label="删除" @click="removeEntry(e.id)">×</button>
      </div>
    </section>

  </div>
</template>

<style scoped>
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-2) 0 var(--sp-3);
}

h1 {
  font-family: var(--font-display);
  font-size: var(--text-h1);
  line-height: var(--lh-h1);
  font-weight: 800;
  letter-spacing: -0.03em;
}

.bar-actions {
  display: flex;
  gap: var(--sp-2);
}

.round {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--color-line-strong);
  border-radius: 50%;
  background: var(--color-surface);
}

.round svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: var(--color-text);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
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
  font-size: var(--text-body);
  font-weight: 600;
}

.error {
  margin-bottom: var(--sp-3);
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--color-warn-weak);
  color: var(--color-warn);
  font-size: var(--text-small);
}

/* 主卡 */
.sum {
  padding: var(--sp-4);
}

.sum-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-3);
  padding-bottom: var(--sp-4);
  border-bottom: 1px solid var(--color-line);
}

.sum-value {
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.sum-value .bignum {
  font-size: var(--text-display);
}

.unit {
  font-size: var(--text-small);
  font-weight: 600;
}

.sum-label {
  margin-top: 2px;
  font-size: var(--text-small);
  color: var(--color-text-2);
}

.lefts {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--sp-2);
  padding-top: var(--sp-4);
}

.left-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.left-val {
  font-size: var(--text-body);
  font-weight: 700;
}

.left-val i {
  font-style: normal;
  font-size: var(--text-caption);
  font-weight: 400;
  color: var(--color-text-2);
  margin-left: 1px;
}

.left-label {
  font-size: 11px;
  color: var(--color-text-2);
}

/* 建议 */
.tip {
  display: flex;
  gap: var(--sp-3);
  background: var(--color-surface-2);
  border-color: transparent;
}

.spark {
  color: #6c5ce7;
  font-size: var(--text-body);
  line-height: var(--lh-body);
}

.tip p {
  font-size: var(--text-small);
  line-height: 21px;
  color: var(--color-text-2);
}

/* 餐次 */
.meal {
  padding: var(--sp-4) var(--sp-4) var(--sp-2);
}

.meal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: var(--sp-2);
}

.meal-name {
  font-size: var(--text-body);
  font-weight: 700;
}

.meal-kcal {
  font-size: var(--text-small);
  color: var(--color-text);
  font-weight: 600;
}

.flame {
  margin-right: 4px;
}

.item {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-2) 0;
}

.thumb {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: var(--r-md);
  background: var(--color-surface-2);
  color: var(--color-text-2);
  font-size: var(--text-small);
  flex: 0 0 auto;
}

.item-body {
  flex: 1 1 auto;
  min-width: 0;
}

.item-name {
  font-size: var(--text-body);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-meta {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.item-kcal {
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


</style>
