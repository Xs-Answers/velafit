/**
 * 多模态大模型适配层 + 低置信度级联升级（Cascade Escalation）。
 *
 * 支持 4 种 Provider 模式：
 *   1. vertex —— Google Cloud Vertex AI Gemini REST（支持 `gs://` 零流量内网直读 + Cloud Run ADC 免 Key）
 *   2. gemini —— Gemini Developer API Key（inlineData 传图）
 *   3. openai —— OpenAI 兼容接口（通义千问 Qwen-VL、智谱 GLM、豆包、Moonshot、OpenAI）
 *   4. mock   —— 本地无 Key 模式：智能解析 note 文本并在 1,780 条 foods.json 中做真实营养匹配
 */
import { getGcpAccessToken, hasGcpCredentialsHint, resolveMediaInput } from './gcs.mjs'
import { buildSmartMockRecognition, parseModelJson, summarize, toItem } from './lib.mjs'

const TIMEOUT = Number(process.env.AI_TIMEOUT_MS ?? 25000)

function detectProvider() {
  const explicit = (process.env.AI_PROVIDER || '').trim().toLowerCase()
  if (explicit) return explicit
  if (process.env.GOOGLE_CLOUD_PROJECT && hasGcpCredentialsHint()) return 'vertex'
  if (process.env.GEMINI_API_KEY) return 'gemini'
  if (process.env.AI_API_KEY) return 'openai'
  return 'mock'
}

const resolvedProvider = detectProvider()
const isGoogleModel = resolvedProvider === 'vertex' || resolvedProvider === 'gemini'

export const config = {
  provider: resolvedProvider,
  vertexProject: (process.env.GOOGLE_CLOUD_PROJECT || '').trim(),
  vertexLocation: (process.env.VERTEX_LOCATION || 'global').trim(),
  model:
    process.env.AI_MODEL ||
    (isGoogleModel
      ? 'gemini-2.5-flash-lite'
      : resolvedProvider === 'openai'
        ? 'qwen-vl-plus'
        : 'mock'),
  escalateModel:
    process.env.AI_ESCALATE_MODEL ||
    (isGoogleModel
      ? 'gemini-2.5-flash'
      : resolvedProvider === 'openai'
        ? 'qwen-vl-max'
        : ''),
  agentModel:
    process.env.AI_AGENT_MODEL ||
    (isGoogleModel
      ? 'gemini-2.5-flash'
      : resolvedProvider === 'openai'
        ? process.env.AI_MODEL || 'qwen-plus'
        : 'velafit-rule-engine'),
  cascadeEnabled: process.env.AI_CASCADE_ENABLED !== 'false',
  cascadeConfidenceThreshold: Number(process.env.AI_CASCADE_THRESHOLD ?? 0.55),
  baseUrl: (
    process.env.AI_BASE_URL ||
    (resolvedProvider === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta'
      : 'https://dashscope.aliyuncs.com/compatible-mode/v1')
  ).replace(/\/$/, ''),
  apiKey: process.env.AI_API_KEY || process.env.GEMINI_API_KEY || ''
}

/** 每百万 token 美元参考价（用于单次识别成本统计） */
export const PRICES = {
  'gemini-2.5-flash-lite': { in: 0.1, out: 0.4 },
  'gemini-2.5-flash': { in: 0.3, out: 2.5 },
  'gemini-2.5-pro': { in: 1.25, out: 10.0 },
  'gemini-2.0-flash': { in: 0.1, out: 0.4 },
  'qwen-vl-plus': { in: 0.21, out: 0.63 },
  'qwen-vl-max': { in: 0.83, out: 3.3 },
  'glm-4v-flash': { in: 0, out: 0 },
  'glm-4.5v': { in: 0.6, out: 1.8 },
  'gpt-4o-mini': { in: 0.15, out: 0.6 },
  'doubao-1.5-vision-pro': { in: 0.4, out: 1.2 },
  mock: { in: 0, out: 0 }
}

export function estimateCost(model, usage = {}) {
  const p = PRICES[model] ?? { in: 0.15, out: 0.6 }
  const inTok = Number(usage.prompt_tokens ?? usage.promptTokenCount ?? 0)
  const outTok = Number(usage.completion_tokens ?? usage.candidatesTokenCount ?? 0)
  return {
    tokensIn: inTok,
    tokensOut: outTok,
    usd: Number(((inTok * p.in + outTok * p.out) / 1e6).toFixed(8))
  }
}

export function buildVertexEndpoint(model) {
  if (!config.vertexProject) {
    throw new Error('未配置 GOOGLE_CLOUD_PROJECT，无法调用 Vertex AI')
  }
  const loc = config.vertexLocation || 'global'
  const host =
    loc === 'global'
      ? 'https://aiplatform.googleapis.com'
      : `https://${loc}-aiplatform.googleapis.com`
  return `${host}/v1/projects/${encodeURIComponent(config.vertexProject)}/locations/${encodeURIComponent(loc)}/publishers/google/models/${encodeURIComponent(model)}:generateContent`
}

const SYSTEM_PROMPT = `你是 VelaFit 专业营养师，负责识别餐食照片或文字描述并估算食材克数。
严禁输出或计算热量（kcal）！你只做三件事：认出画面中所有食材（使用中国常见通用食物名，便于匹配标准食物成分表）、估算克数、给出画面位置框。
严格输出 JSON 对象，不要任何解释、不要 markdown 代码块：
{"dish":"整顿饭的中文描述","items":[{"name":"标准食物中文名","en":"英文名","portion_g":克数,"confidence":0到1,"box_2d":[ymin,xmin,ymax,xmax]}]}
规则：
- 只列实际出现的食物，最多 6 项；多菜盘请逐道拆出主菜/配菜/主食；看不清就降低 confidence。
- name 尽量使用通用基础食材或标准中餐名（如"鸡胸肉"、"西兰花"、"米饭"、"牛肉面"、"水煮蛋"、"三文鱼"），避免生僻网红店名。
- portion_g 按中式常见份量估：一碗米饭约 200g、一碗汤面约 480g、一份炒菜约 240g、一个鸡蛋约 55g、一杯牛奶/咖啡约 250g。
- box_2d 为食材在图片中的归一化边界框 [ymin, xmin, ymax, xmax]（范围 0..1000）；若无图片则省略 box_2d。`

const ESCALATE_EXTRA_HINT =
  '\n注意：上一轮快速识别存在低置信度或未命中标准食物库的名称。请仔细观察多菜盘细节，将复合菜拆解为基础标准食材名称（例如将花哨菜名拆为具体肉类+蔬菜+主食），并准确给出克数与置信度。'

async function callVertexGenerate({ media, note, model, extraHint = '' }) {
  const token = await getGcpAccessToken()
  const parts = []
  if (media.kind === 'gcs') {
    parts.push({ fileData: { fileUri: media.gcsUri, mimeType: media.mimeType || 'image/jpeg' } })
  } else if (media.kind === 'inline') {
    parts.push({ inlineData: { mimeType: media.mimeType, data: media.base64 } })
  }
  const promptText =
    media.kind !== 'none'
      ? (note ? `补充说明：${note}` : '识别画面中的所有食物、各自克数与位置。') + extraHint
      : `根据这段饮食描述拆分食物与克数：${note}${extraHint}`
  parts.push({ text: promptText })

  const body = {
    systemInstruction: { role: 'system', parts: [{ text: SYSTEM_PROMPT }] },
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    contents: [{ role: 'user', parts }]
  }

  const res = await fetch(buildVertexEndpoint(model), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT)
  })
  if (!res.ok) {
    throw new Error(`Vertex AI (${model}) 返回 ${res.status}: ${(await res.text()).slice(0, 320)}`)
  }
  const data = await res.json()
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  return { text, usage: data.usageMetadata ?? {} }
}

async function callGeminiDeveloper({ media, note, model, extraHint = '' }) {
  const parts = []
  if (media.kind === 'inline') {
    parts.push({ inlineData: { mimeType: media.mimeType, data: media.base64 } })
  }
  const promptText =
    media.kind !== 'none'
      ? (note ? `补充说明：${note}` : '识别这张照片里的所有食物与份量。') + extraHint
      : `根据这段描述估算食物与份量：${note}${extraHint}`
  parts.push({ text: promptText })

  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    contents: [{ role: 'user', parts }]
  }

  const url = `${config.baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT)
  })
  if (!res.ok) {
    throw new Error(`Gemini API (${model}) 返回 ${res.status}: ${(await res.text()).slice(0, 320)}`)
  }
  const data = await res.json()
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  return { text, usage: data.usageMetadata ?? {} }
}

async function callOpenAICompat({ media, note, model, extraHint = '' }) {
  const userText =
    media.kind !== 'none'
      ? (note ? `补充说明：${note}` : '识别这张照片里的所有食物与份量。') + extraHint
      : `根据这段描述估算食物与份量：${note}${extraHint}`

  const content =
    media.kind === 'inline'
      ? [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: media.dataUrl } }
        ]
      : [{ type: 'text', text: userText }]

  const body = {
    model,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content }
    ]
  }

  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT)
  })
  if (!res.ok) {
    throw new Error(`OpenAI 兼容模型 (${model}) 返回 ${res.status}: ${(await res.text()).slice(0, 320)}`)
  }
  const data = await res.json()
  return {
    text: data.choices?.[0]?.message?.content ?? '',
    usage: data.usage ?? {}
  }
}

function callMockProvider(note) {
  const payload = buildSmartMockRecognition(note)
  return {
    text: JSON.stringify(payload),
    usage: { prompt_tokens: 0, completion_tokens: 0 }
  }
}

function isLiveProviderReady() {
  if (config.provider === 'mock') return false
  if (config.provider === 'vertex') return Boolean(config.vertexProject)
  return Boolean(config.apiKey)
}

async function invokeModelOnce({ media, note, model, extraHint = '' }) {
  if (!isLiveProviderReady()) {
    return { ...callMockProvider(note), provider: 'mock', model: 'mock' }
  }
  if (config.provider === 'vertex') {
    const out = await callVertexGenerate({ media, note, model, extraHint })
    return { ...out, provider: 'vertex', model }
  }
  if (config.provider === 'gemini') {
    const out = await callGeminiDeveloper({ media, note, model, extraHint })
    return { ...out, provider: 'gemini', model }
  }
  const out = await callOpenAICompat({ media, note, model, extraHint })
  return { ...out, provider: 'openai', model }
}

function evaluateParsedItems(text) {
  const parsed = parseModelJson(text)
  const rawList = Array.isArray(parsed.items) ? parsed.items.slice(0, 6) : []
  const items = rawList.map((raw, idx) => toItem(raw, idx, rawList.length))
  const unmatched = items.filter((i) => !i.matched).map((i) => i.name)
  const lowConfidence =
    items.length === 0 ||
    items.some((i) => i.confidence !== null && i.confidence < config.cascadeConfidenceThreshold)
  return {
    dish: parsed.dish || items.map((i) => i.name).join(' + ') || '识别餐食',
    items,
    totals: summarize(items),
    unmatched,
    needsEscalation: lowConfidence || unmatched.length > 0
  }
}

/**
 * 兼容旧版单次识别签名，同时完整支持 `{ gcsUri, image, mimeType, note }` + 低置信度级联升级！
 */
export async function recognizeWithCascade({ gcsUri = '', image = '', mimeType = '', note = '' }) {
  const preferGcsDirect = config.provider === 'vertex' && isLiveProviderReady()
  const media = await resolveMediaInput({ gcsUri, image, mimeType, preferGcsDirect })

  const firstRun = await invokeModelOnce({
    media,
    note,
    model: config.model
  })
  const firstEval = evaluateParsedItems(firstRun.text)
  const firstCost = estimateCost(firstRun.model, firstRun.usage)

  const canEscalate =
    firstRun.provider !== 'mock' &&
    config.cascadeEnabled &&
    Boolean(config.escalateModel) &&
    config.escalateModel !== firstRun.model

  if (!firstEval.needsEscalation || !canEscalate) {
    return {
      provider: firstRun.provider,
      model: firstRun.model,
      escalated: false,
      dish: firstEval.dish,
      items: firstEval.items,
      totals: firstEval.totals,
      unmatched: firstEval.unmatched,
      cost: firstCost
    }
  }

  // 触发级联升级：置信度 < 0.55 或存在未命中食物库项 → 换强模型重跑
  console.log(
    `[cascade] 触发升级 ${firstRun.model} -> ${config.escalateModel} ` +
      `(unmatched=${firstEval.unmatched.length}, items=${firstEval.items.length})`
  )
  try {
    const secondRun = await invokeModelOnce({
      media,
      note,
      model: config.escalateModel,
      extraHint: ESCALATE_EXTRA_HINT
    })
    const secondEval = evaluateParsedItems(secondRun.text)
    const secondCost = estimateCost(secondRun.model, secondRun.usage)
    const combinedCost = {
      tokensIn: firstCost.tokensIn + secondCost.tokensIn,
      tokensOut: firstCost.tokensOut + secondCost.tokensOut,
      usd: Number((firstCost.usd + secondCost.usd).toFixed(8))
    }

    // 如果强模型有效命中更多，则采用强模型结果；否则保留更优一方但标记已升级
    const firstMatchedCount = firstEval.items.filter((i) => i.matched).length
    const secondMatchedCount = secondEval.items.filter((i) => i.matched).length
    const chosen = secondMatchedCount >= firstMatchedCount && secondEval.items.length > 0 ? secondEval : firstEval

    return {
      provider: secondRun.provider,
      model: secondRun.model,
      primaryModel: firstRun.model,
      escalated: true,
      dish: chosen.dish,
      items: chosen.items,
      totals: chosen.totals,
      unmatched: chosen.unmatched,
      cost: combinedCost
    }
  } catch (err) {
    console.warn('[cascade] 强模型升级调用异常，回退主模型结果:', err.message)
    return {
      provider: firstRun.provider,
      model: firstRun.model,
      escalated: false,
      dish: firstEval.dish,
      items: firstEval.items,
      totals: firstEval.totals,
      unmatched: firstEval.unmatched,
      cost: firstCost
    }
  }
}

export async function recognizeWith(imageDataUrl, note) {
  return recognizeWithCascade({ image: imageDataUrl, note })
}
