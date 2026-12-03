<script setup lang="ts">
import { useRouter } from 'vue-router';

const props = defineProps<{ title: string; subtitle?: string; back?: boolean; action?: string }>();
const emit = defineEmits<{ (e: 'action'): void; (e: 'back'): void }>();
const router = useRouter();

function onBack() {
  emit('back');
  if (window.history.length > 1) router.back();
  else router.push('/');
}
</script>

<template>
  <header class="topbar">
    <div class="left">
      <button v-if="props.back" class="back" type="button" aria-label="返回" @click="onBack">‹</button>
      <div>
        <h1>{{ props.title }}</h1>
        <p v-if="props.subtitle" class="caption">{{ props.subtitle }}</p>
      </div>
    </div>
    <button v-if="props.action" class="action" type="button" @click="emit('action')">{{ props.action }}</button>
    <slot name="right" />
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  min-height: 48px;
  padding: var(--sp-2) 0 var(--sp-2);
}

.left {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-width: 0;
}

h1 {
  font-family: var(--font-display);
  font-size: var(--text-h1);
  line-height: var(--lh-h1);
  font-weight: 800;
  letter-spacing: -0.03em;
  white-space: nowrap;
}

.back {
  width: 44px;
  height: 44px;
  min-width: 44px;
  border: 1px solid var(--color-line-strong);
  border-radius: 50%;
  background: var(--color-surface);
  font-size: var(--text-h2);
  line-height: 1;
  color: var(--color-text);
}

.action {
  min-height: 44px;
  padding: 0 var(--sp-4);
  border: 1px solid var(--color-line-strong);
  border-radius: var(--r-pill);
  background: var(--color-surface);
  color: var(--color-text);
  font-size: var(--text-small);
  font-weight: 600;
}
</style>
