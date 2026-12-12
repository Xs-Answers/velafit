<script setup lang="ts">
import MiniRing from './MiniRing.vue';

const props = defineProps<{
  icon: string;
  color: string;
  tint: string;
  label: string;
  value: string;
  unit?: string;
  percent: number;
  hint?: string;
}>();
</script>

<template>
  <div class="tile">
    <div class="head">
      <span class="badge" :style="{ background: props.tint, color: props.color }">{{ props.icon }}</span>
      <MiniRing :percent="props.percent" :color="props.color" :size="26" :thickness="3" />
    </div>
    <div class="val">
      <span class="bignum" :style="{ color: 'var(--color-text)' }">{{ props.value }}</span>
      <span v-if="props.unit" class="unit">{{ props.unit }}</span>
    </div>
    <div class="label">{{ props.label }}</div>
    <div v-if="props.hint" class="hint">{{ props.hint }}</div>
  </div>
</template>

<style scoped>
.tile {
  display: grid;
  gap: 4px;
  padding: var(--sp-3);
  border: 1px solid var(--color-line);
  border-radius: var(--r-md);
  background: var(--color-surface);
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
}

.badge {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  font-size: 13px;
  line-height: 1;
}

.val {
  display: flex;
  align-items: baseline;
  gap: 3px;
}

.bignum {
  font-size: 20px;
}

.unit {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.label {
  font-size: var(--text-caption);
  line-height: var(--lh-caption);
  color: var(--color-text-2);
}

.hint {
  font-size: 11px;
  line-height: 14px;
  color: var(--color-text-3);
}
</style>
