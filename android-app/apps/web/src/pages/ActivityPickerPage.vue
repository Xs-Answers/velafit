<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { activityApi, type ActivityType } from '../api/activity.ts';

const router = useRouter();
const types = ref<ActivityType[]>([]);
const categories = ref<Record<string, string>>({});
const q = ref('');

const recent = computed(() => types.value.filter((t) => t.recent > 0).slice(0, 6));

const byCategory = computed(() => {
  const groups: Array<{ key: string; label: string; items: ActivityType[] }> = [];
  for (const [key, label] of Object.entries(categories.value)) {
    const items = types.value.filter((t) => t.category === key && (!q.value || t.name.includes(q.value)));
    if (items.length) groups.push({ key, label, items });
  }
  return groups;
});

onMounted(async () => {
  const r = await activityApi.types();
  types.value = r.types;
  categories.value = r.categories;
});

function pick(t: ActivityType) {
  router.push(`/workout/add/${t.id}`);
}
</script>

<template>
  <div class="page">
    <TopBar title="活动类型" subtitle="选一个运动项目开始记录" back />

    <input v-model="q" class="input search" placeholder="搜索：跑步 / 游泳 / 瑜伽…" />

    <section v-if="recent.length && !q" class="card">
      <div class="group-title">最近使用</div>
      <button v-for="t in recent" :key="t.id" class="row-btn" type="button" @click="pick(t)">
        <span class="icon" :style="{ background: `${t.color}1f`, color: t.color }">{{ t.icon }}</span>
        <span class="name">{{ t.name }}</span>
        <span class="chev">›</span>
      </button>
    </section>

    <section v-for="g in byCategory" :key="g.key" class="card">
      <div class="group-title">{{ g.label }}</div>
      <button v-for="t in g.items" :key="t.id" class="row-btn" type="button" @click="pick(t)">
        <span class="icon" :style="{ background: `${t.color}1f`, color: t.color }">{{ t.icon }}</span>
        <span class="name">{{ t.name }}</span>
        <span class="chev">›</span>
      </button>
    </section>
  </div>
</template>

<style scoped>
.search {
  margin-bottom: var(--sp-3);
}

.group-title {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  margin-bottom: 4px;
}

.row-btn {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  width: 100%;
  min-height: 52px;
  padding: var(--sp-1) 0;
  border: 0;
  border-top: 1px solid var(--color-line);
  background: none;
  text-align: left;
}

.row-btn:first-of-type {
  border-top: 0;
}

.icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  font-size: 16px;
  flex: 0 0 auto;
}

.name {
  flex: 1 1 auto;
  font-size: var(--text-body);
}

.chev {
  color: var(--color-text-3);
}
</style>
