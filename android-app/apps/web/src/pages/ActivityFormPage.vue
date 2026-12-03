<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { activityApi, type ActivityType } from '../api/activity.ts';

const route = useRoute();
const router = useRouter();

const types = ref<ActivityType[]>([]);
const typeId = ref(String(route.params.typeId ?? ''));
const kcal = ref<number | ''>('');
const distance = ref<number | ''>('');
const start = ref('');
const end = ref('');
const note = ref('');
const saving = ref(false);
const error = ref('');

const type = computed(() => types.value.find((t) => t.id === typeId.value) ?? null);

const minutes = computed(() => {
  if (!start.value || !end.value) return 0;
  const ms = new Date(end.value).getTime() - new Date(start.value).getTime();
  return ms > 0 ? Math.round(ms / 60000) : 0;
});

const estimate = computed(() => {
  if (!type.value || !minutes.value) return 0;
  return Math.round((type.value.met * 3.5 * 58) / 200 * minutes.value);
});

function nowLocal(offsetMin = 0): string {
  const d = new Date(Date.now() + offsetMin * 60000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

onMounted(async () => {
  const r = await activityApi.types();
  types.value = r.types;
  start.value = nowLocal(-60);
  end.value = nowLocal(0);
});

async function save() {
  if (!type.value) return;
  saving.value = true;
  error.value = '';
  try {
    await activityApi.add({
      typeId: type.value.id,
      kcal: kcal.value === '' ? undefined : Number(kcal.value),
      distanceKm: distance.value === '' ? null : Number(distance.value),
      durationSec: minutes.value * 60,
      startTime: start.value ? new Date(start.value).toISOString() : null,
      endTime: end.value ? new Date(end.value).toISOString() : null,
      note: note.value.trim() || null
    });
    router.push('/workout');
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page">
    <TopBar title="添加活动" :subtitle="type?.name ?? ''" back />

    <section class="card">
      <button class="type-row" type="button" @click="router.replace('/workout/add')">
        <span class="icon" :style="{ background: `${type?.color ?? '#eee'}1f`, color: type?.color ?? '#666' }">{{ type?.icon ?? '🏃' }}</span>
        <span class="t-name">{{ type?.name ?? '选择运动项目' }}</span>
        <span class="chev">›</span>
      </button>

      <div class="row-line">
        <span class="k">卡路里消耗</span>
        <input v-model.number="kcal" class="v-input" type="number" inputmode="numeric" :placeholder="estimate ? `留空按 ${estimate} 估算` : '请输入卡路里'" />
        <span class="unit">kcal</span>
      </div>
      <div class="row-line">
        <span class="k">距离</span>
        <input v-model.number="distance" class="v-input" type="number" inputmode="decimal" placeholder="请输入距离" />
        <span class="unit">km</span>
      </div>

      <div class="dur">
        <div class="k">运动时长</div>
        <div class="dur-row">
          <label class="field-mini">
            <span class="caption">从</span>
            <input v-model="start" class="input" type="datetime-local" />
          </label>
          <label class="field-mini">
            <span class="caption">直到</span>
            <input v-model="end" class="input" type="datetime-local" />
          </label>
        </div>
        <p class="caption">{{ minutes ? `共 ${minutes} 分钟` : '请选择开始和结束时间' }}</p>
      </div>

      <div class="field">
        <label>备注（可选）</label>
        <input v-model="note" class="input" placeholder="今天的感受、地点…" />
      </div>

      <p v-if="error" class="banner">{{ error }}</p>

      <button class="btn btn--block btn--accent" type="button" :disabled="saving || !type" @click="save">
        {{ saving ? '保存中…' : '保存' }}
      </button>
    </section>
  </div>
</template>

<style scoped>
.type-row {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  width: 100%;
  min-height: 56px;
  border: 0;
  border-bottom: 1px solid var(--color-line);
  background: none;
  text-align: left;
  padding-bottom: var(--sp-3);
  margin-bottom: var(--sp-2);
}

.icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  font-size: 17px;
}

.t-name {
  flex: 1 1 auto;
  font-size: var(--text-body);
  font-weight: 600;
}

.chev {
  color: var(--color-text-3);
}

.row-line {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-height: 52px;
  border-bottom: 1px solid var(--color-line);
}

.k {
  font-size: var(--text-body);
}

.v-input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: none;
  text-align: right;
  font-size: var(--text-body);
  background: none;
}

.unit {
  font-size: var(--text-small);
  color: var(--color-text-2);
  min-width: 30px;
  text-align: right;
}

.dur {
  display: grid;
  gap: 6px;
  padding: var(--sp-3) 0;
  border-bottom: 1px solid var(--color-line);
}

.dur-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--sp-2);
}

.field-mini {
  display: grid;
  gap: 2px;
}

.field-mini .input {
  padding: var(--sp-2);
  font-size: var(--text-small);
}

.banner {
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--color-warn-weak);
  color: var(--color-warn);
  font-size: var(--text-small);
}
</style>
