<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import AppTabBar from './components/AppTabBar.vue';

const route = useRoute();
const showTab = computed(() => !route.meta.hideTab);
</script>

<template>
  <router-view />
  <AppTabBar v-if="showTab" />
</template>
