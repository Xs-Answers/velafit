<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import EmptyState from '../components/EmptyState.vue';
import { api, type RangeStats } from '../api/client.ts';
import { useAppStore } from '../stores/app.ts';

const store = useAppStore();
const router = useRouter();
const stats = ref<RangeStats | null>(null);
const loading = ref(false);
const metric = ref<'kcal' | 'protein_g' | 'fat_g' | 'carb_g' | 'fiber_g' | 'sugar_g' | 'sodium_mg'>('kcal');

const metrics = [
  { key: 'kcal', label: '热量', unit: 'kcal', color: 'var(--color-energy)' },
  { key: 'carb_g', label: '碳水', unit: 'g', color: 'var(--color-carb)' },
  { key: 'fat_g', label: '脂肪', unit: 'g', color: 'var(--color-fat)' },
  { key: 'protein_g', label: '蛋白质', unit: 'g', color: 'var(--color-protein)' },
  { key: 'fiber_g', label: '纤维', unit: 'g', color: 'var(--color-sleep)' },
  { key: 'sugar_g', label: '糖', unit: 'g', color: 'var(--color-warn)' },
  { key: 'sodium_mg', label: '盐/钠', unit: 'mg', color: 'var(--color-steps)' }
] as const;

const active = computed(() => metrics.find((m) => m.key === metric.value)!);

const maxValue = computed(() => {
  if (!stats.value) return 1;
  const values = stats.value.series.map((d) => Number((d as any)[metric.value] ?? 0));
  return Math.max(1, ...values);
});

const bars = computed(() =>
  (stats.value?.series ?? []).map((d) => {
    const value = Number((d as any)[metric.value] ?? 0);
    return {
      date: d.date,
      label: ['一', '二', '三', '四', '五', '六', '日'][(new Date(`${d.date}T00:00:00`).getDay() + 6) % 7],
      value,
      height: Math.max(2, Math.round((value / maxValue.value) * 100)),
      has: d.entries > 0
    };
  })
);

const avgValue = computed(() => Number(stats.value?.averages[metric.value] ?? 0));
const goalValue = computed(() => {
  if (!stats.value) return 0;
  const g = stats.value.goals;
  if (metric.value === 'kcal') return g.kcal;
  if (metric.value === 'protein_g') return g.protein_g;
  if (metric.value === 'fat_g') return g.fat_g;
  if (metric.value === 'carb_g') return g.carb_g;
  return 0;
});

async function load(anchor?: string) {
  loading.value = true;
  try {
    stats.value = await api.rangeStats(anchor ? { anchor } : {});
  } finally {
    loading.value = false;
  }
}

function shiftWeek(delta: number) {
  if (!stats.value) return;
  const d = new Date(`${stats.value.from}T00:00:00`);
  d.setDate(d.getDate() + delta * 7);
  const pad = (n: number) => String(n).padStart(2, '0');
  load(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
}

onMounted(() => load());
</script>

<template>
  <div class="page">
    <TopBar title="统计" :subtitle="stats?.label ?? '本周'">
      <template #right>
        <button class="btn btn--soft btn--sm" type="button" @click="router.push('/report')">周报</button>
      </template>
    </TopBar>

    <div v-if="!stats" class="card"><EmptyState title="加载中" subtitle="正在读取本周记录" /></div>

    <template v-else>
      <section class="card">
        <div class="row row--between">
          <button class="nav" type="button" aria-label="上一周" @click="shiftWeek(-1)">‹</button>
          <div class="period">
            <strong>第 {{ stats.week.isoWeek }} 周</strong>
            <span class="caption">有记录 {{ stats.averages.basisDays }} 天 · 日均按有记录天数计算</span>
            <span v-if="goalValue > 0" class="caption goal-text">目标 {{ Math.round(goalValue) }} kcal</span>
          </div>
          <button class="nav" type="button" aria-label="下一周" @click="shiftWeek(1)">›</button>
        </div>

        <div class="chart">
          <div class="bars">
            <div v-if="goalValue > 0" class="goal" :style="{ bottom: `${Math.min(94, (goalValue / maxValue) * 100)}%` }" />
            <div v-for="bar in bars" :key="bar.date" class="barwrap">
              <span class="bar-value num">{{ bar.has ? Math.round(bar.value) : '' }}</span>
              <div class="bar-track">
                <div class="bar" :style="{ height: `${bar.has ? bar.height : 0}%`, background: active.color }" />
              </div>
              <span class="bar-label caption">{{ bar.label }}</span>
            </div>
          </div>

        </div>

        <div class="metrics">
          <button
            v-for="m in metrics"
            :key="m.key"
            class="chip"
            :class="{ 'chip--on': metric === m.key }"
            type="button"
            @click="metric = m.key"
          >
            {{ m.label }}
          </button>
        </div>
      </section>

      <section class="card grid">
        <div>
          <div class="caption">日均{{ active.label }}</div>
          <div class="big num">{{ Math.round(avgValue) }}<span class="caption"> {{ active.unit }}</span></div>
        </div>
        <div>
          <div class="caption">本周合计</div>
          <div class="big num">{{ Math.round(Number((stats.totals as any)[metric] ?? 0)) }}<span class="caption"> {{ active.unit }}</span></div>
        </div>
        <div>
          <div class="caption">最接近目标的一天</div>
          <div class="big num">{{ stats.best ? Math.round(stats.best.kcal) : '—' }}<span class="caption"> kcal</span></div>
          <div class="caption">{{ stats.best?.date ?? '—' }}</div>
        </div>
        <div>
          <div class="caption">本周训练</div>
          <div class="big num">{{ stats.workout.thisWeek }}<span class="caption"> 次</span></div>
        </div>
      </section>

      <section class="card">
        <h2 class="card-title">营养素摄入（日均）</h2>
        <div class="macro-list">
          <div class="macro-item">
            <span class="caption">碳水</span>
            <b class="num">{{ Math.round(stats.averages.carb_g ?? 0) }} g</b>
          </div>
          <div class="macro-item">
            <span class="caption">脂肪</span>
            <b class="num">{{ Math.round(stats.averages.fat_g ?? 0) }} g</b>
          </div>
          <div class="macro-item">
            <span class="caption">蛋白质</span>
            <b class="num">{{ Math.round(stats.averages.protein_g ?? 0) }} g</b>
          </div>
          <div class="macro-item">
            <span class="caption">纤维</span>
            <b class="num">{{ Math.round(stats.averages.fiber_g ?? 0) }} g</b>
          </div>
          <div class="macro-item">
            <span class="caption">糖</span>
            <b class="num">{{ Math.round(stats.averages.sugar_g ?? 0) }} g</b>
          </div>
          <div class="macro-item">
            <span class="caption">钠</span>
            <b class="num">{{ Math.round(stats.averages.sodium_mg ?? 0) }} mg</b>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.nav {
  width: 44px;
  height: 44px;
  min-width: 44px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--color-surface-2);
  color: var(--color-text-2);
  font-size: var(--text-h2);
}

.period {
  display: grid;
  justify-items: center;
  gap: 2px;
  text-align: center;
}

.goal-text {
  color: var(--color-text-3);
}

.chart {
  position: relative;
  margin: var(--sp-4) 0 var(--sp-2);
}

.bars {
  position: relative;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: var(--sp-2);
  align-items: end;
  height: 168px;
}

.goal {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 1px dashed var(--color-line-strong);
  pointer-events: none;
}

.barwrap {
  display: grid;
  grid-template-rows: 16px 1fr 16px;
  justify-items: center;
  gap: 2px;
  height: 100%;
}

.bar-value {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.bar-track {
  display: flex;
  align-items: flex-end;
  width: 100%;
  height: 100%;
  border-radius: var(--r-sm);
  background: var(--color-surface-2);
}

.bar {
  width: 100%;
  border-radius: var(--r-sm);
  transition: height var(--dur-base) var(--ease-out);
}

.bar-label {
  color: var(--color-text-2);
}



.metrics {
  display: flex;
  gap: var(--sp-2);
  overflow-x: auto;
  padding-top: var(--sp-2);
}

.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--sp-4);
}

.big {
  font-size: var(--text-h1);
  line-height: var(--lh-h1);
  font-weight: 700;
}

.macro-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--sp-3);
  margin-top: var(--sp-3);
}

.macro-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-sm);
  background: var(--color-surface-2);
}
</style>
