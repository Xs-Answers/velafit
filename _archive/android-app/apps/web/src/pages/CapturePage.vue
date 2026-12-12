<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { api, type AgentResponse, type Food, type LabelParse, type SearchHit } from '../api/client.ts';
import { useAppStore } from '../stores/app.ts';

const route = useRoute();
const router = useRouter();
const store = useAppStore();

type TabKey = 'search' | 'barcode' | 'label' | 'agent';
const tabs: Array<{ key: TabKey; label: string }> = [
  { key: 'search', label: '搜索' },
  { key: 'barcode', label: '扫码' },
  { key: 'label', label: '营养表' },
  { key: 'agent', label: '语音' }
];

const tab = ref<TabKey>(((route.query.tab as TabKey) ?? 'search') as TabKey);
const meal = ref('lunch');
const meals = [
  { key: 'breakfast', label: '早餐' },
  { key: 'lunch', label: '午餐' },
  { key: 'dinner', label: '晚餐' },
  { key: 'snack', label: '加餐' },
  { key: 'supper', label: '夜宵' }
];

const busy = ref(false);
const error = ref('');
const toast = ref('');

// 搜索
const query = ref('');
const hits = ref<SearchHit[]>([]);
const selected = ref<Food | null>(null);
const grams = ref(100);

// 条码
const code = ref('');
const barcodeResult = ref<{ found: boolean; food?: Food; provider?: string; reason?: string; warnings?: string[] } | null>(null);

// 营养表
const SAMPLE_LABEL = `营养成分表
项目 每100克 NRV%
能量 577kJ 7%
蛋白质 6.0g 10%
脂肪 3.2g 5%
—饱和脂肪 1.1g 6%
碳水化合物 20.0g 7%
—糖 5.0g
膳食纤维 2.1g 8%
钠 400mg 20%`;
const labelText = ref(SAMPLE_LABEL);
const labelName = ref('全麦吐司');
const parsed = ref<LabelParse | null>(null);

// 语音 Agent
const transcript = ref('');
const agentResult = ref<AgentResponse | null>(null);
const listening = ref(false);
const micSupported = ref(false);
let recognition: any = null;

const selectedKcal = computed(() => {
  if (!selected.value?.kcal) return 0;
  return Math.round((selected.value.kcal * grams.value) / 100);
});

onMounted(() => {
  micSupported.value = typeof window !== 'undefined' && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window);
});

function flash(msg: string) {
  toast.value = msg;
  window.setTimeout(() => (toast.value = ''), 2200);
}

async function search() {
  error.value = '';
  if (query.value.trim().length === 0) return;
  busy.value = true;
  try {
    const r = await api.searchFoods(query.value);
    hits.value = r.items;
    selected.value = null;
    if (r.items.length === 0) error.value = '没找到，换个说法试试（例如「鸡胸肉」而不是「鸡胸」）';
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

function pick(food: SearchHit) {
  selected.value = food;
  grams.value = food.serving_g ?? 100;
}

async function addSelected() {
  if (!selected.value) return;
  busy.value = true;
  error.value = '';
  try {
    await api.addEntry({
      date: store.date,
      meal: meal.value,
      foodId: selected.value.id,
      grams: grams.value,
      quantityLabel: `${grams.value}g`,
      source: tab.value === 'barcode' ? 'barcode' : 'search'
    });
    await store.reloadDay();
    flash(`已记入${meals.find((m) => m.key === meal.value)?.label}`);
    selected.value = null;
    hits.value = [];
    barcodeResult.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

async function lookup() {
  error.value = '';
  barcodeResult.value = null;
  busy.value = true;
  try {
    const r = await api.lookupBarcode(code.value.trim());
    barcodeResult.value = r;
    if (r.found && r.food) {
      selected.value = r.food;
      grams.value = r.food.serving_g ?? 100;
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

async function parseLabel() {
  error.value = '';
  parsed.value = null;
  busy.value = true;
  try {
    parsed.value = await api.parseLabel(labelText.value);
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

async function saveAndLog() {
  if (!parsed.value) return;
  busy.value = true;
  error.value = '';
  try {
    const saved = await api.saveLabel({ text: labelText.value, name: labelName.value.trim() || '自定义食物' });
    await api.addEntry({
      date: store.date,
      meal: meal.value,
      foodId: saved.foodId,
      grams: grams.value,
      quantityLabel: `${grams.value}g`,
      source: 'label'
    });
    await store.reloadDay();
    flash('已保存为自定义食物并记入当日');
    parsed.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

async function runAgent(commit: boolean) {
  error.value = '';
  if (transcript.value.trim().length < 2) {
    error.value = '先说一句话，例如「中午一碗米饭和一份鸡胸肉」';
    return;
  }
  busy.value = true;
  try {
    agentResult.value = await api.agentLog({ text: transcript.value, commit, date: store.date, meal: meal.value });
    if (commit && agentResult.value.committed) {
      await store.reloadDay();
      flash('已按解析结果入账');
      agentResult.value = null;
      transcript.value = '';
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

function startVoice() {
  const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  if (!Ctor) {
    error.value = '这个浏览器不支持语音识别，可以直接打字';
    return;
  }
  recognition = new Ctor();
  recognition.lang = 'zh-CN';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.onresult = (event: any) => {
    const text = Array.from(event.results)
      .map((r: any) => r[0].transcript)
      .join('');
    transcript.value = text;
  };
  recognition.onend = () => (listening.value = false);
  recognition.onerror = () => {
    listening.value = false;
    error.value = '语音识别失败，可以直接打字';
  };
  listening.value = true;
  recognition.start();
}

function stopVoice() {
  recognition?.stop();
  listening.value = false;
}
</script>

<template>
  <div class="page">
    <TopBar title="记点吃的" :subtitle="`${store.date} · 目标 ${store.day?.goals.kcal ?? 2000} kcal`" back />

    <div class="tabs" role="tablist">
      <button
        v-for="t in tabs"
        :key="t.key"
        class="tab"
        :class="{ 'tab--on': tab === t.key }"
        type="button"
        role="tab"
        :aria-selected="tab === t.key"
        @click="tab = t.key"
      >
        {{ t.label }}
      </button>
    </div>

    <div class="meals">
      <button
        v-for="m in meals"
        :key="m.key"
        class="chip"
        :class="{ 'chip--on': meal === m.key }"
        type="button"
        @click="meal = m.key"
      >
        {{ m.label }}
      </button>
    </div>

    <p v-if="error" class="banner">{{ error }}</p>
    <p v-if="toast" class="banner banner--ok">{{ toast }}</p>

    <!-- 搜索 -->
    <section v-if="tab === 'search'" class="stack">
      <div class="searchbar">
        <input v-model="query" class="input" placeholder="鸡胸肉 / 米饭 / 西兰花" @keyup.enter="search" />
        <button class="btn btn--sm" type="button" :disabled="busy" @click="search">搜索</button>
      </div>

      <div v-if="hits.length" class="card list">
        <button v-for="hit in hits" :key="hit.id" class="hit" type="button" @click="pick(hit)">
          <span class="hit-name">{{ hit.name_zh }}</span>
          <span class="hit-meta caption">{{ hit.brand ? hit.brand + ' · ' : '' }}{{ hit.source_id }} · {{ hit.match }}</span>
          <span class="hit-kcal num">{{ hit.kcal ?? '—' }}</span>
        </button>
      </div>

      <div v-if="selected" class="card">
        <div class="row row--between">
          <strong>{{ selected.name_zh }}</strong>
          <span class="caption">{{ selected.kcal }} kcal / 100g</span>
        </div>
        <div class="field">
          <label>吃了多少（克）</label>
          <input v-model.number="grams" class="input num" type="number" min="1" max="2000" inputmode="numeric" />
        </div>
        <div class="row row--between">
          <span class="caption">合计</span>
          <strong class="num">{{ selectedKcal }} kcal</strong>
        </div>
        <button class="btn btn--block" type="button" :disabled="busy" @click="addSelected">记入{{ meals.find((m) => m.key === meal)?.label }}</button>
      </div>
    </section>

    <!-- 扫码 -->
    <section v-else-if="tab === 'barcode'" class="stack">
      <div class="card">
        <div class="field">
          <label>商品条码（EAN-13 / UPC-A）</label>
          <input v-model="code" class="input num" placeholder="3017620422003" inputmode="numeric" @keyup.enter="lookup" />
        </div>
        <p class="caption">先查本地库，没有再查 Open Food Facts，查到后会缓存到本地，下次离线也能扫。</p>
        <button class="btn btn--block" type="button" :disabled="busy || code.trim().length < 8" @click="lookup">查询</button>
      </div>

      <div v-if="barcodeResult" class="card">
        <template v-if="barcodeResult.found && barcodeResult.food">
          <div class="row row--between">
            <strong>{{ barcodeResult.food.name_zh }}</strong>
            <span class="chip chip--accent">{{ barcodeResult.provider }}</span>
          </div>
          <p class="caption">{{ barcodeResult.food.brand ?? '' }} · 能量依据 {{ barcodeResult.food.energy_basis }}</p>
          <div class="grid4">
            <div><span class="caption">热量</span><b class="num">{{ barcodeResult.food.kcal }}</b></div>
            <div><span class="caption">蛋白</span><b class="num">{{ barcodeResult.food.protein_g ?? '—' }}</b></div>
            <div><span class="caption">脂肪</span><b class="num">{{ barcodeResult.food.fat_g ?? '—' }}</b></div>
            <div><span class="caption">碳水</span><b class="num">{{ barcodeResult.food.carb_g ?? '—' }}</b></div>
          </div>
          <p v-for="w in barcodeResult.warnings ?? []" :key="w" class="warn">{{ w }}</p>
          <div class="field">
            <label>吃了多少（克）</label>
            <input v-model.number="grams" class="input num" type="number" min="1" max="2000" inputmode="numeric" />
          </div>
          <button class="btn btn--block" type="button" :disabled="busy" @click="addSelected">
            记入（{{ Math.round(((barcodeResult.food.kcal ?? 0) * grams) / 100) }} kcal）
          </button>
        </template>
        <template v-else>
          <strong>没查到</strong>
          <p class="caption">{{ barcodeResult.reason }}</p>
          <button class="btn btn--ghost btn--block" type="button" @click="tab = 'label'">用营养表录入一次</button>
        </template>
      </div>
    </section>

    <!-- 营养表 -->
    <section v-else-if="tab === 'label'" class="stack">
      <div class="card">
        <div class="field">
          <label>营养成分表文字（OCR 或手抄）</label>
          <textarea v-model="labelText" class="textarea" rows="9" />
        </div>
        <div class="row">
          <button class="btn" type="button" :disabled="busy" @click="parseLabel">解析</button>
          <button class="btn btn--ghost" type="button" @click="labelText = SAMPLE_LABEL">填入示例</button>
        </div>
      </div>

      <div v-if="parsed" class="card">
        <div class="row row--between">
          <strong>每 100g 结果</strong>
          <span class="chip" :class="parsed.confidence >= 0.9 ? 'chip--accent' : 'chip--warn'">
            置信度 {{ Math.round(parsed.confidence * 100) }}%
          </span>
        </div>
        <p class="caption">
          基准 {{ parsed.basis }}{{ parsed.basisAmount ? ` · ${parsed.basisAmount}${parsed.basis.includes('ml') ? 'ml' : 'g'}` : '' }} ·
          能量依据 {{ parsed.energyBasis }}
        </p>
        <div class="grid4">
          <div><span class="caption">热量</span><b class="num">{{ parsed.per100.kcal ?? '—' }}</b></div>
          <div><span class="caption">蛋白</span><b class="num">{{ parsed.per100.protein_g ?? '—' }}</b></div>
          <div><span class="caption">脂肪</span><b class="num">{{ parsed.per100.fat_g ?? '—' }}</b></div>
          <div><span class="caption">碳水</span><b class="num">{{ parsed.per100.carb_g ?? '—' }}</b></div>
          <div><span class="caption">纤维</span><b class="num">{{ parsed.per100.fiber_g ?? '—' }}</b></div>
          <div><span class="caption">糖</span><b class="num">{{ parsed.per100.sugar_g ?? '—' }}</b></div>
          <div><span class="caption">钠</span><b class="num">{{ parsed.per100.sodium_mg ?? '—' }}</b></div>
          <div><span class="caption">盐</span><b class="num">{{ parsed.per100.salt_g ?? '—' }}</b></div>
        </div>
        <p v-for="w in parsed.warnings" :key="w" class="warn">{{ w }}</p>
        <div class="field">
          <label>给它起个名字</label>
          <input v-model="labelName" class="input" placeholder="全麦吐司" />
        </div>
        <div class="field">
          <label>吃了多少（克）</label>
          <input v-model.number="grams" class="input num" type="number" min="1" max="2000" inputmode="numeric" />
        </div>
        <button class="btn btn--block" type="button" :disabled="busy" @click="saveAndLog">保存并记入当日</button>
      </div>
    </section>

    <!-- 语音 / Agent -->
    <section v-else class="stack">
      <div class="card">
        <div class="row row--between">
          <strong>说一句话</strong>
          <span class="caption">{{ micSupported ? '点麦克风开始' : '当前浏览器不支持语音，直接打字' }}</span>
        </div>
        <textarea v-model="transcript" class="textarea" rows="3" placeholder="中午吃了一碗米饭和一份鸡胸肉" />
        <div class="row">
          <button
            v-if="micSupported"
            class="btn btn--ghost"
            type="button"
            @click="listening ? stopVoice() : startVoice()"
          >
            {{ listening ? '停止' : '🎙 说话' }}
          </button>
          <button class="btn" type="button" :disabled="busy" @click="runAgent(false)">解析</button>
        </div>
        <p class="caption">规则解析：数量单位、餐次、食物候选都来自本地库；配了 OPENAI_API_KEY 才会走 LLM 兜底。</p>
      </div>

      <div v-if="agentResult" class="card">
        <div class="row row--between">
          <strong>{{ agentResult.message }}</strong>
          <span class="chip" :class="agentResult.needsConfirm ? 'chip--warn' : 'chip--accent'">
            {{ agentResult.needsConfirm ? '需要确认' : '可直接入账' }}
          </span>
        </div>
        <div v-for="item in agentResult.items" :key="item.raw" class="item">
          <div class="row row--between">
            <span>{{ item.resolved ? item.foodName : item.query }}</span>
            <span class="num">{{ item.nutrition ? Math.round(item.nutrition.kcal) : '—' }} kcal</span>
          </div>
          <div class="caption">
            {{ item.quantityLabel }} · {{ item.grams }}g · 置信 {{ Math.round(item.confidence * 100) }}%
            <template v-if="item.match"> · {{ item.match }}</template>
          </div>
          <div v-if="item.note" class="caption warn">{{ item.note }}</div>
          <div v-if="item.alternatives.length" class="alts">
            <span class="caption">候选：</span>
            <span v-for="alt in item.alternatives" :key="alt.id" class="chip">{{ alt.name }} {{ alt.kcal }}</span>
          </div>
        </div>
        <button
          class="btn btn--block"
          type="button"
          :disabled="busy || agentResult.items.every((i) => !i.resolved)"
          @click="runAgent(true)"
        >
          确认入账
        </button>
      </div>
    </section>

    <p class="footnote caption">
      条码走 Open Food Facts（ODbL）；营养表解析按 GB 28050 的 1+4 结构与 17/37/17/8 能量系数校验。
    </p>
  </div>
</template>

<style scoped>
.tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  padding: 4px;
  border-radius: var(--r-md);
  background: var(--color-surface-2);
  margin-bottom: var(--sp-3);
}

.tab {
  min-height: 44px;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--color-text-2);
  font-size: var(--text-small);
  font-weight: 600;
}

.tab--on {
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: var(--shadow-1);
}

.meals {
  display: flex;
  gap: var(--sp-2);
  overflow-x: auto;
  padding-bottom: var(--sp-2);
  margin-bottom: var(--sp-2);
}

.searchbar {
  display: flex;
  gap: var(--sp-2);
  align-items: center;
}

.searchbar .input {
  flex: 1 1 auto;
}

.list {
  padding: var(--sp-2) var(--sp-4);
}

.hit {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px var(--sp-3);
  width: 100%;
  padding: var(--sp-3) 0;
  border: 0;
  border-top: 1px solid var(--color-line);
  background: none;
  text-align: left;
}

.hit:first-of-type {
  border-top: 0;
}

.hit-name {
  font-size: var(--text-body);
}

.hit-meta {
  grid-column: 1;
}

.hit-kcal {
  grid-row: 1 / span 2;
  grid-column: 2;
  align-self: center;
  font-size: var(--text-body);
}

.banner {
  margin: 0 0 var(--sp-3);
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--color-warn-weak);
  color: var(--color-warn);
  font-size: var(--text-small);
}

.banner--ok {
  background: var(--color-accent-weak);
  color: var(--color-accent);
}

.grid4 {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--sp-3);
  margin: var(--sp-3) 0;
}

.grid4 > div {
  display: grid;
  gap: 2px;
  padding: var(--sp-2);
  border-radius: var(--r-sm);
  background: var(--color-surface-2);
  text-align: center;
}

.grid4 b {
  font-size: var(--text-body);
}

.warn {
  margin: var(--sp-2) 0 0;
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-sm);
  background: var(--color-warn-weak);
  color: var(--color-warn);
  font-size: var(--text-caption);
  line-height: var(--lh-caption);
}

.item {
  padding: var(--sp-3) 0;
  border-top: 1px solid var(--color-line);
}

.alts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-top: var(--sp-2);
}

.footnote {
  margin: var(--sp-5) 0 0;
  text-align: center;
}
</style>
