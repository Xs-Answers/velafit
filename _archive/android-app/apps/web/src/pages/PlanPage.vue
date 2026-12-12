<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { api, type Plan } from '../api/client.ts';
import { activityApi } from '../api/activity.ts';

const router = useRouter();
const plan = ref<Plan | null>(null);
const split = ref<'ppl3' | 'ppl5' | 'custom'>('ppl3');
const generating = ref(false);

const splitLabel = computed(() => ({ ppl3: '三分化 · 推 / 拉 / 腿', ppl5: '五分化 · 胸背腿肩臂', custom: '自由分化' }[split.value]));

async function load() {
  const p = await api.getPlan();
  plan.value = p.plan;
  const trains = p.plan?.days.filter((d) => d.kind === 'train').length ?? 0;
  if (trains === 5) split.value = 'ppl5';
  else if (trains === 3) split.value = 'ppl3';
  else if (trains > 0) split.value = 'custom';
}

onMounted(load);

/** 一键按分化模式生成（3 → 推拉腿，5 → 五分） */
async function generate() {
  generating.value = true;
  const days = split.value === 'ppl5' ? 5 : 3;
  await api.generatePlan({ daysPerWeek: days, level: 'intermediate', goal: 'lose' });
  await load();
  generating.value = false;
}

/** 自己排：从空白开始 */
function startBlank() {
  router.push('/plan/edit?mode=blank');
}

/** 用样例计划（agent 之后要生成的那类，先给一份可改的） */
async function startExample() {
  const example = await activityApi.examplePlan();
  sessionStorage.setItem('orea.planDraft', JSON.stringify({ name: example.name, days: example.days }));
  router.push('/plan/edit?mode=example');
}

/** 在当前计划基础上改 */
function editCurrent() {
  if (!plan.value) return startBlank();
  sessionStorage.setItem(
    'orea.planDraft',
    JSON.stringify({
      name: plan.value.name,
      days: plan.value.days.map((d) => ({
        dayIndex: d.dayIndex,
        kind: d.kind,
        title: d.title,
        focus: d.focus,
        exercises: d.exercises.map((x) => ({ exerciseId: x.exerciseId, name: x.name, sets: x.sets, reps: x.reps, restSec: x.restSec }))
      }))
    })
  );
  router.push('/plan/edit?mode=current');
}
</script>

<template>
  <div class="page">
    <TopBar title="训练计划" :subtitle="plan ? plan.name : '还没有计划'" back>
      <template #right>
        <button class="btn btn--soft btn--sm" type="button" @click="router.push('/library')">动作库</button>
      </template>
    </TopBar>

    <section class="card">
      <div class="label">当前计划</div>
      <p v-if="!plan" class="caption">还没有计划，下面选一个分化模式，或者自己排。</p>
      <div v-else class="week">
        <div v-for="day in plan.days" :key="day.dayIndex" class="day" :class="{ 'day--rest': day.kind === 'rest' }">
          <span class="caption">{{ ['一', '二', '三', '四', '五', '六', '日'][day.dayIndex - 1] }}</span>
          <span class="d-name">{{ day.kind === 'rest' ? '休息' : day.title.split('（')[0] }}</span>
          <span class="caption">{{ day.kind === 'train' ? `${day.exercises.length}项` : '—' }}</span>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="label">分化模式</div>
      <div class="chips">
        <button class="chip" :class="{ 'chip--on': split === 'ppl3' }" type="button" @click="split = 'ppl3'">三分化</button>
        <button class="chip" :class="{ 'chip--on': split === 'ppl5' }" type="button" @click="split = 'ppl5'">五分化</button>
        <button class="chip" :class="{ 'chip--on': split === 'custom' }" type="button" @click="split = 'custom'">自由分化</button>
      </div>
      <p class="caption">{{ splitLabel }}</p>
      <button v-if="split !== 'custom'" class="btn btn--block" type="button" :disabled="generating" @click="generate">
        {{ generating ? '生成中…' : '按这个分化一键生成' }}
      </button>
    </section>

    <section class="card">
      <div class="label">两种排法</div>

      <button class="pick" type="button" @click="startBlank">
        <span class="pick-icon" style="background: #e8f2fe; color: #2f80ed">✍️</span>
        <span class="pick-body">
          <span class="pick-title">自己添加</span>
          <span class="pick-sub">从动作库里挑动作，自己排 7 天</span>
        </span>
        <span class="chev">›</span>
      </button>

      <button class="pick" type="button" @click="startExample">
        <span class="pick-icon" style="background: #efecfe; color: #6c5ce7">🤖</span>
        <span class="pick-body">
          <span class="pick-title">用样例计划（Agent 示例）</span>
          <span class="pick-sub">三分化推拉腿样例，进来就能改</span>
        </span>
        <span class="chev">›</span>
      </button>

      <button v-if="plan" class="pick" type="button" @click="editCurrent">
        <span class="pick-icon" style="background: #fdf1dc; color: #b26b12">✏️</span>
        <span class="pick-body">
          <span class="pick-title">在当前计划上改</span>
          <span class="pick-sub">改了保存就会替换当前计划</span>
        </span>
        <span class="chev">›</span>
      </button>

      <p class="caption note">Agent 自动生成还没有接，先放一份样例；等接了之后这里会换成「让 Agent 生成」。</p>
    </section>
  </div>
</template>

<style scoped>
.label {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  margin-bottom: var(--sp-2);
}

.week {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
}

.day {
  display: grid;
  gap: 2px;
  justify-items: center;
  padding: var(--sp-2) 2px;
  min-height: 76px;
  border: 1px solid var(--color-line);
  border-radius: var(--r-sm);
  text-align: center;
}

.day--rest {
  opacity: 0.6;
  background: var(--color-surface-2);
}

.d-name {
  font-size: var(--text-caption);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.chips {
  display: flex;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
}

.pick {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  width: 100%;
  min-height: 64px;
  padding: var(--sp-2) 0;
  border: 0;
  border-top: 1px solid var(--color-line);
  background: none;
  text-align: left;
}

.pick-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  font-size: 18px;
  flex: 0 0 auto;
}

.pick-body {
  flex: 1 1 auto;
  display: grid;
  gap: 2px;
  min-width: 0;
}

.pick-title {
  font-size: var(--text-body);
  font-weight: 600;
}

.pick-sub {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.chev {
  color: var(--color-text-3);
}

.note {
  margin-top: var(--sp-2);
}
</style>
