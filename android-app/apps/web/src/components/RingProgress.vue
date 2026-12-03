<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{ value: number; size?: number; thickness?: number; color?: string; track?: string; over?: boolean }>(),
  { size: 148, thickness: 12, color: 'var(--color-energy)', track: 'var(--color-line)', over: false }
);

const clamped = computed(() => Math.max(0, Math.min(100, props.value)));
const ringColor = computed(() => (props.over ? 'var(--color-danger)' : props.color));
const bg = computed(
  () => `conic-gradient(${ringColor.value} ${clamped.value}%, ${props.track} ${clamped.value}% 100%)`
);
const inner = computed(() => props.size - props.thickness * 2 - 4);
</script>

<template>
  <div class="ring" :style="{ width: `${props.size}px`, height: `${props.size}px`, background: bg }">
    <div class="hole" :style="{ width: `${inner}px`, height: `${inner}px` }">
      <slot />
    </div>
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
  display: grid;
  place-content: center;
  gap: 2px;
  border-radius: 50%;
  background: var(--color-surface);
  text-align: center;
}
</style>
