<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { activityApi, type PlanDayInput } from '../api/activity.ts';
import { api, type Exercise } from '../api/client.ts';

const route = useRoute();
const router = useRouter();

const WEEKDAY = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

const name = ref('我的训练计划');
const days = ref<PlanDayInput[]>([]);
const saving = ref(false);
const activeDay = ref<number | null>(null);
const pickerOpen = ref(false);
const pickerQuery = ref('');
const pickerItems = ref<Exercise[]>([]);
const pickerLoading = ref(false);

const totalExercises = computed(() => days.value.reduce((s, d) => s + d.exercises.length, 0));
const trainDays = computed(() => days.value.filter((d) => d.kind === 'train').length);

function blankDays(): PlanDayInput[] {
  return Array.from({ length: 7 }, (_, i) => ({
    dayIndex: i + 1,
    kind: i < 3 ? 'train' : 'rest',
    title: i < 3 ? ['推（胸肩三头）', '拉（背二头）', '腿 + 臀'][i]! : '休息日',
    focus: [],
    exercises: []
  }));
}

onMounted(() => {
  const draft = sessionStorage.getItem('orea.planDraft');
  const mode = String(route.query.mode ?? 'blank');
  if (draft && mode !== 'blank') {
    const parsed = JSON.parse(draft) as { name: string; days: PlanDayInput[] };
    name.value = parsed.name ?? name.value;
    days.value = parsed.days;
  } else {
    days.value = blankDays();
  }
});

function toggleKind(day: PlanDayInput) {
  day.kind = day.kind === 'train' ? 'rest' : 'train';
  if (day.kind === 'rest') day.exercises = [];
  else if (!day.title || day.title === '休息日') day.title = '训练日';
}

function openPicker(dayIndex: number) {
  activeDay.value = dayIndex;
  pickerOpen.value = true;
  pickerQuery.value = '';
  void searchPicker();
}

async function searchPicker() {
  pickerLoading.value = true;
  const r = await api.getExercises({
    q: pickerQuery.value || undefined,
    source: 'orea',
    limit: 40,
    gender: 'other'
  });
  pickerItems.value = r.items;
  pickerLoading.value = false;
}

function addExercise(ex: Exercise) {
  const day = days.value.find((d) => d.dayIndex === activeDay.value);
  if (!day) return;
  day.exercises.push({ exerciseId: ex.id, name: ex.name, sets: 4, reps: '8-12', restSec: 90 });
  pickerOpen.value = false;
}

function removeExercise(dayIndex: number, idx: number) {
  days.value.find((d) => d.dayIndex === dayIndex)?.exercises.splice(idx, 1);
}

async function save() {
  saving.value = true;
  await activityApi.saveCustomPlan({
    name: name.value.trim() || '我的训练计划',
    goal: 'lose',
    days: days.value
  });
  saving.value = false;
  sessionStorage.removeItem('orea.planDraft');
  router.push('/plan');
}
</script>

<template>
  <div class="page">
    <TopBar title="编辑计划" :subtitle="`${trainDays} 个训练日 · ${totalExercises} 个动作`" back />

    <section class="card">
      <div class="field">
        <label>计划名称</label>
        <input v-model="name" class="input" placeholder="我的训练计划" />
      </div>
    </section>

    <section v-for="day in days" :key="day.dayIndex" class="card">
      <div class="row row--between">
        <div class="day-head">
          <span class="dow">{{ WEEKDAY[day.dayIndex - 1] }}</span>
          <input v-model="day.title" class="title-input" :disabled="day.kind === 'rest'" />
        </div>
        <button class="chip" :class="{ 'chip--on': day.kind === 'rest' }" type="button" @click="toggleKind(day)">
          {{ day.kind === 'rest' ? '休息' : '训练' }}
        </button>
      </div>

      <template v-if="day.kind === 'train'">
        <div v-for="(ex, i) in day.exercises" :key="`${ex.exerciseId}-${i}`" class="ex">
          <span class="ex-name">{{ ex.name }}</span>
          <label class="mini"><span class="caption">组</span><input v-model.number="ex.sets" class="mini-input num" type="number" min="1" max="10" /></label>
          <label class="mini"><span class="caption">次</span><input v-model="ex.reps" class="mini-input" /></label>
          <label class="mini"><span class="caption">歇</span><input v-model.number="ex.restSec" class="mini-input num" type="number" min="0" max="300" /></label>
          <button class="del" type="button" @click="removeExercise(day.dayIndex, i)">×</button>
        </div>
        <button class="add-ex" type="button" @click="openPicker(day.dayIndex)">＋ 添加动作</button>
      </template>
      <p v-else class="caption">休息日，不用排动作。</p>
    </section>

    <button class="btn btn--block btn--accent" type="button" :disabled="saving" @click="save">
      {{ saving ? '保存中…' : '保存并设为当前计划' }}
    </button>

    <div v-if="pickerOpen" class="overlay" @click.self="pickerOpen = false">
      <div class="sheet">
        <div class="row row--between">
          <strong>选动作</strong>
          <button class="close" type="button" @click="pickerOpen = false">×</button>
        </div>
        <div class="row">
          <input v-model="pickerQuery" class="input" placeholder="深蹲 / 卧推 / 划船" @keyup.enter="searchPicker" />
          <button class="btn btn--sm" type="button" @click="searchPicker">搜索</button>
        </div>
        <div class="list">
          <button v-for="ex in pickerItems" :key="ex.id" class="row-btn" type="button" @click="addExercise(ex)">
            <span class="name">{{ ex.name }}</span>
            <span class="caption">{{ ex.bodyParts }}</span>
          </button>
          <p v-if="pickerLoading" class="caption">加载中…</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.day-head {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-width: 0;
}

.dow {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  min-width: 32px;
}

.title-input {
  border: 0;
  background: none;
  font-size: var(--text-body);
  font-weight: 700;
  outline: none;
  min-width: 0;
  width: 100%;
}

.ex {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-2) 0;
  border-top: 1px solid var(--color-line);
}

.ex-name {
  flex: 1 1 auto;
  font-size: var(--text-small);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini {
  display: grid;
  gap: 1px;
  justify-items: center;
}

.mini-input {
  width: 46px;
  min-height: 32px;
  padding: 0 var(--sp-1);
  border: 1px solid var(--color-line-strong);
  border-radius: var(--r-sm);
  text-align: center;
  background: none;
}

.del {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--color-surface-2);
  color: var(--color-text-3);
}

.add-ex {
  width: 100%;
  min-height: 44px;
  margin-top: var(--sp-2);
  border: 1px dashed var(--color-line-strong);
  border-radius: var(--r-md);
  background: none;
  color: var(--color-text-2);
  font-size: var(--text-small);
}

.overlay {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(15, 23, 42, 0.4);
  padding: var(--sp-4);
}

.sheet {
  width: 100%;
  max-width: 520px;
  max-height: 80vh;
  display: grid;
  gap: var(--sp-2);
  background: var(--color-surface);
  border-radius: var(--r-lg);
  padding: var(--sp-5);
  margin-bottom: var(--tabbar-total);
}

.close {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--color-surface-2);
  color: var(--color-text-2);
}

.list {
  overflow-y: auto;
  max-height: 52vh;
}

.row-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  width: 100%;
  min-height: 46px;
  padding: var(--sp-1) 0;
  border: 0;
  border-top: 1px solid var(--color-line);
  background: none;
  text-align: left;
}

.name {
  font-size: var(--text-body);
}
</style>
