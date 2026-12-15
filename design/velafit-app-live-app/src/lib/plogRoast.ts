import { getApiBase } from './api'
import type { MealItem, MealRoast, MealType, PlogStyle, RoastPersona } from './store'

export const PLOG_STYLES: { id: PlogStyle; label: string; desc: string }[] = [
  { id: 'nosh', label: '🎨 Nosh卡通', desc: '贴纸手账风' },
  { id: 'editorial', label: '杂志风', desc: '通透留白' },
  { id: 'polaroid', label: '拍立得', desc: '手写胶片感' },
  { id: 'film', label: '暖调胶片', desc: '暗房光晕' }
]

export const NOSH_STICKERS = ['✨', '🥑', '🍳', '🔥', '😋', '💪', '🍓', '🥗']

export const PLOG_MOOD_TAGS = [
  '#干净饮食',
  '#练后补给',
  '#碳水快乐',
  '#放纵一下',
  '#高蛋白自律',
  '#续命咖啡',
  '#轻食日常'
]

export const ROAST_PERSONAS: { id: RoastPersona; label: string; emoji: string; sub: string }[] = [
  { id: 'spicy', label: '毒舌锐评', emoji: '🔥', sub: '犀利扎心' },
  { id: 'coach', label: '硬核教练', emoji: '🏋️', sub: '营养拆解' },
  { id: 'gentle', label: '温柔夸夸', emoji: '🫧', sub: '情绪价值' }
]

export const QUICK_REBUTTALS = [
  '我刚练完大重量！',
  '其实我只吃了一半',
  '今天是欺骗餐日',
  '配菜我都没喝汤',
  '太饿了先活着再说'
]

function computeScoreAndBadge(
  totals: { kcal: number; carb: number; protein: number; fat: number },
  items: MealItem[]
): { score: number; badge: string; trait: 'high_protein' | 'high_fat' | 'high_carb' | 'light' | 'balanced' } {
  const kcal = Math.max(1, totals.kcal)
  const pPct = (totals.protein * 4) / kcal
  const fPct = (totals.fat * 9) / kcal
  const cPct = (totals.carb * 4) / kcal
  const names = items.map((i) => i.name).join(' ')

  if (/炸鸡|薯条|奶茶|蛋糕|烧烤|火锅|油条/.test(names) || (fPct > 0.42 && kcal > 550)) {
    const score = Math.max(4.8, Math.min(7.2, Number((7.2 - (kcal - 500) / 350).toFixed(1))))
    return { score, badge: '多巴胺核弹', trait: 'high_fat' }
  }
  if (pPct >= 0.3 && totals.protein >= 25) {
    const score = Math.min(9.6, Number((8.5 + Math.min(1.1, totals.protein / 45)).toFixed(1)))
    return { score, badge: '蛋白自律王', trait: 'high_protein' }
  }
  if (kcal < 260) {
    return { score: 7.4, badge: '仙女露水餐', trait: 'light' }
  }
  if (cPct >= 0.58 && totals.protein < 18) {
    return { score: 6.9, badge: '碳水快乐水', trait: 'high_carb' }
  }
  const score = Math.min(9.2, Math.max(7.6, Number((8.4 - Math.abs(kcal - 520) / 600).toFixed(1))))
  return { score, badge: '均衡模范生', trait: 'balanced' }
}

function buildLocalRoast(opts: {
  dish: string
  mealType: MealType
  items: MealItem[]
  totals: { kcal: number; carb: number; protein: number; fat: number }
  persona: RoastPersona
  variant: number
}): MealRoast {
  const { dish, mealType, items, totals, persona, variant } = opts
  const { score, badge, trait } = computeScoreAndBadge(totals, items)
  const topFood = items[0]?.name || dish || '这顿饭'
  const kcal = Math.round(totals.kcal)
  const pro = Math.round(totals.protein)
  const carb = Math.round(totals.carb)
  const fat = Math.round(totals.fat)

  const pools: Record<RoastPersona, Record<typeof trait, { text: string; tip: string }[]>> = {
    spicy: {
      high_protein: [
        {
          text: `「${topFood}」打头阵，${pro}g 蛋白质直接拉满，你这${mealType}自律得像明天就要上健美舞台。不过碳水才 ${carb}g，小心下午写 PPT 脑子转不动。`,
          tip: '蛋白质很稳，若今天有训练可补半份优质慢碳。'
        },
        {
          text: `${kcal} kcal 里塞进了 ${pro}g 蛋白，热量控制比我钱包还紧。Plog 拍得很有质感，就是味蕾可能正在角落默默申请加勺酱。`,
          tip: '搭配一点黑胡椒、柠檬汁或少量橄榄油，幸福感翻倍。'
        }
      ],
      high_fat: [
        {
          text: `这一顿 ${kcal} kcal、脂肪 ${fat}g，舌头在开演唱会，脂肪细胞在连夜盖别墅。好消息是 Plog 拍出来确实香，坏消息是跑步机已经在等你了。`,
          tip: '下一餐优先清蒸蛋白 + 深色绿叶菜，帮全天脂肪把关。'
        },
        {
          text: `「${dish}」看着就很有情绪价值，就是 ${fat}g 脂肪有点过于热情。吃完记得多喝水，假装这只是为今晚大重量存的燃料。`,
          tip: '可以只吃核心菜少蘸油汤，立省 100~180 kcal。'
        }
      ],
      high_carb: [
        {
          text: `碳水 ${carb}g 一骑绝尘，蛋白只有 ${pro}g，这顿${mealType}吃完 20 分钟后，你的眼皮大概率会自动开启省电模式。`,
          tip: '顺手加一颗水煮蛋或一杯无糖豆浆，血糖稳很多。'
        },
        {
          text: `纯纯的碳水快乐局！${kcal} kcal 里几乎全是「快乐燃料」，肌肉兄弟在旁边等蛋白质等得花都谢了。`,
          tip: '下次把主食减 1/4，换成掌心大小的瘦肉或鱼虾。'
        }
      ],
      light: [
        {
          text: `整顿才 ${kcal} kcal？这哪是${mealType}，这是给胃发了条「已读不回」。别等晚上十点饿到点宵夜再来找我算账。`,
          tip: '热量偏低，建议补一点优质蛋白或坚果避免夜间暴食。'
        },
        {
          text: `拍出来像极简杂志大片，热量也极简到只有 ${kcal} kcal。代谢率看了都想问你：今天是不是在修仙？`,
          tip: '正常减脂也建议单餐留足 350~500 kcal 才更可持续。'
        }
      ],
      balanced: [
        {
          text: `碳水 ${carb}g、蛋白 ${pro}g、脂肪 ${fat}g，这顿「${dish}」稳得让人找不到槽点——唯一能挑的刺就是：你居然真的乖乖拍照记录了。`,
          tip: '宏量比例在线，保持这个节奏全天预算很轻松。'
        },
        {
          text: `${kcal} kcal 拿捏得刚刚好，既没委屈嘴也没为难秤。这张食物 Plog 发朋友圈，点赞率应该比你训练打卡还高。`,
          tip: '餐后顺手补一杯 250ml 温水，饱腹感更持久。'
        }
      ]
    },
    coach: {
      high_protein: [
        {
          text: `【蛋白达标】本餐摄入 ${pro}g 蛋白、总计 ${kcal} kcal，蛋白供能占比优秀，非常适合力量训练日或减脂期保肌。`,
          tip: '若 2 小时内有高强度训练，可额外补充 30g 易消化碳水。'
        },
        {
          text: `以「${topFood}」为核心的干净配餐，脂肪仅 ${fat}g，合成代谢窗口利用得很高效。继续保持全天 1.6g/kg 蛋白目标。`,
          tip: '注意搭配深色蔬菜补足膳食纤维与钾镁微量元素。'
        }
      ],
      high_fat: [
        {
          text: `【脂肪偏高预警】本餐 ${kcal} kcal 中脂肪占 ${fat}g，单位热量密度较高。建议把这顿当成今日主要油脂来源，其余餐次走清淡路线。`,
          tip: '晚间可安排 25 分钟快走或 Zone 2 有氧平衡热量差。'
        },
        {
          text: `「${dish}」属于高能量密度餐次（${kcal} kcal）。不需要焦虑，调整好全天总热量与蛋白质底线一样能稳步推进目标。`,
          tip: '下一餐优先选择去皮鸡胸/鱼虾 + 清炒时蔬。'
        }
      ],
      high_carb: [
        {
          text: `【碳水主导】碳水 ${carb}g 供能充足，但蛋白仅 ${pro}g 偏低。作为练前充碳还可以，日常正餐建议提高蛋白质占比以延缓饥饿。`,
          tip: '加餐可补 1 份无糖希腊酸奶或 20g 蛋白粉拉平结构。'
        },
        {
          text: `本餐血糖负荷偏高（碳水 ${carb}g / 蛋白 ${pro}g）。建议先吃蔬菜和蛋白质，最后吃主食，可显著平缓餐后困倦。`,
          tip: '饭后散步 10~15 分钟能明显改善餐后血糖曲线。'
        }
      ],
      light: [
        {
          text: `【摄入偏低】当前仅 ${kcal} kcal，若作为正餐会拉大饥饿缺口、影响基础代谢与训练表现。`,
          tip: '建议补充 120g 优质蛋白 + 100g 复合碳水。'
        },
        {
          text: `轻食结构很干净，但总能量（${kcal} kcal）略显保守。记得看一眼全天蛋白缺口，别为了低卡牺牲肌肉量。`,
          tip: '可搭配一份鸡蛋或全麦面包补足基础能量。'
        }
      ],
      balanced: [
        {
          text: `【结构均衡】${kcal} kcal（碳 ${carb}g / 蛋 ${pro}g / 脂 ${fat}g），三大营养素分布合理，是很标准的可持续执行餐单。`,
          tip: '保持稳定饮水与规律作息，减脂塑形最看重这种日常复利。'
        },
        {
          text: `「${dish}」份量与营养配比都在线，既能支撑日常精力又不给预算添堵。已为你计入今日宏量进度。`,
          tip: '如果今天安排了力量课，练后记得把蛋白补齐。'
        }
      ]
    },
    gentle: {
      high_protein: [
        {
          text: `哇，这顿「${dish}」也太自律啦！${pro}g 满满蛋白质，热量才 ${kcal} kcal，认真照顾自己身体的样子真的超迷人✨`,
          tip: '别忘了多喝点水，奖励自己一个大大的肯定～'
        },
        {
          text: `配色和营养都满分的一顿${mealType}！你把「${topFood}」吃出了高级轻食店的感觉，今天也在悄悄变更好呀。`,
          tip: '如果觉得嘴淡，加点海盐黑胡椒会更香哦。'
        }
      ],
      high_fat: [
        {
          text: `忙碌的一天吃顿「${dish}」犒劳自己完全没问题！${kcal} kcal 里藏着满满幸福感，偶尔放纵也是坚持下去的秘诀呀💛`,
          tip: '开心吃完，下一餐吃得清爽一点就完全平衡啦。'
        },
        {
          text: `隔着屏幕都闻到香味了～虽然脂肪有 ${fat}g 稍微丰盛一点，但好心情也是健康很重要的一部分，慢慢享用吧！`,
          tip: '餐后散散步消消食，身体会觉得特别舒服。'
        }
      ],
      high_carb: [
        {
          text: `碳水带来的快乐谁能拒绝呢～这顿 ${kcal} kcal 暖呼呼的很治愈，如果手边有颗蛋或一杯牛奶配着吃就更完美啦。`,
          tip: '下一餐悄悄多添两口肉或豆腐，能量会更稳哦。'
        },
        {
          text: `记录每一顿「${dish}」都是爱自己的小仪式！碳水 ${carb}g 给你满满元气，记得慢慢吃细嚼慢咽呀。`,
          tip: '配一点小番茄或生菜，清爽解腻又加分。'
        }
      ],
      light: [
        {
          text: `这顿 ${kcal} kcal 很轻盈干净呢～不过也要记得吃饱哦，你值得被好好喂饱，不要让自己太饿啦🫧`,
          tip: '下午如果饿了，来一小把原味坚果或酸奶很棒。'
        },
        {
          text: `拍出来的食物 Plog 好温柔！虽然份量偏轻（${kcal} kcal），但每一口都很清爽，记得全天营养要跟上哦。`,
          tip: '下一顿可以稍微丰盛一点点，给身体充充电。'
        }
      ],
      balanced: [
        {
          text: `这顿「${dish}」配得太舒服啦！${kcal} kcal 碳蛋脂刚刚好，既满足了胃又照顾了目标，给你今天的小确幸打满分🌸`,
          tip: '继续保持这份松弛又规律的节奏就好～'
        },
        {
          text: `拍得好看又吃得均衡（蛋白 ${pro}g / 碳水 ${carb}g），认真吃饭的人运气都不会差，祝你今天元气满满！`,
          tip: '把这张食物 Plog 存下来，以后没灵感可以照着吃。'
        }
      ]
    }
  }

  const list = pools[persona][trait]
  const pick = list[Math.abs(variant) % list.length]
  return {
    persona,
    score,
    badge,
    text: pick.text,
    tip: pick.tip,
    pinned: true
  }
}

export async function generateFoodRoast(opts: {
  dish: string
  mealType: MealType
  items: MealItem[]
  totals: { kcal: number; carb: number; protein: number; fat: number }
  persona: RoastPersona
  variant?: number
}): Promise<MealRoast> {
  const local = buildLocalRoast({ ...opts, variant: opts.variant ?? 0 })

  // 1. 优先调用 FastAPI 的 /api/roast（支持 OpenAI/DeepSeek/通义千问/Gemini，且返回结构化 JSON）
  try {
    const res = await fetch(`${getApiBase()}/api/roast`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        dish: opts.dish,
        mealType: opts.mealType,
        items: opts.items.map((i) => ({ name: i.name, portion_g: i.portion_g, kcal: i.kcal })),
        totals: opts.totals,
        persona: opts.persona,
        variant: opts.variant ?? 0
      }),
      signal: AbortSignal.timeout(5500)
    })
    if (res.ok) {
      const data = await res.json()
      if (data.ok && typeof data.text === 'string' && data.text.trim().length > 6) {
        return {
          ...local,
          score: typeof data.score === 'number' ? Number(data.score.toFixed(1)) : local.score,
          badge: typeof data.badge === 'string' && data.badge.trim() ? data.badge.trim() : local.badge,
          text: data.text.trim().slice(0, 140),
          tip: typeof data.tip === 'string' && data.tip.trim() ? data.tip.trim() : local.tip
        }
      }
    }
  } catch {
    // FastAPI offline or no external LLM key -> fall back seamlessly
  }

  return local
}

export async function generateRoastCounterAsync(opts: {
  dish: string
  mealType: MealType
  items: MealItem[]
  userReply: string
  persona: RoastPersona
  totals: { kcal: number; carb: number; protein: number; fat: number }
}): Promise<string> {
  try {
    const res = await fetch(`${getApiBase()}/api/roast`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        dish: opts.dish,
        mealType: opts.mealType,
        items: opts.items.map((i) => ({ name: i.name, portion_g: i.portion_g, kcal: i.kcal })),
        totals: opts.totals,
        persona: opts.persona,
        userReply: opts.userReply
      }),
      signal: AbortSignal.timeout(5500)
    })
    if (res.ok) {
      const data = await res.json()
      if (data.ok && typeof data.aiCounter === 'string' && data.aiCounter.trim().length > 4) {
        return data.aiCounter.trim().slice(0, 140)
      }
    }
  } catch {
    // Fallback to local counter engine
  }
  return generateRoastCounter({
    userReply: opts.userReply,
    persona: opts.persona,
    totals: opts.totals
  })
}

export function generateRoastCounter(opts: {
  userReply: string
  persona: RoastPersona
  totals: { kcal: number; carb: number; protein: number; fat: number }
}): string {
  const r = opts.userReply.trim()
  const kcal = Math.round(opts.totals.kcal)

  if (/练|腿|背|胸|跑|撸铁|重量/.test(r)) {
    if (opts.persona === 'spicy') return `行行行，刚练完算你走绿色通道！这 ${kcal} kcal 特批划入「肌肉修复专项经费」，下次记得把训练记录也交上来。`
    if (opts.persona === 'coach') return `收到！力量训练后肌糖原和蛋白合成窗口开启，这 ${kcal} kcal 吸收效率很高，记得补足电解质与睡眠。`
    return `刚练完辛苦啦！那这顿完全是身体应得的奖励，快安心吃饱好好恢复～✨`
  }
  if (/一半|没吃完|剩|少吃|分/.test(r)) {
    if (opts.persona === 'spicy') return `那你倒是顺手点一下下方「0.5x 半份」改掉克数呀！嘴上说吃一半，账本可还记着全份 ${kcal} kcal 呢。`
    if (opts.persona === 'coach') return `好习惯！可以在下方一键点选「0.5x 半份」同步下调记录，让今日热量缺口更精准。`
    return `懂啦！你可以直接点下面的「0.5x 半份」按钮，瞬间帮你把热量也减半，超贴心～`
  }
  if (/欺骗|放纵|开心|奖励|聚餐/.test(r)) {
    if (opts.persona === 'spicy') return `好好好，今天我闭嘴，批你一张「合法放纵通行证」。不过明天秤上数字波动的时候别来找我哭哦。`
    if (opts.persona === 'coach') return `计划内的欺骗餐有助于提升瘦素和长期依从性。享受当下，明天恢复正常饮水和节奏即可。`
    return `偶尔的欺骗餐是生活的小烟火呀！开心吃完，完全不用有负罪感💛`
  }
  if (/汤|去皮|少油|没喝/.test(r)) {
    if (opts.persona === 'spicy') return `细节怪上线了属于是！少喝一口油汤确实能省不少隐形热量，我勉强给你多加 0.5 分自律分。`
    if (opts.persona === 'coach') return `控油意识很棒！你可以微调一下对应食材的克数，让估算更贴近实际摄入。`
    return `你也太细心了吧！避开多余油脂真的超加分，已经帮你记在心里啦～`
  }

  if (opts.persona === 'spicy') {
    return `听起来很有道理，但热量守恒定律并不吃这套～不过看在你这么诚实辩解的份上，这顿「${r}」我先记你一笔！`
  }
  if (opts.persona === 'coach') {
    return `了解你的场景（「${r}」）。如果实际摄入与识别有偏差，随时在下方滑块或替换食材里修正即可。`
  }
  return `哈哈听你的！「${r}」也是很真实的日常，吃得开心、记录轻松才是最重要的～`
}
