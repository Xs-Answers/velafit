<script setup lang="ts">
import { computed } from 'vue';

type Seg = { value: number; color: string };

const props = withDefaults(defineProps<{ segments: Seg[]; size?: number; thickness?: number; label?: string; sub?: string }>(), {
  size: 64,
  thickness: 9
});

const r = computed(() => (props.size - props.thickness) / 2);
const c = computed(() => 2 * Math.PI * r.value);
const total = computed(() => props.segments.reduce((s, x) => s + Math.max(0, x.value), 0) || 1);

const arcs = computed(() => {
  let acc = 0;
  return props.segments.map((seg) => {
    const frac = Math.max(0, seg.value) / total.value;
    const len = frac * c.value;
    const arc = { color: seg.color, dash: `${len} ${c.value - len}`, offset: -acc * c.value };
    acc += frac;
    return arc;
  });
});
</script>

<template>
  <div class="donut" :style="{ width: `${props.size}px`, height: `${props.size}px` }">
    <svg :viewBox="`0 0 ${props.size} ${props.size}`" :width="props.size" :height="props.size">
      <circle
        :cx="props.size / 2"
        :cy="props.size / 2"
        :r="r"
        fill="none"
        stroke="var(--color-surface-3)"
        :stroke-width="props.thickness"
      />
      <circle
        v-for="(arc, i) in arcs"
        :key="i"
        :cx="props.size / 2"
        :cy="props.size / 2"
        :r="r"
        fill="none"
        :stroke="arc.color"
        :stroke-width="props.thickness"
        stroke-linecap="round"
        :stroke-dasharray="arc.dash"
        :stroke-dashoffset="arc.offset"
        :transform="`rotate(-90 ${props.size / 2} ${props.size / 2})`"
      />
    </svg>
    <div v-if="props.label" class="center">
      <span class="num value">{{ props.label }}</span>
      <span v-if="props.sub" class="sub">{{ props.sub }}</span>
    </div>
  </div>
</template>

<style scoped>
.donut {
  position: relative;
  flex: 0 0 auto;
}

svg {
  display: block;
}

.center {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 1px;
}

.value {
  font-weight: 800;
  font-size: var(--text-small);
}

.sub {
  font-size: 10px;
  color: var(--color-text-2);
}
</style>
