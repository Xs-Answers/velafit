<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{ percent: number; color: string; size?: number; thickness?: number; track?: string }>(),
  { size: 28, thickness: 3.5 }
);

const pct = computed(() => Math.max(0, Math.min(100, props.percent)));
const trackColor = computed(() => props.track ?? 'var(--color-surface-3)');
const gradient = computed(
  () => `conic-gradient(${props.color} ${pct.value}%, ${trackColor.value} ${pct.value}% 100%)`
);
const hole = computed(() => props.size - props.thickness * 2 - 2);
</script>

<template>
  <div
    class="ring"
    :style="{ width: `${props.size}px`, height: `${props.size}px`, background: gradient }"
  >
    <div class="hole" :style="{ width: `${hole}px`, height: `${hole}px` }" />
  </div>
</template>

<style scoped>
.ring {
  display: grid;
  place-items: center;
  border-radius: 50%;
  flex: 0 0 auto;
}

.hole {
  border-radius: 50%;
  background: var(--color-surface);
}
</style>
