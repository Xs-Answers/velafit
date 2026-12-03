import { defineStore } from 'pinia';
import { api, type EntriesResponse, type Me } from '../api/client.ts';

function isoToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const useAppStore = defineStore('app', {
  state: () => ({
    date: isoToday(),
    me: null as Me | null,
    day: null as EntriesResponse | null,
    loading: false,
    error: '' as string
  }),
  getters: {
    kcal(state): number {
      return state.day?.totals.kcal ?? 0;
    },
    goalKcal(state): number {
      return state.day?.goals.kcal ?? 2000;
    },
    remaining(state): number {
      return Math.max(0, (state.day?.goals.kcal ?? 2000) - (state.day?.totals.kcal ?? 0));
    },
    progress(state): number {
      const goal = state.day?.goals.kcal ?? 2000;
      return Math.min(100, Math.round(((state.day?.totals.kcal ?? 0) / goal) * 100));
    }
  },
  actions: {
    async load(date?: string) {
      if (date) this.date = date;
      this.loading = true;
      this.error = '';
      try {
        const [me, day] = await Promise.all([api.getMe(), api.getEntries(this.date)]);
        this.me = me;
        this.day = day;
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
      } finally {
        this.loading = false;
      }
    },
    async reloadDay() {
      this.day = await api.getEntries(this.date);
    }
  }
});
