/** 运动项目目录：有氧 / 健身房 / 户外 / 其他，带图标、颜色与 MET（用于估算消耗） */
export type ActivityCategory = 'cardio' | 'gym' | 'outdoor' | 'other';

export type ActivityType = {
  id: string;
  name: string;
  category: ActivityCategory;
  icon: string;
  color: string;
  met: number;
};

export const CATEGORY_LABEL: Record<ActivityCategory, string> = {
  cardio: '有氧运动',
  gym: '健身房',
  outdoor: '户外运动',
  other: '其他'
};

export const ACTIVITY_TYPES: ActivityType[] = [
  // ── 有氧 ──
  { id: 'indoor_walk', name: '室内步行', category: 'cardio', icon: '🚶', color: '#2f80ed', met: 3.5 },
  { id: 'outdoor_walk', name: '户外步行', category: 'cardio', icon: '🚶‍♂️', color: '#2f80ed', met: 3.8 },
  { id: 'indoor_run', name: '室内跑步', category: 'cardio', icon: '🏃', color: '#ff5a3c', met: 8.3 },
  { id: 'outdoor_run', name: '户外跑步', category: 'cardio', icon: '🏃‍♀️', color: '#ff5a3c', met: 8.6 },
  { id: 'pool_swim', name: '泳池游泳', category: 'cardio', icon: '🏊', color: '#22a06b', met: 6.0 },
  { id: 'open_swim', name: '开放水域游泳', category: 'cardio', icon: '🌊', color: '#22a06b', met: 7.0 },
  { id: 'cycling', name: '骑行', category: 'cardio', icon: '🚴', color: '#6c5ce7', met: 7.5 },
  { id: 'indoor_bike', name: '室内单车', category: 'cardio', icon: '🚲', color: '#6c5ce7', met: 7.0 },
  { id: 'elliptical', name: '椭圆机', category: 'cardio', icon: '🏋️', color: '#f0a81e', met: 5.0 },
  { id: 'rowing', name: '划船机', category: 'cardio', icon: '🚣', color: '#2fb7a8', met: 7.0 },
  { id: 'jump_rope', name: '跳绳', category: 'cardio', icon: '🪢', color: '#f0a81e', met: 11.0 },
  { id: 'stairs', name: '爬楼梯', category: 'cardio', icon: '🪜', color: '#ff5a3c', met: 8.0 },
  { id: 'aerobics', name: '有氧操', category: 'cardio', icon: '💃', color: '#eb7edb', met: 6.5 },
  { id: 'dance', name: '舞蹈', category: 'cardio', icon: '🕺', color: '#eb7edb', met: 5.5 },
  { id: 'hiit', name: 'HIIT', category: 'cardio', icon: '⚡', color: '#ff5a3c', met: 9.0 },

  // ── 健身房 ──
  { id: 'strength', name: '力量训练', category: 'gym', icon: '🏋️‍♂️', color: '#6c5ce7', met: 5.0 },
  { id: 'free_weight', name: '自由重量', category: 'gym', icon: '🏋️', color: '#6c5ce7', met: 5.0 },
  { id: 'machine', name: '器械训练', category: 'gym', icon: '🛠️', color: '#2fb7a8', met: 4.5 },
  { id: 'kettlebell', name: '壶铃', category: 'gym', icon: '🔔', color: '#f0a81e', met: 8.0 },
  { id: 'barbell', name: '杠铃训练', category: 'gym', icon: '🏋️‍♀️', color: '#6c5ce7', met: 5.5 },
  { id: 'pilates', name: '普拉提', category: 'gym', icon: '🧘‍♀️', color: '#eb7edb', met: 3.0 },
  { id: 'yoga', name: '瑜伽', category: 'gym', icon: '🧘', color: '#c58dfa', met: 2.8 },
  { id: 'functional', name: '功能性训练', category: 'gym', icon: '🤸', color: '#22a06b', met: 6.0 },
  { id: 'boxing_gym', name: '拳击训练', category: 'gym', icon: '🥊', color: '#ff5a3c', met: 9.0 },

  // ── 户外 ──
  { id: 'hiking', name: '徒步', category: 'outdoor', icon: '🥾', color: '#22a06b', met: 6.0 },
  { id: 'climbing', name: '攀岩', category: 'outdoor', icon: '🧗', color: '#f0a81e', met: 8.0 },
  { id: 'ski', name: '滑雪', category: 'outdoor', icon: '🎿', color: '#2f80ed', met: 7.0 },
  { id: 'snowboard', name: '单板滑雪', category: 'outdoor', icon: '🏂', color: '#2f80ed', met: 7.0 },
  { id: 'surf', name: '冲浪', category: 'outdoor', icon: '🏄', color: '#2fb7a8', met: 6.0 },
  { id: 'basketball', name: '篮球', category: 'outdoor', icon: '🏀', color: '#f0a81e', met: 8.0 },
  { id: 'football', name: '足球', category: 'outdoor', icon: '⚽', color: '#22a06b', met: 8.0 },
  { id: 'tennis', name: '网球', category: 'outdoor', icon: '🎾', color: '#48d040', met: 7.3 },
  { id: 'badminton', name: '羽毛球', category: 'outdoor', icon: '🏸', color: '#6c5ce7', met: 7.0 },
  { id: 'volleyball', name: '排球', category: 'outdoor', icon: '🏐', color: '#eb7edb', met: 6.0 },
  { id: 'table_tennis', name: '乒乓球', category: 'outdoor', icon: '🏓', color: '#ff5a3c', met: 5.5 },
  { id: 'golf', name: '高尔夫', category: 'outdoor', icon: '⛳', color: '#48d040', met: 4.8 },
  { id: 'frisbee', name: '飞盘', category: 'outdoor', icon: '🥏', color: '#2fb7a8', met: 6.0 },

  // ── 其他 ──
  { id: 'stretch', name: '拉伸', category: 'other', icon: '🤍', color: '#8a8f98', met: 2.3 },
  { id: 'foam_roll', name: '泡沫轴放松', category: 'other', icon: '🧻', color: '#8a8f98', met: 2.0 },
  { id: 'meditation', name: '冥想', category: 'other', icon: '🕯️', color: '#8a8f98', met: 1.3 },
  { id: 'housework', name: '家务', category: 'other', icon: '🧹', color: '#8a8f98', met: 3.0 }
];

export function findType(id: string): ActivityType | undefined {
  return ACTIVITY_TYPES.find((t) => t.id === id);
}

/** 没填热量时用 MET 估：kcal = MET × 3.5 × 体重kg / 200 × 分钟 */
export function estimateKcal(met: number, weightKg: number, minutes: number): number {
  return Math.round((met * 3.5 * weightKg) / 200 * minutes);
}
