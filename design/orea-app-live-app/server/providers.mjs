/**
 * 多模态大模型适配层：两种线上形态 + 一个 mock。
 *   openai  —— OpenAI 兼容的 chat/completions（通义千问 DashScope 兼容模式、智谱 GLM、豆包、Moonshot、OpenAI 都走这个）
 *   gemini  —— Google generateContent（inlineData 传图）
 *   mock    —— 没配 key 时给假数据，前端流程照样能跑
 * 环境变量：AI_PROVIDER / AI_API_KEY / AI_BASE_URL / AI_MODEL
 */
const TIMEOUT = Number(process.env.AI_TIMEOUT_MS ?? 25000)

export const config = {
  provider: process.env.AI_PROVIDER ?? (process.env.GEMINI_API_KEY ? 'gemini' : 'mock'),
  model:
    process.env.AI_MODEL ??
    (process.env.AI_PROVIDER === 'gemini' || process.env.GEMINI_API_KEY
      ? 'gemini-2.0-flash'
      : 'qwen-vl-plus'),
  baseUrl:
    process.env.AI_BASE_URL ??
    (process.env.AI_PROVIDER === 'gemini' || process.env.GEMINI_API_KEY
      ? 'https://generativelanguage.googleapis.com/v1beta'
      : 'https://dashscope.aliyuncs.com/compatible-mode/v1'),
  apiKey: process.env.AI_API_KEY ?? process.env.GEMINI_API_KEY ?? ''
}

/** 每百万 token 美元价，仅用于估算用量；以各家官网为准 */
export const PRICES = {
  'gemini-2.0-flash': { in: 0.1, out: 0.4 },
  'gemini-2.5-flash': { in: 0.3, out: 2.5 },
  'qwen-vl-plus': { in: 0.21, out: 0.63 },
  'qwen-vl-max': { in: 0.83, out: 3.3 },
  'glm-4v-flash': { in: 0, out: 0 },
  'glm-4.5v': { in: 0.6, out: 1.8 },
  'gpt-4o-mini': { in: 0.15, out: 0.6 },
  'doubao-1.5-vision-pro': { in: 0.4, out: 1.2 },
  mock: { in: 0, out: 0 }
}

export function estimateCost(model, usage = {}) {
  const p = PRICES[model] ?? { in: 0, out: 0 }
  const inTok = usage.prompt_tokens ?? usage.promptTokenCount ?? 0
  const outTok = usage.completion_tokens ?? usage.candidatesTokenCount ?? 0
  return { tokensIn: inTok, tokensOut: outTok, usd: (inTok * p.in + outTok * p.out) / 1e6 }
}

const SYSTEM = `你是营养师，负责看食物照片并估算份量。只做两件事：认出foods、估克数。不要算热量。
严格输出 JSON，不要任何解释、不要 markdown 代码块：
{"dish":"整顿饭的中文描述","items":[{"name":"食物中文名","en":"英文名","portion_g":克数,"confidence":0到1}]}
规则：
- 只列画面里实际出现的食物，最多 6 项；看不清就不要猜，confidence 给低分。
- portion_g 按中式常见份量估：一碗米饭约 200g、一碗面约 500g、一份炒菜约 250g、一个鸡蛋约 50g、一杯牛奶约 250g。
- 有参照物（手掌、硬币、筷子）时按参照物换算。
- 复合菜（如红烧牛肉面）拆到能查营养的程度：面条 / 牛肉 / 汤 可拆可不拆，拆了更准。`

async function callOpenAI(imageDataUrl, note) {
  const body = {
    model: config.model,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: imageDataUrl
          ? [
              { type: 'text', text: note ? `补充说明：${note}` : '识别这张照片里的食物与份量。' },
              { type: 'image_url', image_url: { url: imageDataUrl } }
            ]
          : [{ type: 'text', text: `根据这段描述估算食物与份量：${note}` }]
      }
    ]
  }
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT)
  })
  if (!res.ok) throw new Error(`模型返回 ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const json = await res.json()
  return { text: json.choices?.[0]?.message?.content ?? '', usage: json.usage ?? {} }
}

async function callGemini(imageDataUrl, note) {
  const [meta, b64] = (imageDataUrl || ',,').split(',')
  const mime = imageDataUrl ? meta.slice(5, meta.indexOf(';')) : ''
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    contents: [
      {
        role: 'user',
        parts: imageDataUrl
          ? [
              { text: note ? `补充说明：${note}` : '识别这张照片里的食物与份量。' },
              { inlineData: { mimeType: mime, data: b64 } }
            ]
          : [{ text: `根据这段描述估算食物与份量：${note}` }]
      }
    ]
  }
  const res = await fetch(
    `${config.baseUrl}/models/${config.model}:generateContent?key=${config.apiKey}`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) }
  )
  if (!res.ok) throw new Error(`模型返回 ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const json = await res.json()
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  return { text, usage: json.usageMetadata ?? {} }
}

function mockResult(note) {
  return {
    text: JSON.stringify({
      dish: note || '红烧牛肉面 + 卤蛋',
      items: [
        { name: '牛肉面', en: 'braised beef noodles', portion_g: 480, confidence: 0.82 },
        { name: '卤蛋', en: 'braised egg', portion_g: 55, confidence: 0.76 }
      ]
    }),
    usage: { prompt_tokens: 1200, completion_tokens: 90 }
  }
}

export async function recognizeWith(imageDataUrl, note) {
  if (config.provider === 'mock' || !config.apiKey) return { ...mockResult(note), provider: 'mock' }
  if (config.provider === 'gemini') return { ...(await callGemini(imageDataUrl, note)), provider: 'gemini' }
  return { ...(await callOpenAI(imageDataUrl, note)), provider: 'openai' }
}
