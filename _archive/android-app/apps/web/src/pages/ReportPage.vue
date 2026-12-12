<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import TopBar from '../components/TopBar.vue';
import EmptyState from '../components/EmptyState.vue';
import { api, type Report } from '../api/client.ts';

const report = ref<Report | null>(null);
const weeks = ref<Array<{ weekStart: string; weekEnd: string; label: string }>>([]);
const current = ref('');
const loading = ref(false);

const title = computed(() => {
  if (!report.value) return 'AI 周报';
  const s = report.value.week_start;
  const e = report.value.week_end;
  return `${s.slice(5).replace('-', '/')} – ${e.slice(5).replace('-', '/')}`;
});

async function load(weekStart?: string) {
  loading.value = true;
  try {
    const target = weekStart ?? (await api.listReports()).currentWeek;
    const r = await api.getReport(target);
    report.value = r;
    const list = await api.listReports();
    weeks.value = list.weeks;
    current.value = r.week_start;
  } finally {
    loading.value = false;
  }
}

onMounted(() => load());

async function copyShare() {
  if (!report.value) return;
  const text = `${report.value.headline}\n\n${report.value.body}\n\n建议：${report.value.tip}\n—— Orea 周报（${report.value.week_start}）`;
  try {
    await navigator.clipboard.writeText(text);
    alert('周报已复制，可以直接分享');
  } catch {
    alert('复制失败，可以手动选中文本');
  }
}
</script>

<template>
  <div class="page">
    <TopBar title="周报" :subtitle="title" back action="分享" @action="copyShare" />

    <div class="weeks">
      <button
        v-for="w in weeks"
        :key="w.weekStart"
        class="chip"
        :class="{ 'chip--on': w.weekStart === current }"
        type="button"
        @click="load(w.weekStart)"
      >
        {{ w.label }}
      </button>
    </div>

    <div v-if="!report" class="card">
      <EmptyState title="加载中" subtitle="正在读取这一周的记录" />
    </div>

    <template v-else>
      <section v-if="report.status === 'ready'" class="card">
        <div class="row row--between">
          <span class="chip chip--accent">已生成</span>
          <span class="caption">记录 {{ report.days_logged }} 天 · {{ report.foods_logged }} 个食物</span>
        </div>
        <h2 class="headline">{{ report.headline }}</h2>
        <p class="body">{{ report.body }}</p>
        <div class="tip">
          <span class="caption">下一周的建议</span>
          <p>{{ report.tip }}</p>
        </div>
      </section>

      <section v-else class="card">
        <span class="chip chip--warn">还不够生成周报</span>
        <h2 class="headline">{{ report.headline }}</h2>
        <p class="body">{{ report.body }}</p>
        <div class="progress">
          <div class="progress-row">
            <span class="caption">已记录天数</span>
            <b class="num">{{ report.days_logged }} / 4</b>
          </div>
          <div class="progress-row">
            <span class="caption">已记录食物</span>
            <b class="num">{{ report.foods_logged }} / 10</b>
          </div>
        </div>
        <p class="caption">{{ report.rule.progress.daysNeed > 0 ? `还需补记 ${report.rule.progress.daysNeed} 天` : `还需记录 ${report.rule.progress.foodsNeed} 个食物` }}</p>
      </section>

      <section class="card">
        <h3 class="card-title">生成规则</h3>
        <p class="caption">{{ report.rule.threshold }}。周报用的是规则生成，不是 LLM 自由发挥：每条结论都能追到本周的数字。</p>
      </section>
    </template>

    <p class="caption foot" v-if="loading">刷新中…</p>
  </div>
</template>

<style scoped>
.weeks {
  display: flex;
  gap: var(--sp-2);
  overflow-x: auto;
  padding-bottom: var(--sp-2);
  margin-bottom: var(--sp-3);
}

.headline {
  font-family: var(--font-display);
  font-size: var(--text-h2);
  line-height: var(--lh-h2);
  font-weight: 700;
  letter-spacing: -0.01em;
  margin: var(--sp-3) 0 var(--sp-2);
}

.body {
  font-size: var(--text-body);
  line-height: var(--lh-body);
  color: var(--color-text);
}

.tip {
  margin-top: var(--sp-4);
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--color-accent-weak);
}

.tip p {
  margin-top: 2px;
  color: var(--color-accent);
  font-size: var(--text-body);
}

.progress {
  display: grid;
  gap: var(--sp-2);
  margin: var(--sp-3) 0;
}

.progress-row {
  display: flex;
  justify-content: space-between;
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-sm);
  background: var(--color-surface-2);
}

.foot {
  text-align: center;
  margin-top: var(--sp-3);
}
</style>
