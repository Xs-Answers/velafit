/**
 * Rich 50+ illustrated food icon library (data-URL SVG stickers)
 * Solves the pain point where text-logged meals & ingredient lists all fall back to one default photo.
 */

type FoodIconRule = {
  keywords: string[]
  emoji: string
  bg1: string
  bg2: string
  ring: string
}

const FOOD_ICON_RULES: FoodIconRule[] = [
  { keywords: ['牛肉面', '拉面', '面条', '拌面', '米线', '螺蛳粉', '意面', '乌冬'], emoji: '🍜', bg1: '#fff3e0', bg2: '#ffe0b2', ring: '#fb8c00' },
  { keywords: ['米饭', '盖饭', '炒饭', '煲仔饭', '拌饭', '藜麦', '糙米'], emoji: '🍚', bg1: '#f8fafc', bg2: '#e2e8f0', ring: '#64748b' },
  { keywords: ['鸡胸', '鸡肉', '烤鸡', '炸鸡', '鸡腿', '鸡翅', '白切鸡'], emoji: '🍗', bg1: '#fef3c7', bg2: '#fde68a', ring: '#d97706' },
  { keywords: ['牛排', '牛肉', '肥牛', '酱牛肉', '羊肉', '猪肉', '五花肉'], emoji: '🥩', bg1: '#fee2e2', bg2: '#fecaca', ring: '#dc2626' },
  { keywords: ['三文鱼', '鱼', '鳕鱼', '金枪鱼', '鲈鱼', '虾', '大虾', '海鲜', '蟹'], emoji: '🍣', bg1: '#ffedd5', bg2: '#fed7aa', ring: '#ea580c' },
  { keywords: ['沙拉', '蔬菜', '西兰花', '生菜', '青菜', '轻食', '菠菜', '黄瓜'], emoji: '🥗', bg1: '#dcfce7', bg2: '#bbf7d0', ring: '#16a34a' },
  { keywords: ['鸡蛋', '水煮蛋', '煎蛋', '荷包蛋', '茶叶蛋', '蒸蛋'], emoji: '🍳', bg1: '#fef9c3', bg2: '#fef08a', ring: '#ca8a04' },
  { keywords: ['汉堡', '牛肉堡', '鸡腿堡'], emoji: '🍔', bg1: '#ffedd5', bg2: '#fed7aa', ring: '#c2410c' },
  { keywords: ['三明治', '吐司', '贝果', '帕尼尼'], emoji: '🥪', bg1: '#fef3c7', bg2: '#fde68a', ring: '#b45309' },
  { keywords: ['可颂', '牛角包', '面包', '欧包', '碱水结', '法棍'], emoji: '🥐', bg1: '#fef3c7', bg2: '#fcd34d', ring: '#b45309' },
  { keywords: ['披萨', 'pizza'], emoji: '🍕', bg1: '#fee2e2', bg2: '#fecaca', ring: '#ef4444' },
  { keywords: ['饺子', '水饺', '煎饺', '馄饨', '云吞', '包子', '小笼包', '烧麦'], emoji: '🥟', bg1: '#f5f5f4', bg2: '#e7e5e4', ring: '#78716c' },
  { keywords: ['火锅', '麻辣烫', '冒菜', '关东煮', '汤', '炖'], emoji: '🍲', bg1: '#fee2e2', bg2: '#fca5a5', ring: '#b91c1c' },
  { keywords: ['咖啡', '拿铁', '美式', '卡布奇诺', '摩卡', '生椰'], emoji: '☕', bg1: '#f5ebe0', bg2: '#e3d5ca', ring: '#7f5539' },
  { keywords: ['奶茶', '珍珠', '果茶', '抹茶', '波霸', '柠檬茶'], emoji: '🧋', bg1: '#fae8ff', bg2: '#f5d0fe', ring: '#a21caf' },
  { keywords: ['牛奶', '酸奶', '豆浆', '燕麦奶', '蛋白粉', '奶昔'], emoji: '🥛', bg1: '#e0f2fe', bg2: '#bae6fd', ring: '#0284c7' },
  { keywords: ['蛋糕', '甜品', '曲奇', '饼干', '提拉米苏', '布丁', '冰淇淋', '甜甜圈'], emoji: '🍰', bg1: '#fce7f3', bg2: '#fbcfe8', ring: '#db2777' },
  { keywords: ['苹果', '香蕉', '草莓', '蓝莓', '西瓜', '橙子', '橘子', '葡萄', '芒果', '水果', '圣女果'], emoji: '🍓', bg1: '#ffe4e6', bg2: '#fecdd3', ring: '#e11d48' },
  { keywords: ['牛油果', '鳄梨'], emoji: '🥑', bg1: '#ecfccb', bg2: '#d9f99d', ring: '#65a30d' },
  { keywords: ['玉米', '红薯', '紫薯', '土豆', '南瓜', '山药', '粗粮'], emoji: '🍠', bg1: '#f3e8ff', bg2: '#e9d5ff', ring: '#9333ea' },
  { keywords: ['坚果', '核桃', '杏仁', '巴旦木', '花生'], emoji: '🥜', bg1: '#fef3c7', bg2: '#fde68a', ring: '#92400e' },
  { keywords: ['便当', '套餐', '工作餐', '盒饭'], emoji: '🍱', bg1: '#e0e7ff', bg2: '#c7d2fe', ring: '#4f46e5' }
]

const iconCache = new Map<string, string>()

/**
 * Returns a crisp Nosh-style illustrated SVG data URL for any food name.
 */
export function resolveIllustratedFoodIcon(name: string): string {
  const key = (name || '美食').trim()
  const cached = iconCache.get(key)
  if (cached) return cached

  const lower = key.toLowerCase()
  const rule =
    FOOD_ICON_RULES.find((r) => r.keywords.some((kw) => lower.includes(kw))) ?? {
      emoji: '🍽️',
      bg1: '#eef2ff',
      bg2: '#e0e7ff',
      ring: '#6366f1'
    }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${rule.bg1}"/><stop offset="100%" stop-color="${rule.bg2}"/></linearGradient></defs><circle cx="80" cy="80" r="74" fill="url(#g)" stroke="${rule.ring}" stroke-opacity="0.28" stroke-width="5"/><circle cx="80" cy="80" r="65" fill="none" stroke="#ffffff" stroke-width="3" stroke-dasharray="6 5" stroke-opacity="0.85"/><text x="80" y="99" text-anchor="middle" font-size="68">${rule.emoji}</text></svg>`
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  iconCache.set(key, url)
  return url
}

/**
 * Estimates dietary fiber (g) when backend/DB does not explicitly provide it.
 */
export function estimateDietaryFiber(name: string, carbG: number): number {
  const lower = (name || '').toLowerCase()
  if (/沙拉|西兰花|蔬菜|青菜|菠菜|藜麦|燕麦|红薯|玉米|牛油果|苹果|蓝莓|全麦|糙米/.test(lower)) {
    return Math.max(2.5, Math.round(carbG * 0.18 * 10) / 10)
  }
  if (/米饭|面|面包|汉堡|包子|饺子|土豆/.test(lower)) {
    return Math.max(0.8, Math.round(carbG * 0.06 * 10) / 10)
  }
  return Math.round(carbG * 0.08 * 10) / 10
}
