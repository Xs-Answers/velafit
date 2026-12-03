import { createRouter, createWebHistory } from 'vue-router';

const routes = [
  { path: '/', name: 'home', component: () => import('./pages/HomePage.vue'), meta: { tab: 'home' } },
  { path: '/log', name: 'log', component: () => import('./pages/LogPage.vue'), meta: { tab: 'log' } },
  { path: '/capture', name: 'capture', component: () => import('./pages/CapturePage.vue'), meta: { tab: 'capture' } },
  { path: '/stats', name: 'stats', component: () => import('./pages/StatsPage.vue'), meta: { tab: 'stats' } },
  { path: '/meals-calendar', name: 'meals-calendar', component: () => import('./pages/MealsCalendarPage.vue'), meta: { tab: 'log' } },
  { path: '/paywall', name: 'paywall', component: () => import('./pages/PaywallPage.vue'), meta: { tab: 'me' } },
  { path: '/me', name: 'me', component: () => import('./pages/MePage.vue'), meta: { tab: 'me' } },
  { path: '/report', name: 'report', component: () => import('./pages/ReportPage.vue'), meta: { tab: 'stats' } },
  { path: '/workout', name: 'workout', component: () => import('./pages/WorkoutPage.vue'), meta: { tab: 'workout' } },
  { path: '/plan', name: 'plan', component: () => import('./pages/PlanPage.vue'), meta: { tab: 'workout' } },
  { path: '/plan/edit', name: 'plan-edit', component: () => import('./pages/PlanEditorPage.vue'), meta: { tab: 'workout' } },
  { path: '/workout/add', name: 'activity-picker', component: () => import('./pages/ActivityPickerPage.vue'), meta: { tab: 'workout' } },
  { path: '/workout/add/:typeId', name: 'activity-form', component: () => import('./pages/ActivityFormPage.vue'), meta: { tab: 'workout' } },
  {
    path: '/workout/session/:dayIndex',
    name: 'session',
    component: () => import('./pages/SessionPage.vue'),
    meta: { hideTab: true }
  },
  { path: '/library', name: 'library', component: () => import('./pages/LibraryPage.vue'), meta: { hideTab: true } },
  { path: '/library/new', name: 'library-new', component: () => import('./pages/AddExercisePage.vue'), meta: { hideTab: true } },
  { path: '/food/:id', name: 'food', component: () => import('./pages/FoodDetailPage.vue'), meta: { hideTab: true } }
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 })
});
