<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(defineProps<{ percent: number; height?: number; over?: boolean }>(), {
  height: 12,
  over: false
});

const pct = computed(() => Math.max(0, Math.min(100, props.percent)));
</script>

<template>
  <div class="track" :style="{ height: `${props.height}px` }">
    <!-- 渐变铺在填充段内部，填多少就亮多少颜色（和素材图一致） -->
    <div class="rainbow" :style="{ width: `${pct}%` }" />
    <div class="knob" :style="{ left: `calc(${pct}% - 9px)` }" />
    <div v-if="props.over" class="over" />
  </div>
</template>

<style scoped>
.track {
  position: relative;
  width: 100%;
  border-radius: var(--r-pill);
  background: var(--color-surface-3);
}

.rainbow {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: inherit;
  background-image: var(--grad-rainbow);
  background-repeat: no-repeat;
  background-size: 100% 100%;
  transition: width var(--dur-base) var(--ease-out);
}

.knob {
  position: absolute;
  top: 50%;
  width: 18px;
  height: 18px;
  margin-top: -9px;
  border-radius: 50%;
  background: var(--color-surface);
  box-shadow: 0 2px 6px rgba(20, 22, 26, 0.18);
  transition: left var(--dur-base) var(--ease-out);
}

.over {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 0 0 1px rgba(229, 72, 61, 0.45);
}
</style>
