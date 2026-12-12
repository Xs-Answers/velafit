<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { api, buildApiBase, getApiBase, setApiBase, type Me } from '../api/client.ts';

const router = useRouter();
const me = ref<Me | null>(null);
const sources = ref<Array<{ source_id: string; c: number }>>([]);
const turns = ref<any[]>([]);
const busy = ref(false);
const note = ref('');
const health = ref<Record<string, number>>({});

const apiBaseInput = ref(getApiBase() || buildApiBase());
const apiNote = ref('');
const apiTesting = ref(false);

const activityLabel: Record<string, string> = {
  inactive: '基本不活跃',
  light: '轻度活跃',
  moderate: '中度活跃',
  active: '高度活跃',
  very_active: '非常活跃'
};
const goalLabel: Record<string, string> = { lose: '减脂', gain: '增重', maintain: '维持', build_muscle: '增肌' };

const profile = computed(() => me.value?.profile);
const goals = computed(() => me.value?.goals);

async function load() {
  const [m, s, t, h] = await Promise.all([
    api.getMe(),
    fetch('/api/foods/stats').then((r) => r.json() as Promise<{ sources: Array<{ source_id: string; c: number }> }>),
    api.agentTurns(),
    api.health()
  ]);
  me.value = m;
  sources.value = s.sources;
  turns.value = t.turns;
  health.value = h.counts;
}

onMounted(load);

async function toggleDisplay() {
  if (!profile.value) return;
  await api.patchMe({ display_calories: profile.value.displayCalories === 1 ? 0 : 1 });
  await load();
}

async function toggleMode() {
  if (!profile.value) return;
  await api.patchMe({ home_mode: profile.value.homeMode === 'eaten' ? 'remaining' : 'eaten' });
  await load();
}

async function recompute() {
  busy.value = true;
  note.value = '';
  try {
    const r = await api.recomputeTargets();
    note.value = `已按档案重算：${r.calorieGoal} kcal · P${r.proteinG}/F${r.fatG}/C${r.carbG}（BMR ${r.bmr}，TDEE ${r.tdee}）`;
    await load();
  } catch (err) {
    note.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

/** 真机联调用：把 API 地址改成电脑在局域网里的地址（http://192.168.x.x:8787） */
function saveApiBase() {
  setApiBase(apiBaseInput.value);
  apiNote.value = apiBaseInput.value.trim()
    ? `已保存：${getApiBase()}（页面会重新拉数据）`
    : `已清空，回到打包时的地址：${buildApiBase() || '同源 /api'}`;
  void load();
}

async function testApi() {
  apiTesting.value = true;
  apiNote.value = '';
  const base = apiBaseInput.value.trim().replace(/\/$/, '') || buildApiBase();
  try {
    const res = await fetch(`${base}/api/health`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { version: string; counts: Record<string, number> };
    apiNote.value = `连通 ✓ v${json.version} · foods=${json.counts.foods} · exercises=${json.counts.exercises}`;
  } catch (err) {
    apiNote.value = `连不上 ${base}：${err instanceof Error ? err.message : String(err)}。手机和电脑要在同一 Wi-Fi，电脑防火墙放行 8787。`;
  } finally {
    apiTesting.value = false;
  }
}
</script>

<template>
  <div class="page">
    <TopBar title="我的" :subtitle="profile?.nickname ?? ''" />

    <section class="card">
      <div class="row row--between">
        <div>
          <div class="name">{{ profile?.nickname ?? '未命名' }}</div>
          <div class="caption">
            {{ profile?.gender === 'female' ? '女' : profile?.gender === 'male' ? '男' : '—' }} ·
            {{ profile?.heightCm ?? '—' }}cm · {{ profile?.weightKg ?? '—' }}kg ·
            {{ goalLabel[profile?.goalType ?? ''] ?? '—' }}
          </div>
        </div>
        <div class="avatar">{{ (profile?.nickname ?? 'Y').slice(0, 1) }}</div>
      </div>
      <div class="targets">
        <div><span class="caption">每日热量</span><b class="num">{{ goals?.kcal ?? '—' }}</b></div>
        <div><span class="caption">蛋白</span><b class="num">{{ goals?.protein_g ?? '—' }}g</b></div>
        <div><span class="caption">脂肪</span><b class="num">{{ goals?.fat_g ?? '—' }}g</b></div>
        <div><span class="caption">碳水</span><b class="num">{{ goals?.carb_g ?? '—' }}g</b></div>
      </div>
      <button class="btn btn--ghost btn--block" type="button" :disabled="busy" @click="recompute">按档案重算目标</button>
      <p v-if="note" class="caption note">{{ note }}</p>
    </section>

    <section class="card">
      <h2 class="card-title">显示</h2>
      <div class="setting">
        <div>
          <div>隐藏卡路里</div>
          <div class="caption">关闭后首页与详情页不显示热量，统计页仍保留</div>
        </div>
        <button class="switch" :class="{ 'switch--on': profile?.displayCalories === 0 }" type="button" @click="toggleDisplay">
          {{ profile?.displayCalories === 0 ? '开' : '关' }}
        </button>
      </div>
      <div class="setting">
        <div>
          <div>首页显示模式</div>
          <div class="caption">当前：{{ profile?.homeMode === 'eaten' ? '已吃' : '还可以吃' }}</div>
        </div>
        <button class="switch" :class="{ 'switch--on': profile?.homeMode === 'eaten' }" type="button" @click="toggleMode">
          {{ profile?.homeMode === 'eaten' ? '已吃' : '剩余' }}
        </button>
      </div>
    </section>

    <section class="card">
      <h2 class="card-title">快捷入口</h2>
      <div class="links">
        <button class="link" type="button" @click="router.push('/workout')">训练计划与记录</button>
        <button class="link" type="button" @click="router.push('/library')">动作库（<span class="num">{{ health.exercises ?? 0 }}</span> 个）</button>
        <button class="link" type="button" @click="router.push('/meals-calendar')">饮食日历</button>
        <button class="link" type="button" @click="router.push('/report')">AI 周报</button>
        <button class="link" type="button" @click="router.push('/stats')">统计</button>
      </div>
    </section>

    <section class="card vip" @click="router.push('/paywall')">
      <div class="vip-left">
        <span class="vip-badge">高级版</span>
        <b>解锁完整体验</b>
        <span class="caption">无限次 AI 识别 · 历史趋势 · 不限计划数 · 饮食日历与计划</span>
      </div>
      <span class="chev">›</span>
    </section>

    <section class="card">
      <h2 class="card-title">数据来源</h2>
      <div class="sources">
        <div v-for="s in sources" :key="s.source_id" class="source">
          <span>{{ s.source_id }}</span>
          <b class="num">{{ s.c }}</b>
        </div>
      </div>
      <p class="caption">
        自有食物库 + 中国食物成分表 + Open Food Facts（条码，ODbL）+ 用户录入的营养标签。动作库 {{ health.exercises ?? 0 }} 个，
        肌群 {{ health.muscles ?? 0 }} 个，器械 {{ health.equipments ?? 0 }} 种。
      </p>
    </section>

    <section class="card">
      <h2 class="card-title">Agent 最近交互</h2>
      <div v-if="turns.length === 0" class="caption">还没有记录。</div>
      <div v-for="t in turns" :key="t.id" class="turn">
        <div class="turn-text">{{ t.transcript }}</div>
        <div class="caption">
          {{ t.intent }} · {{ t.engine }} · {{ t.latency_ms }}ms · {{ t.committed ? '已入账' : '仅解析' }}
        </div>
      </div>
    </section>

    <section class="card">
      <h2 class="card-title">开发连接</h2>
      <div class="field">
        <label>API 地址（真机联调用）</label>
        <input v-model="apiBaseInput" class="input num" placeholder="http://10.0.0.2:8787" inputmode="url" />
      </div>
      <p class="caption">留空则用打包时的地址：{{ buildApiBase() || '同源 /api（开发服务器代理）' }}</p>
      <div class="row">
        <button class="btn btn--sm" type="button" @click="saveApiBase">保存并刷新</button>
        <button class="btn btn--ghost btn--sm" type="button" :disabled="apiTesting" @click="testApi">
          {{ apiTesting ? '测试中…' : '测试连接' }}
        </button>
      </div>
      <p v-if="apiNote" class="caption note">{{ apiNote }}</p>
    </section>

    <p class="caption version">Orea Health 0.1.0 · Vue3 + Vite + Capacitor + Fastify + SQLite</p>
  </div>
</template>

<style scoped>
.name {
  font-size: var(--text-h2);
  line-height: var(--lh-h2);
  font-weight: 700;
}

.avatar {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: var(--r-pill);
  background: var(--color-primary-weak);
  color: var(--color-primary);
  font-size: var(--text-h2);
  font-weight: 700;
}

.targets {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--sp-2);
  margin: var(--sp-4) 0;
}

.targets > div {
  display: grid;
  gap: 2px;
  padding: var(--sp-2);
  border-radius: var(--r-sm);
  background: var(--color-surface-2);
  text-align: center;
}

.setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-3) 0;
  border-top: 1px solid var(--color-line);
}

.switch {
  min-width: 72px;
  min-height: 44px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--color-surface-2);
  color: var(--color-text-2);
  font-size: var(--text-small);
  font-weight: 600;
}

.switch--on {
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.links {
  display: grid;
  gap: var(--sp-2);
  margin-top: var(--sp-2);
}

.link {
  min-height: var(--tap-min);
  padding: 0 var(--sp-3);
  border: 0;
  border-radius: var(--r-md);
  background: var(--color-surface-2);
  text-align: left;
  font-size: var(--text-body);
}

.sources {
  display: grid;
  gap: var(--sp-2);
  margin: var(--sp-2) 0 var(--sp-3);
}

.source {
  display: flex;
  justify-content: space-between;
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-sm);
  background: var(--color-surface-2);
  font-size: var(--text-small);
}

.turn {
  padding: var(--sp-3) 0;
  border-top: 1px solid var(--color-line);
}

.turn-text {
  font-size: var(--text-body);
}

.note {
  margin-top: var(--sp-2);
}

.version {
  text-align: center;
  margin-top: var(--sp-5);
}
.vip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  background: linear-gradient(135deg, #f3f5ff, #fbf7ff 70%, #f7f9ff);
  box-shadow: inset 0 0 0 1px rgba(107, 133, 248, 0.16);
  cursor: pointer;
}

.vip-left {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.vip-badge {
  font-size: 10px;
  font-weight: 700;
  color: var(--color-primary-deep);
  background: #fff;
  border-radius: var(--r-pill);
  padding: 2px 7px;
  width: fit-content;
  box-shadow: 0 2px 6px rgba(74, 99, 216, 0.12);
}

.vip-left b {
  font-size: var(--text-body);
  font-weight: 700;
}

.chev {
  color: var(--color-text-3);
}
</style>
