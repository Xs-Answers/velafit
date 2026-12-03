<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { api, type Plan, type PlanDay } from '../api/client.ts';

const route = useRoute();
const router = useRouter();
const plan = ref<Plan | null>(null);
const day = ref<PlanDay | null>(null);
const weights = ref<Record<number, number>>({});
const reps = ref<Record<number, number>>({});
const done = ref<Record<number, boolean>>({});
const intensity = ref(3);
const saving = ref(false);
const startedAt = new Date().toISOString();
const message = ref('');

const segments = computed(() => day.value?.exercises ?? []);
const totalSets = computed(() => segments.value.reduce((s, e) => s + e.sets, 0));
const doneSets = computed(() => Object.entries(done.value).filter(([, v]) => v).length);

onMounted(async () => {
  const p = await api.getPlan();
  plan.value = p.plan;
  const idx = Number(route.params.dayIndex);
  day.value = p.plan?.days.find((d) => d.dayIndex === idx) ?? null;
  for (const ex of day.value?.exercises ?? []) {
    weights.value[ex.exerciseId] = 10;
    reps.value[ex.exerciseId] = Number(String(ex.reps).replace(/[^\d]/g, '')) || 10;
  }
});

function toggleSet(exerciseId: number, setIndex: number) {
  const key = exerciseId * 100 + setIndex;
  done.value[key] = !done.value[key];
}

function isDone(exerciseId: number, setIndex: number): boolean {
  return !!done.value[exerciseId * 100 + setIndex];
}

async function finish() {
  if (!day.value) return;
  saving.value = true;
  message.value = '';
  try {
    const sets = segments.value.flatMap((ex) =>
      Array.from({ length: ex.sets }, (_, i) => ({
        exerciseId: ex.exerciseId,
        exerciseName: ex.name,
        setIndex: i + 1,
        weightKg: Number(weights.value[ex.exerciseId] ?? 0),
        reps: Number(reps.value[ex.exerciseId] ?? 0),
        done: isDone(ex.exerciseId, i + 1)
      }))
    );
    const payload = sets.filter((s) => s.done);
    if (payload.length === 0) {
      message.value = '先勾选至少一组完成的动作';
      return;
    }
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    await api.addSession({
      date: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`,
      planId: plan.value?.id,
      dayIndex: day.value.dayIndex,
      title: day.value.title,
      intensity: intensity.value,
      startedAt,
      sets: payload
    });
    message.value = '已保存这次训练';
    window.setTimeout(() => router.push('/workout'), 700);
  } catch (err) {
    message.value = err instanceof Error ? err.message : String(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page">
    <TopBar :title="day?.title ?? '训练'" :subtitle="day ? `${day.exercises.length} 个动作 · 约 ${day.estimatedMinutes} 分钟` : ''" back />

    <section class="card progress">
      <div class="caption">已完成 {{ doneSets }} / {{ totalSets }} 组</div>
      <div class="track"><i :style="{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%` }" /></div>
    </section>

    <section v-for="ex in segments" :key="ex.exerciseId" class="card">
      <div class="row row--between">
        <div>
          <div class="ex-name">{{ ex.name }}</div>
          <div class="caption">{{ ex.sets }} 组 × {{ ex.reps }} · 休息 {{ ex.restSec }}s</div>
        </div>
        <div class="inputs">
          <label class="mini">
            <span class="caption">kg</span>
            <input v-model.number="weights[ex.exerciseId]" class="input num mini-input" type="number" min="0" max="500" />
          </label>
          <label class="mini">
            <span class="caption">次</span>
            <input v-model.number="reps[ex.exerciseId]" class="input num mini-input" type="number" min="0" max="100" />
          </label>
        </div>
      </div>
      <div class="sets">
        <button
          v-for="i in ex.sets"
          :key="i"
          class="set"
          :class="{ 'set--done': isDone(ex.exerciseId, i) }"
          type="button"
          @click="toggleSet(ex.exerciseId, i)"
        >
          {{ i }}
        </button>
      </div>
    </section>

    <section class="card">
      <h3 class="card-title">这次训练的强度</h3>
      <div class="chips">
        <button
          v-for="i in [1, 2, 3, 4, 5]"
          :key="i"
          class="chip"
          :class="{ 'chip--on': intensity === i }"
          type="button"
          @click="intensity = i"
        >
          {{ ['轻松', '稍有强度', '强度适中', '比较吃力', '竭尽全力'][i - 1] }}
        </button>
      </div>
    </section>

    <p v-if="message" class="banner">{{ message }}</p>
    <button class="btn btn--block" type="button" :disabled="saving" @click="finish">完成训练</button>
  </div>
</template>

<style scoped>
.progress {
  display: grid;
  gap: var(--sp-2);
}

.track {
  height: 6px;
  border-radius: var(--r-pill);
  background: var(--color-surface-2);
  overflow: hidden;
}

.track > i {
  display: block;
  height: 100%;
  background: var(--color-primary);
  transition: width var(--dur-base) var(--ease-out);
}

.ex-name {
  font-size: var(--text-body);
  font-weight: 600;
}

.inputs {
  display: flex;
  gap: var(--sp-2);
}

.mini {
  display: grid;
  gap: 2px;
  justify-items: center;
}

.mini-input {
  width: 64px;
  min-height: 40px;
  padding: 0 var(--sp-2);
  text-align: center;
}

.sets {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  margin-top: var(--sp-3);
}

.set {
  width: 44px;
  height: 44px;
  border-radius: var(--r-md);
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-text-2);
}

.set--done {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  margin-top: var(--sp-2);
}

.banner {
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--color-accent-weak);
  color: var(--color-accent);
  font-size: var(--text-small);
  margin-bottom: var(--sp-3);
}
</style>
