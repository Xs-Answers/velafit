<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ label: string; value: number; goal: number; color: string }>();
const pct = computed(() => (props.goal > 0 ? Math.min(100, Math.round((props.value / props.goal) * 100)) : 0));
const text = computed(() => `${Math.round(props.value)} / ${Math.round(props.goal)} g`);
</script>

<template>
  <div class="macro">
    <div class="head">
      <span class="name">{{ props.label }}</span>
      <span class="value num">{{ text }}</span>
    </div>
    <div class="track" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100">
      <i :style="{ width: `${pct}%`, background: props.color }" />
    </div>
  </div>
</template>

<style scoped>
.macro {
  display: grid;
  gap: 5px;
}

.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--sp-2);
  white-space: nowrap;
}

.name {
  font-size: var(--text-caption);
  line-height: var(--lh-caption);
  color: var(--color-text-2);
}

.value {
  font-size: var(--text-caption);
  line-height: var(--lh-caption);
  color: var(--color-text);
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
  border-radius: var(--r-pill);
  transition: width var(--dur-base) var(--ease-out);
}
</style>
