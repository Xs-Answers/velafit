<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import FoodRow from '../components/FoodRow.vue';
import Donut from '../components/Donut.vue';
import MiniRing from '../components/MiniRing.vue';
import EmptyState from '../components/EmptyState.vue';
import { api, type DayTotals, type Entry } from '../api/client.ts';
import { useAppStore } from '../stores/app.ts';

const store = useAppStore();
const router = useRouter();
const week = ref<DayTotals[]>([]);
const entries = ref<Entry[]>([]);
const loading = ref(false);

const mealOrder = ['breakfast', 'lunch', 'dinner', 'snack', 'supper'];
const mealLabels: Record<string, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
  supper: '夜宵'
};

const weekStart = computed(() => {
  const d = new Date(`${store.date}T00:00:00`);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
});

const grouped = computed(() =>
  mealOrder
    .map((meal) => ({
      meal,
      label: mealLabels[meal] ?? meal,
      items: entries.value.filter((e) => e.meal === meal),
      kcal: entries.value.filter((e) => e.meal === meal).reduce((s, e) => s + e.kcal, 0)
    }))
    .filter((g) => g.items.length > 0)
);

const dayLabel = computed(() => {
  const d = new Date(`${store.date}T00:00:00`);
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
  return `${d.getMonth() + 1}月${d.getDate()}日 · ${wd}`;
});

async function loadWeek() {
  try {
    const r = await api.rangeStats({ from: weekStart.value });
    week.value = r.series;
  } catch {
    week.value = [];
  }
}

async function loadDay() {
  loading.value = true;
  try {
    const r = await api.getEntries(store.date);
    entries.value = r.entries;
    store.day = r;
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  await Promise.all([loadWeek(), loadDay()]);
});

watch(
  () => store.date,
  async () => {
    await Promise.all([loadWeek(), loadDay()]);
  }
);

function pickDay(date: string) {
  store.date = date;
}

function shiftWeek(delta: number) {
  const d = new Date(`${store.date}T00:00:00`);
  d.setDate(d.getDate() + delta * 7);
  const pad = (n: number) => String(n).padStart(2, '0');
  store.date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function remove(id: number) {
  await api.deleteEntry(id);
  await Promise.all([loadDay(), loadWeek()]);
}
</script>

<template>
  <div class="page">
    <TopBar title="饮食" :subtitle="dayLabel">
      <template #right>
        <button class="btn btn--soft btn--sm" type="button" @click="router.push('/meals-calendar')">日历</button>
        <button class="btn btn--soft btn--sm" type="button" @click="router.push('/capture')">记一餐</button>
      </template>
    </TopBar>

    <section class="week">
      <button class="nav" type="button" aria-label="上一周" @click="shiftWeek(-1)">‹</button>
      <div class="days">
        <button
          v-for="(d, i) in week"
          :key="d.date"
          class="day"
          :class="{ 'day--on': d.date === store.date }"
          type="button"
          @click="pickDay(d.date)"
        >
          <span class="dow caption">{{ ['一', '二', '三', '四', '五', '六', '日'][i] }}</span>
          <span class="dom num">{{ Number(d.date.slice(8)) }}</span>
          <span class="dot" :class="{ 'dot--has': d.entries > 0 }" />
          <span class="kcal num">{{ d.entries > 0 ? Math.round(d.kcal) : '' }}</span>
        </button>
      </div>
      <button class="nav" type="button" aria-label="下一周" @click="shiftWeek(1)">›</button>
    </section>

    <section class="card summary">
      <div class="sum-top">
        <div>
          <div class="sum-value">
            <span class="bignum">{{ Math.round(store.day?.totals.kcal ?? 0) }}</span>
            <span class="unit">kcal</span>
          </div>
          <div class="sum-label">热量摄入（上限 {{ store.day?.goals.kcal }} kcal）</div>
        </div>
        <Donut
          :segments="[
            { value: store.day?.totals.carb_g ?? 0, color: 'var(--color-carb)' },
            { value: store.day?.totals.protein_g ?? 0, color: 'var(--color-protein)' },
            { value: store.day?.totals.fat_g ?? 0, color: 'var(--color-fat)' }
          ]"
          :size="58"
          :thickness="8"
        />
      </div>
      <div class="sum-macros">
        <div class="sm">
          <MiniRing :percent="100 - (store.day?.totals.carb_g ?? 0) / (store.day?.goals.carb_g || 1) * 100" color="var(--color-carb)" :size="22" :thickness="2.5" />
          <div>
            <div class="sm-val num">{{ Math.max(0, Math.round((store.day?.goals.carb_g ?? 0) - (store.day?.totals.carb_g ?? 0))) }}<i>g</i></div>
            <div class="sm-label">剩余碳水</div>
          </div>
        </div>
        <div class="sm">
          <MiniRing :percent="100 - (store.day?.totals.fat_g ?? 0) / (store.day?.goals.fat_g || 1) * 100" color="var(--color-fat)" :size="22" :thickness="2.5" />
          <div>
            <div class="sm-val num">{{ Math.max(0, Math.round((store.day?.goals.fat_g ?? 0) - (store.day?.totals.fat_g ?? 0))) }}<i>g</i></div>
            <div class="sm-label">剩余脂肪</div>
          </div>
        </div>
        <div class="sm">
          <MiniRing :percent="100 - (store.day?.totals.protein_g ?? 0) / (store.day?.goals.protein_g || 1) * 100" color="var(--color-protein)" :size="22" :thickness="2.5" />
          <div>
            <div class="sm-val num">{{ Math.max(0, Math.round((store.day?.goals.protein_g ?? 0) - (store.day?.totals.protein_g ?? 0))) }}<i>g</i></div>
            <div class="sm-label">剩余蛋白质</div>
          </div>
        </div>
      </div>
    </section>

    <div v-if="grouped.length === 0" class="card">
      <EmptyState title="这一天还没有记录" subtitle="扫码、营养表、搜索或说一句话都能记">
        <button class="btn btn--sm" type="button" @click="router.push('/capture')">去记录</button>
      </EmptyState>
    </div>

    <section v-for="group in grouped" :key="group.meal" class="card">
      <div class="row row--between">
        <h2 class="card-title">{{ group.label }}</h2>
        <span class="caption num">{{ Math.round(group.kcal) }} kcal</span>
      </div>
      <FoodRow v-for="entry in group.items" :key="entry.id" :entry="entry" deletable @delete="remove" />
    </section>

    <p class="caption loading" v-if="loading">加载中…</p>
  </div>
</template>

<style scoped>
.week {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  margin-bottom: var(--sp-3);
}

.days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 3px;
  flex: 1 1 auto;
  min-width: 0;
}

.nav {
  width: 28px;
  height: 48px;
  min-width: 28px;
  border: 0;
  background: none;
  color: var(--color-text-2);
  font-size: var(--text-h2);
}

.day {
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: var(--sp-2) 1px;
  min-height: 74px;
  border: 1px solid transparent;
  border-radius: var(--r-md);
  background: var(--color-surface);
  box-shadow: var(--shadow-1);
}

.day--on {
  border-color: var(--color-primary);
  background: var(--color-primary-weak);
}

.dom {
  font-size: var(--text-body);
  font-weight: 600;
}

.dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--color-line);
}

.dot--has {
  background: var(--color-accent);
}

.kcal {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  min-height: 16px;
}

.summary {
  margin-bottom: var(--gap-card);
}

.sum-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-3);
}

.sum-value {
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.sum-value .bignum {
  font-size: var(--text-display);
}

.sum-value .unit {
  font-size: var(--text-small);
  font-weight: 600;
}

.sum-label {
  margin-top: 2px;
  font-size: var(--text-small);
  color: var(--color-text-2);
}

.sum-macros {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--sp-2);
  margin-top: var(--sp-4);
  padding-top: var(--sp-3);
  border-top: 1px solid var(--color-line);
}

.sm {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sm-val {
  font-size: var(--text-body);
  font-weight: 700;
}

.sm-val i {
  font-style: normal;
  font-size: var(--text-caption);
  font-weight: 400;
  color: var(--color-text-2);
  margin-left: 1px;
}

.sm-label {
  font-size: 11px;
  color: var(--color-text-2);
}

.loading {
  text-align: center;
  margin-top: var(--sp-3);
}
</style>
