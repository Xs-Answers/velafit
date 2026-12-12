/**
 * 运动记录相关：项目目录 / 区间记录 / 新增 / 删除；以及自定义计划与示例计划
 * （追加到 api 对象上，避免改动原文件结构）
 */
import { api } from './client.ts';

export type ActivityType = {
  id: string;
  name: string;
  category: 'cardio' | 'gym' | 'outdoor' | 'other';
  categoryLabel: string;
  icon: string;
  color: string;
  met: number;
  recent: number;
};

export type Activity = {
  id: number;
  date: string;
  type_id: string;
  name: string;
  category: string;
  kcal: number;
  distance_km: number | null;
  duration_sec: number;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
};

export type ActivitiesResponse = {
  from: string;
  to: string;
  items: Activity[];
  days: Array<{ date: string; count: number; kcal: number; minutes: number; icons: Array<{ icon: string; color: string }> }>;
  totals: { count: number; kcal: number; minutes: number; activeDays: number; avgKcal: number };
};

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: init?.body ? { 'content-type': 'application/json' } : undefined,
    ...init
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(json?.message ?? json?.error ?? `请求失败（${res.status}）`);
  return json as T;
}

export const activityApi = {
  types: () => req<{ categories: Record<string, string>; types: ActivityType[] }>('/api/activity-types'),
  list: (params: { from?: string; to?: string; month?: string }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && qs.set(k, String(v)));
    return req<ActivitiesResponse>(`/api/activities?${qs.toString()}`);
  },
  add: (payload: {
    date?: string;
    typeId: string;
    kcal?: number;
    distanceKm?: number | null;
    durationSec?: number;
    startTime?: string | null;
    endTime?: string | null;
    note?: string | null;
  }) => req<{ ok: boolean; activity: Activity }>('/api/activities', { method: 'POST', body: JSON.stringify(payload) }),
  remove: (id: number) => req<{ ok: boolean }>(`/api/activities/${id}`, { method: 'DELETE' }),
  examplePlan: () =>
    req<{ name: string; split: string; note: string; days: PlanDayInput[] }>('/api/workout/plan/example'),
  saveCustomPlan: (payload: { name?: string; goal?: string; days: PlanDayInput[] }) =>
    req<{ ok: boolean; id: number }>('/api/workout/plan/custom', { method: 'POST', body: JSON.stringify(payload) })
};

export type PlanExerciseInput = { exerciseId: number; name: string; sets: number; reps: string; restSec: number };
export type PlanDayInput = {
  dayIndex: number;
  kind: 'train' | 'rest';
  title: string;
  focus?: string[];
  exercises: PlanExerciseInput[];
};

export { api };
