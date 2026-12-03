<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { api, type Food } from '../api/client.ts';
import { useAppStore } from '../stores/app.ts';

const route = useRoute();
const router = useRouter();
const store = useAppStore();

const food = ref<Food | null>(null);
const grams = ref(100);
const meal = ref('lunch');
const busy = ref(false);
const toast = ref('');
const error = ref('');

const kcal = computed(() => Math.round(((food.value?.kcal ?? 0) * grams.value) / 100));
const meals = [
  { k: 'breakfast', t: '早餐' },
  { k: 'lunch', t: '午餐' },
  { k: 'dinner', t: '晚餐' },
  { k: 'snack', t: '加餐' }
];

onMounted(async () => {
  const id = Number(route.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    error.value = '食物 id 无效';
    return;
  }
  try {
    food.value = await api.getFood(id);
    grams.value = food.value.serving_g ?? 100;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  }
});

async function add() {
  if (!food.value) return;
  busy.value = true;
  error.value = '';
  try {
    await api.addEntry({
      date: store.date,
      meal: meal.value,
      foodId: food.value.id,
      grams: grams.value,
      quantityLabel: `${grams.value}g`,
      source: 'search'
    });
    await store.reloadDay();
    toast.value = '已记入当日';
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="page">
    <TopBar :title="food?.name_zh ?? '食物'" :subtitle="food?.brand ?? food?.category ?? ''" back />

    <p v-if="error" class="banner">{{ error }}</p>

    <section v-if="food" class="card">
      <div class="grid">
        <div><span class="caption">热量</span><b class="num">{{ food.kcal ?? '—' }}</b><span class="caption">kcal/100g</span></div>
        <div><span class="caption">蛋白</span><b class="num">{{ food.protein_g ?? '—' }}</b><span class="caption">g</span></div>
        <div><span class="caption">脂肪</span><b class="num">{{ food.fat_g ?? '—' }}</b><span class="caption">g</span></div>
        <div><span class="caption">碳水</span><b class="num">{{ food.carb_g ?? '—' }}</b><span class="caption">g</span></div>
        <div><span class="caption">纤维</span><b class="num">{{ food.fiber_g ?? '—' }}</b><span class="caption">g</span></div>
        <div><span class="caption">钠</span><b class="num">{{ food.sodium_mg ?? '—' }}</b><span class="caption">mg</span></div>
      </div>
      <p class="caption">
        来源 {{ food.source_id }} · 能量依据 {{ food.energy_basis ?? '—' }}<template v-if="food.barcode"> · 条码 {{ food.barcode }}</template>
      </p>
    </section>

    <section v-if="food" class="card">
      <div class="field">
        <label>吃了多少（克）</label>
        <input v-model.number="grams" class="input num" type="number" min="1" max="2000" inputmode="numeric" />
      </div>
      <div class="field">
        <label>记到哪一餐</label>
        <div class="chips">
          <button
            v-for="m in meals"
            :key="m.k"
            class="chip"
            :class="{ 'chip--on': meal === m.k }"
            type="button"
            @click="meal = m.k"
          >
            {{ m.t }}
          </button>
        </div>
      </div>
      <button class="btn btn--block" type="button" :disabled="busy" @click="add">记入（{{ kcal }} kcal）</button>
      <p v-if="toast" class="ok caption">{{ toast }}</p>
    </section>

    <button class="btn btn--ghost btn--block" type="button" @click="router.back()">返回</button>
  </div>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--sp-3);
  margin-bottom: var(--sp-3);
}

.grid > div {
  display: grid;
  gap: 2px;
  padding: var(--sp-3);
  border-radius: var(--r-sm);
  background: var(--color-surface-2);
  text-align: center;
}

.grid b {
  font-size: var(--text-h2);
}

.chips {
  display: flex;
  gap: var(--sp-2);
  flex-wrap: wrap;
}

.ok {
  margin-top: var(--sp-2);
  color: var(--color-accent);
}

.banner {
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--color-warn-weak);
  color: var(--color-warn);
  font-size: var(--text-small);
  margin-bottom: var(--sp-3);
}
</style>
