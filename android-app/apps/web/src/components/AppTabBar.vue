<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();

const items = [
  {
    key: 'home',
    label: '首页',
    path: '/',
    icon: 'M3 11.2 12 4l9 7.2V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'
  },
  {
    key: 'log',
    label: '饮食',
    path: '/log',
    icon: 'M8 3v6a2 2 0 0 0 4 0V3M10 9v12M17 3c1.8 2 1.8 5 0 7v11'
  },
  { key: 'capture', label: '', path: '/capture', icon: '' },
  {
    key: 'workout',
    label: '运动',
    path: '/workout',
    icon: 'M14 4.5a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0zM12.4 8l-2.4 4 2.6 1.6L11 20M12.4 8l3 1.6 1.6 3M10 12l-3 1'
  },
  {
    key: 'me',
    label: '我的',
    path: '/me',
    icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c0-3.3 3.6-6 8-6s8 2.7 8 6'
  }
];

const active = (key: string): boolean => {
  if (key === 'home') return route.path === '/';
  if (key === 'log') return route.path.startsWith('/log') || route.path.startsWith('/food');
  if (key === 'workout') return route.path.startsWith('/workout') || route.path.startsWith('/library') || route.path.startsWith('/plan');
  if (key === 'me') return route.path.startsWith('/me') || route.path.startsWith('/stats') || route.path.startsWith('/report');
  return route.path.startsWith(`/${key}`);
};

function go(path: string) {
  if (route.path !== path) router.push(path);
}
</script>

<template>
  <nav class="tabbar">
    <button
      v-for="item in items"
      :key="item.key"
      class="tab"
      :class="{ 'tab--on': active(item.key), 'tab--add': item.key === 'capture' }"
      type="button"
      @click="go(item.path)"
    >
      <span v-if="item.key === 'capture'" class="plus">＋</span>
      <template v-else>
        <svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
          <path :d="item.icon" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span class="label">{{ item.label }}</span>
      </template>
    </button>
  </nav>
</template>

<style scoped>
.tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  align-items: center;
  height: var(--tabbar-total);
  padding-bottom: var(--safe-bottom);
  background: var(--color-surface);
  border-top: 1px solid var(--color-line);
  max-width: 520px;
  margin: 0 auto;
}

.tab {
  display: grid;
  place-items: center;
  gap: 3px;
  min-height: var(--tap-min);
  border: 0;
  background: none;
  color: var(--color-text-3);
  font-size: var(--text-caption);
  line-height: 1;
}

.tab--on {
  color: var(--color-text);
  font-weight: 600;
}

.icon {
  width: 22px;
  height: 22px;
}

.label {
  font-size: var(--text-caption);
  letter-spacing: 0.01em;
}

.tab--add .plus {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: var(--color-surface);
  color: var(--color-text);
  border: 1px solid var(--color-line-strong);
  font-size: 22px;
  font-weight: 600;
  box-shadow: 0 4px 14px rgba(20, 22, 26, 0.08);
}
</style>
