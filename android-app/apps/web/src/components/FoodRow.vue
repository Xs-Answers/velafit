<script setup lang="ts">
import type { Entry } from '../api/client.ts';

const props = defineProps<{ entry: Entry; mealLabel?: string; deletable?: boolean }>();
const emit = defineEmits<{ (e: 'delete', id: number): void }>();

const sourceLabel: Record<string, string> = {
  barcode: '扫码',
  label: '营养表',
  search: '搜索',
  agent: '语音',
  manual: '手动'
};
</script>

<template>
  <div class="food-row">
    <div class="thumb" aria-hidden="true">{{ (props.entry.name || '食').slice(0, 1) }}</div>
    <div class="body">
      <div class="name">{{ props.entry.name }}</div>
      <div class="meta caption">
        <span v-if="props.mealLabel">{{ props.mealLabel }} · </span>
        <span class="num">{{ Math.round(props.entry.quantity_g) }}g</span>
        <span v-if="props.entry.quantity_label"> · {{ props.entry.quantity_label }}</span>
        <span v-if="sourceLabel[props.entry.source]"> · {{ sourceLabel[props.entry.source] }}</span>
      </div>
    </div>
    <div class="kcal num">{{ Math.round(props.entry.kcal) }}</div>
    <button v-if="props.deletable" class="del" type="button" aria-label="删除" @click="emit('delete', props.entry.id)">
      ×
    </button>
  </div>
</template>

<style scoped>
.food-row {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-3) 0;
  border-top: 1px solid var(--color-line);
}

.food-row:first-of-type {
  border-top: 0;
}

.thumb {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  border-radius: var(--r-md);
  background: var(--color-surface-2);
  color: var(--color-text-3);
  font-size: var(--text-small);
}

.body {
  min-width: 0;
  flex: 1 1 auto;
}

.name {
  font-size: var(--text-body);
  line-height: var(--lh-body);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kcal {
  font-size: var(--text-body);
  min-width: 42px;
  text-align: right;
}

.del {
  width: 44px;
  height: 44px;
  min-width: 44px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--color-surface-2);
  color: var(--color-text-3);
  font-size: var(--text-body);
  line-height: 1;
}
</style>
