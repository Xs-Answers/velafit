<script setup lang="ts">
defineProps<{ title: string; subtitle?: string; glyph?: string }>();
</script>

<template>
  <div class="empty">
    <div class="glyph" aria-hidden="true">{{ glyph ?? '◦' }}</div>
    <h3>{{ title }}</h3>
    <p v-if="subtitle" class="caption">{{ subtitle }}</p>
    <slot />
  </div>
</template>

<style scoped>
.empty {
  display: grid;
  justify-items: center;
  gap: var(--sp-2);
  padding: var(--sp-6) var(--sp-4);
  text-align: center;
}

.glyph {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: var(--r-pill);
  background: var(--color-surface-2);
  color: var(--color-text-3);
  font-size: var(--text-h2);
}

h3 {
  font-size: var(--text-body);
  font-weight: 600;
}

p {
  max-width: 32ch;
}
</style>
