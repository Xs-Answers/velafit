<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();

const items = [
  {
    key: 'home',
    label: '首页',
    path: '/',
    icon: 'M3.2 10.9 12 4l8.8 6.9V19a1.2 1.2 0 0 1-1.2 1.2h-4.9v-5.6H9.3v5.6H4.4A1.2 1.2 0 0 1 3.2 19z'
  },
  { key: 'log', label: '饮食', path: '/log', icon: ['M7.8 3v6.2a2.1 2.1 0 0 0 4.2 0V3', 'M9.9 9.2V21', 'M17.4 3c1.9 2.1 1.9 5.2 0 7.2V21'] },
  { key: 'capture', label: '', path: '/capture', icon: '' },
  {
    key: 'workout',
    label: '训练',
    path: '/workout',
    icon: ['M6.4 9.2v5.6', 'M17.6 9.2v5.6', 'M3.6 10.6v2.8', 'M20.4 10.6v2.8', 'M6.4 12h11.2']
  },
  { key: 'me', label: '我的', path: '/me', icon: ['M12 12.2a4.1 4.1 0 1 0 0-8.2 4.1 4.1 0 0 0 0 8.2z', 'M4.4 21c0-3.4 3.4-5.8 7.6-5.8s7.6 2.4 7.6 5.8'] }
];

const active = (key: string): boolean => {
  if (key === 'home') return route.path === '/' || route.path === '/insights';
  if (key === 'log') return route.path.startsWith('/log') || route.path.startsWith('/food') || route.path.startsWith('/meals-calendar');
  if (key === 'workout') return route.path.startsWith('/workout') || route.path.startsWith('/library') || route.path.startsWith('/plan');
  if (key === 'me') return route.path.startsWith('/me') || route.path.startsWith('/stats') || route.path.startsWith('/report') || route.path.startsWith('/paywall');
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
      <span v-if="item.key === 'capture'" class="add" aria-label="添加记录">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.2v13.6M5.2 12h13.6" /></svg>
      </span>
      <template v-else>
        <svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
          <template v-if="Array.isArray(item.icon)">
            <path v-for="(d, i) in item.icon" :key="i" :d="d" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
          </template>
          <path v-else :d="item.icon" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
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
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 2px;
  height: var(--tabbar-total);
  padding: 10px var(--page-pad) var(--safe-bottom);
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(20px) saturate(180%);
  border-top: 0.5px solid var(--color-line);
  max-width: 520px;
  margin: 0 auto;
}

.tab {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding-top: 5px;
  border: 0;
  background: none;
  color: var(--color-text-3);
  font-size: var(--text-caption);
  transition: color var(--dur-base) var(--ease-out), transform var(--dur-fast) var(--ease-out);
}

.tab:active {
  transform: scale(0.94);
}

.tab--on {
  color: var(--color-text);
  font-weight: 600;
}

.icon {
  width: 24px;
  height: 24px;
}

.label {
  font-size: var(--text-caption);
  letter-spacing: 0.01em;
}

.tab--add {
  flex: 0 0 52px;
  padding-top: 0;
}

.add {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: var(--r-pill);
  background: var(--color-accent);
  color: #fff;
  box-shadow: 0 10px 22px -12px rgba(11, 26, 51, 0.85);
  transition: transform var(--dur-fast) var(--ease-out);
}

.add svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.1;
  stroke-linecap: round;
}

.tab--add:active .add {
  transform: scale(0.92);
}
</style>
