<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { api, type Report } from '../api/client.ts';

const router = useRouter();
const months = ref<Array<{ key: string; label: string; days: Array<{ date: string; dom: number; kcal: number; count: number; meals: Record<string, number>; inMonth: boolean; isToday: boolean }> }>>([]);
const summary = ref<{ avg: number; best: { date: string; kcal: number } | null; days: number; total: number }>({ avg: 0, best: null, days: 0, total: 0 });
const selected = ref<string>('');
const dayDetail = ref<{ date: string; kcal: number; items: Array<{ id: number; name: string; meal: string; kcal: number }> } | null>(null);
const report = ref<Report | null>(null);

const MEAL: Record<string, string> = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '加餐', supper: '夜宵' };
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

const todayIso = new Date().toISOString().slice(0, 10);
const monthLabel = computed(() => {
  const [y, m] = selected.value.split('-');
  return `${y} 年 ${Number(m)} 月`;
});

function buildMonth(year: number, month: number, days: Array<{ date: string; kcal: number; entries: number }>) {
  const first = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cells: Array<{ date: string; dom: number; kcal: number; count: number; meals: Record<string, number>; inMonth: boolean; isToday: boolean }> = [];
  for (let i = 0; i < lead; i += 1) {
    const d = new Date(year, month - 1, -lead + i + 1);
    cells.push({ date: d.toISOString().slice(0, 10), dom: d.getDate(), kcal: 0, count: 0, meals: {}, inMonth: false, isToday: false });
  }
  for (let d = 1; d <= lastDay; d += 1) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const hit = byDate.get(iso);
    cells.push({ date: iso, dom: d, kcal: Math.round(hit?.kcal ?? 0), count: hit?.entries ?? 0, meals: {}, inMonth: true, isToday: iso === todayIso });
  }
  return cells;
}

async function loadDay(date: string) {
  const r = await api.getEntries(date);
  dayDetail.value = {
    date,
    kcal: Math.round(r.totals.kcal),
    items: r.entries.map((e) => ({ id: e.id, name: e.name, meal: e.meal, kcal: e.kcal }))
  };
}

onMounted(async () => {
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  selected.value = month;
  const from = `${month}-01`;
  const to = `${month}-${String(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;
  const r = await api.rangeStats({ from, to });
  months.value = [
    {
      key: month,
      label: `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`,
      days: buildMonth(now.getFullYear(), now.getMonth() + 1, r.series.map((s) => ({ date: s.date, kcal: s.kcal, entries: s.entries })))
    }
  ];
  const filled = r.series.filter((s) => s.entries > 0);
  summary.value = {
    avg: Math.round(r.averages.kcal ?? 0),
    best: r.best,
    days: filled.length,
    total: Math.round(r.totals.kcal ?? 0)
  };
  report.value = await api.getReport(r.week.index[0]!.date).catch(() => null);
  await loadDay(todayIso);
});

function pick(cell: { date: string; inMonth: boolean }) {
  if (!cell.inMonth) return;
  void loadDay(cell.date);
}
</script>

<template>
  <div class="page">
    <TopBar title="饮食日历" :subtitle="monthLabel" back />

    <section class="card cal">
      <div class="cal-head">
        <span v-for="w in ['一', '二', '三', '四', '五', '六', '日']" :key="w">{{ w }}</span>
      </div>
      <div class="cal-grid" v-for="m in months" :key="m.key">
        <button
          v-for="c in m.days"
          :key="c.date"
          class="cell"
          :class="{ 'cell--out': !c.inMonth, 'cell--today': c.isToday, 'cell--on': c.date === selected && c.count > 0, 'cell--has': c.count > 0 }"
          type="button"
          @click="pick(c)"
        >
          <span class="dom">{{ c.dom }}</span>
          <span v-if="c.count" class="dots">
            <i v-for="n in Math.min(4, c.count)" :key="n" />
          </span>
        </button>
      </div>
      <p class="cap">有记录的日子会有小点，点开看当天吃了什么</p>
    </section>

    <section class="card sum">
      <div class="sum-head">
        <strong>{{ dayDetail?.date === todayIso ? '今天' : dayDetail?.date ?? '' }}</strong>
        <span class="cap">已记录 {{ dayDetail?.items.length ?? 0 }} 条</span>
      </div>
      <div class="sum-val">
        <span class="num bignum">{{ dayDetail?.kcal ?? 0 }}</span>
        <span class="unit">kcal</span>
      </div>
      <div class="sum-list">
        <div v-for="it in dayDetail?.items ?? []" :key="it.id" class="sum-row">
          <span class="meal">{{ MEAL[it.meal] ?? it.meal }}</span>
          <span class="nm">{{ it.name }}</span>
          <span class="kc num">{{ Math.round(it.kcal) }}</span>
        </div>
        <p v-if="!dayDetail?.items.length" class="cap">这天还没有记录</p>
      </div>
    </section>

    <section class="card stats">
      <div>
        <span class="cap">日均摄入</span>
        <div class="st num">{{ summary.avg }}<i>kcal</i></div>
      </div>
      <div>
        <span class="cap">最高一天</span>
        <div class="st num">{{ Math.round(summary.best?.kcal ?? 0) }}<i>kcal</i></div>
      </div>
      <div>
        <span class="cap">已记录</span>
        <div class="st num">{{ summary.days }}<i>天</i></div>
      </div>
    </section>

    <section v-if="report?.tip" class="ai">
      <span class="ai-ic">✦</span>
      <div>
        <h4>这周的建议</h4>
        <p>{{ report.tip }}</p>
      </div>
    </section>

    <div class="foot">
      <button class="btn btn--ghost" type="button" @click="router.push('/log')">返回饮食</button>
      <button class="btn btn--accent" type="button" @click="router.push('/plan/edit')">创建训练计划</button>
    </div>
  </div>
</template>

<style scoped>
.cal {
  padding: var(--sp-3) var(--sp-2) var(--sp-4);
}

.cal-head,
.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}

.cal-head span {
  text-align: center;
  font-size: 11px;
  color: var(--color-text-3);
  padding-bottom: 6px;
}

.cell {
  display: grid;
  justify-items: center;
  gap: 3px;
  min-height: 46px;
  padding: 5px 0;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--color-text);
  font-size: var(--text-caption);
}

.cell--out {
  color: var(--color-text-3);
  opacity: 0.5;
}

.cell--has {
  background: var(--color-surface-3);
}

.cell--today {
  box-shadow: inset 0 0 0 1.5px var(--color-text);
}

.cell--on {
  background: var(--color-primary-weak);
}

.dots {
  display: flex;
  gap: 2px;
}

.dots i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--color-primary);
}

.cap {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.cal .cap {
  margin: var(--sp-2) var(--sp-2) 0;
}

.sum-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.sum-head strong {
  font-size: var(--text-body);
  font-weight: 700;
}

.sum-val {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin: 6px 0 var(--sp-2);
}

.sum-val .bignum {
  font-size: var(--text-h1);
}

.unit {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.sum-list {
  display: grid;
  gap: 2px;
}

.sum-row {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-height: 32px;
  font-size: var(--text-small);
  border-top: 1px solid var(--color-line);
}

.sum-row:first-child {
  border-top: 0;
}

.meal {
  width: 36px;
  color: var(--color-text-3);
  font-size: var(--text-caption);
  flex: 0 0 36px;
}

.nm {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kc {
  color: var(--color-text-2);
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--sp-2);
}

.st {
  font-size: var(--text-h2);
  font-weight: 700;
  margin-top: 2px;
}

.st i {
  font-style: normal;
  font-size: var(--text-caption);
  color: var(--color-text-3);
  margin-left: 2px;
  font-weight: 500;
}

.ai {
  display: flex;
  gap: var(--sp-3);
  padding: var(--sp-4);
  border-radius: var(--r-lg);
  background: linear-gradient(135deg, #f3f5ff, #fbf7ff 70%, #f7f9ff);
  box-shadow: inset 0 0 0 1px rgba(107, 133, 248, 0.14);
}

.ai-ic {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: #fff;
  display: grid;
  place-items: center;
  color: var(--color-primary-deep);
  flex: 0 0 30px;
  box-shadow: 0 2px 6px rgba(74, 99, 216, 0.14);
}

.ai h4 {
  font-size: var(--text-body);
  font-weight: 700;
  margin-bottom: 4px;
}

.ai p {
  font-size: var(--text-caption);
  line-height: 1.65;
  color: var(--color-ink-soft);
}

.foot {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--sp-2);
  margin-top: var(--sp-2);
}
</style>
