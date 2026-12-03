<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import EmptyState from '../components/EmptyState.vue';
import { api, type Exercise } from '../api/client.ts';
import { clearOverride, deleteLocal, listLocal, mediaUrlOf, overrideUrl, revoke, saveOverride, type LocalExercise } from '../lib/localExercises.ts';

const router = useRouter();

const query = ref('');
const bodyPart = ref('');
const difficulty = ref('');
const source = ref<'all' | 'orea' | 'gymvisual' | 'local'>('all');
const gender = ref<'male' | 'female' | 'other'>('other');
const items = ref<Exercise[]>([]);
const total = ref(0);
const parts = ref<Array<{ id: string; name: string; count: number }>>([]);
const sources = ref<Array<{ id: string; count: number }>>([]);
const loading = ref(false);

const localItems = ref<LocalExercise[]>([]);
const localThumbs = ref<Record<string, string>>({});
const detail = ref<any | null>(null);
const detailMedia = ref('');
const detailKind = ref<'image' | 'gif' | 'video' | null>(null);
const hasOverride = ref(false);

const partsLabel: Record<string, string> = {
  bp_chest: '胸', bp_back: '背', bp_legs: '腿', bp_glutes: '臀', bp_shoulders: '肩',
  bp_abs: '核心', bp_biceps: '二头', bp_triceps: '三头', bp_forearms: '前臂'
};
const diffLabel: Record<string, string> = { beginner: '新手', intermediate: '中级', advanced: '进阶' };

const sourceLabel = computed(() => {
  const map: Record<string, string> = { all: '全部', orea: '自有', gymvisual: '开源库', local: '我的' };
  return map[source.value] ?? '全部';
});

async function load() {
  loading.value = true;
  if (source.value === 'local') {
    items.value = [];
    total.value = localItems.value.length;
    loading.value = false;
    return;
  }
  const r = await api.getExercises({
    q: query.value || undefined,
    bodyPart: bodyPart.value || undefined,
    difficulty: difficulty.value || undefined,
    source: source.value === 'all' ? undefined : source.value,
    gender: gender.value,
    limit: 60
  });
  items.value = r.items;
  total.value = r.total;
  loading.value = false;
}

async function loadLocal() {
  localItems.value = listLocal();
  for (const it of localItems.value) {
    if (it.mediaId && !localThumbs.value[it.id]) {
      const url = await mediaUrlOf(it.mediaId);
      if (url) localThumbs.value[it.id] = url;
    }
  }
}

onMounted(async () => {
  const [t, me] = await Promise.all([api.getTaxonomy(), api.getMe()]);
  parts.value = t.bodyParts.filter((p) => p.count > 0);
  sources.value = t.sources;
  if (me.profile.gender === 'female' || me.profile.gender === 'male') gender.value = me.profile.gender;
  await loadLocal();
  await load();
});

function partsText(raw: string): string {
  return raw
    .split(';')
    .filter(Boolean)
    .map((id) => partsLabel[id] ?? id)
    .join('/');
}

async function openServer(ex: Exercise) {
  const d = await api.getExercise(ex.id, gender.value);
  detail.value = d;
  const own = await overrideUrl(d.id, gender.value);
  detailKind.value = own ? 'image' : null;
  detailMedia.value = own ?? d.gifUrl ?? d.imageUrl ?? '';
  hasOverride.value = Boolean(own);
}

/** 给服务端动作挂一份「我自己的示范素材」，按当前示范对象存 */
async function uploadOverride(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !detail.value) return;
  await saveOverride(detail.value.id, gender.value, file);
  revoke(hasOverride.value ? detailMedia.value : null);
  const url = await overrideUrl(detail.value.id, gender.value);
  detailMedia.value = url ?? '';
  detailKind.value = url ? 'image' : null;
  hasOverride.value = Boolean(url);
  input.value = '';
}

async function dropOverride() {
  if (!detail.value) return;
  await clearOverride(detail.value.id, gender.value);
  revoke(detailMedia.value);
  const d = await api.getExercise(detail.value.id, gender.value);
  detail.value = d;
  detailMedia.value = d.gifUrl ?? d.imageUrl ?? '';
  detailKind.value = null;
  hasOverride.value = false;
}

async function openLocal(it: LocalExercise) {
  const url = await mediaUrlOf(it.mediaId);
  detail.value = {
    id: it.id,
    name: it.nameZh || it.name,
    nameEn: it.name,
    source: 'local',
    difficulty: it.difficulty,
    trainingType: it.trainingType,
    bodyPartsLabel: partsLabel[it.bodyPart] ?? it.bodyPart,
    equipmentLabel: it.equipment,
    instructions: it.instructions,
    steps: null,
    mediaKind: it.mediaKind,
    attribution: '本机存储',
    isLocal: true
  };
  detailKind.value = it.mediaKind;
  detailMedia.value = url ?? '';
}

function closeDetail() {
  if (detail.value?.isLocal) revoke(detailMedia.value);
  detail.value = null;
  detailMedia.value = '';
}

async function removeLocal(id: string) {
  deleteLocal(id);
  revoke(localThumbs.value[id] ?? null);
  delete localThumbs.value[id];
  await loadLocal();
  await load();
  closeDetail();
}
</script>

<template>
  <div class="page">
    <TopBar title="动作库" :subtitle="`${total} 个动作 · ${sourceLabel}`" back>
      <template #right>
        <button class="btn btn--soft btn--sm" type="button" @click="router.push('/library/new')">＋ 添加动作</button>
      </template>
    </TopBar>

    <div class="searchbar">
      <input v-model="query" class="input" placeholder="深蹲 / squat / 卧推" @keyup.enter="load" />
      <button class="btn btn--sm" type="button" :disabled="loading" @click="load">搜索</button>
    </div>

    <div class="chips">
      <button class="chip" :class="{ 'chip--on': source === 'all' }" type="button" @click="source = 'all'; load()">全部</button>
      <button class="chip" :class="{ 'chip--on': source === 'orea' }" type="button" @click="source = 'orea'; load()">
        自有 {{ sources.find((s) => s.id === 'orea')?.count ?? 0 }}
      </button>
      <button class="chip" :class="{ 'chip--on': source === 'gymvisual' }" type="button" @click="source = 'gymvisual'; load()">
        开源库 {{ sources.find((s) => s.id === 'gymvisual')?.count ?? 0 }}
      </button>
      <button class="chip" :class="{ 'chip--on': source === 'local' }" type="button" @click="source = 'local'; load()">
        我的 {{ localItems.length }}
      </button>
    </div>

    <div class="chips">
      <span class="chip chip--label">示范对象</span>
      <button v-for="g in [{ k: 'female', t: '女' }, { k: 'male', t: '男' }, { k: 'other', t: '通用' }]" :key="g.k" class="chip" :class="{ 'chip--on': gender === g.k }" type="button" @click="gender = g.k as typeof gender; load()">{{ g.t }}</button>
    </div>

    <div class="chips">
      <button class="chip" :class="{ 'chip--on': bodyPart === '' }" type="button" @click="bodyPart = ''; load()">全部部位</button>
      <button
        v-for="p in parts"
        :key="p.id"
        class="chip"
        :class="{ 'chip--on': bodyPart === p.id }"
        type="button"
        @click="bodyPart = bodyPart === p.id ? '' : p.id; load()"
      >
        {{ partsLabel[p.id] ?? p.name }} {{ p.count }}
      </button>
    </div>
    <div class="chips">
      <button
        v-for="d in [{ k: '', t: '全部难度' }, { k: 'beginner', t: '新手' }, { k: 'intermediate', t: '中级' }, { k: 'advanced', t: '进阶' }]"
        :key="d.k"
        class="chip"
        :class="{ 'chip--on': difficulty === d.k }"
        type="button"
        @click="difficulty = d.k; load()"
      >
        {{ d.t }}
      </button>
    </div>

    <!-- 我的（本地） -->
    <section v-if="source === 'local' || (source === 'all' && localItems.length)" class="card list">
      <div class="group-title">{{ source === 'local' ? '我添加的动作（本机）' : '我添加的' }}</div>
      <button v-for="it in localItems" :key="it.id" class="hit" type="button" @click="openLocal(it)">
        <span class="thumb">
          <img v-if="localThumbs[it.id]" :src="localThumbs[it.id]" alt="" />
          <span v-else class="thumb-ph">本地</span>
        </span>
        <span class="hit-body">
          <span class="name">{{ it.nameZh || it.name }}</span>
          <span class="caption">{{ diffLabel[it.difficulty] }} · {{ partsLabel[it.bodyPart] ?? it.bodyPart }} · 本机存储</span>
        </span>
        <span class="chev">›</span>
      </button>
      <p v-if="localItems.length === 0" class="caption">还没有本地动作，点右上角「＋ 添加动作」，可以配图片 / GIF / 视频。</p>
    </section>

    <!-- 服务端动作 -->
    <div v-if="items.length === 0 && source !== 'local'" class="card">
      <EmptyState title="没有匹配的动作" subtitle="换个部位或关键词试试" />
    </div>

    <section v-if="items.length" class="card list">
      <button v-for="ex in items" :key="ex.id" class="hit" type="button" @click="openServer(ex)">
        <span class="thumb">
          <img v-if="ex.imageUrl" :src="ex.imageUrl" alt="" loading="lazy" />
          <span v-else class="thumb-ph">{{ ex.source === 'gymvisual' ? '开' : '自' }}</span>
        </span>
        <span class="hit-body">
          <span class="name">{{ ex.name }}</span>
          <span class="caption">
            {{ ex.source === 'gymvisual' ? '开源库' : '自有' }}
            <template v-if="ex.difficulty"> · {{ diffLabel[ex.difficulty] }}</template>
            <template v-if="ex.bodyParts"> · {{ partsText(ex.bodyParts) }}</template>
            <template v-if="ex.gifUrl"> · 动图</template>
          </span>
        </span>
        <span class="chev">›</span>
      </button>
    </section>

    <p class="caption credit">开源库素材：© Gym visual — gymvisual.com（180×180，按其条款使用）；动作数据 MIT。</p>

    <div v-if="detail" class="overlay" @click.self="closeDetail">
      <div class="sheet">
        <div class="row row--between">
          <strong>{{ detail.name }}</strong>
          <button class="close" type="button" @click="closeDetail">×</button>
        </div>
        <p class="caption">{{ detail.nameEn }}</p>

        <div class="media">
          <video v-if="detailKind === 'video'" :src="detailMedia" controls autoplay muted loop playsinline />
          <img v-else-if="detailMedia" :src="detailMedia" alt="示范" />
          <div v-else class="media-ph">没有素材</div>
        </div>
        <div class="tagrow">
          <span class="chip">{{ detail.source === 'gymvisual' ? '开源库' : detail.source === 'local' ? '本机存储' : '自有' }}</span>
          <span v-if="detail.difficulty" class="chip">{{ diffLabel[detail.difficulty] ?? detail.difficulty }}</span>
          <span v-if="detail.equipmentLabel || detail.equipmentZh" class="chip">{{ detail.equipmentZh ?? detail.equipmentLabel }}</span>
          <span v-if="detail.bodyPartsLabel" class="chip">{{ detail.bodyPartsLabel }}</span>
          <span v-if="detail.mediaKind" class="chip chip--accent">示范对象：{{ detail.mediaKind === 'female' ? '女' : detail.mediaKind === 'male' ? '男' : '通用' }}</span>
        </div>

        <p v-if="detail.instructions" class="caption instructions">{{ detail.instructions }}</p>
        <ol v-else-if="detail.steps" class="steps">
          <li v-for="(s, i) in detail.steps" :key="i">{{ s }}</li>
        </ol>
        <p v-if="detail.attribution" class="caption attr">素材：{{ detail.attribution }}</p>

        <div v-if="!detail.isLocal" class="override">
          <label class="btn btn--ghost btn--block">
            {{ hasOverride ? '换一份我的素材' : `用我的素材（示范对象：${gender === 'female' ? '女' : gender === 'male' ? '男' : '通用'}）` }}
            <input type="file" accept="image/*,video/*" hidden @change="uploadOverride" />
          </label>
          <button v-if="hasOverride" class="btn btn--danger btn--block" type="button" @click="dropOverride">恢复内置示范</button>
          <p class="caption">你自己的 GIF / 视频只存在本机，按示范对象分开保存。</p>
        </div>

        <button v-if="detail.isLocal" class="btn btn--danger btn--block" type="button" @click="removeLocal(detail.id)">删除这个本地动作</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.searchbar {
  display: flex;
  gap: var(--sp-2);
  margin-bottom: var(--sp-3);
}

.searchbar .input {
  flex: 1 1 auto;
}

.chips {
  display: flex;
  gap: var(--sp-2);
  overflow-x: auto;
  padding-bottom: var(--sp-2);
  align-items: center;
}

.chip--label {
  color: var(--color-text-3);
  background: none;
  padding-left: 0;
}

.list {
  padding: var(--sp-2) var(--sp-4);
  margin-top: var(--sp-2);
}

.group-title {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  padding: var(--sp-2) 0 4px;
}

.hit {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  width: 100%;
  padding: var(--sp-2) 0;
  border: 0;
  border-top: 1px solid var(--color-line);
  background: none;
  text-align: left;
}

.hit:first-of-type {
  border-top: 0;
}

.thumb {
  width: 46px;
  height: 46px;
  flex: 0 0 auto;
  border-radius: var(--r-md);
  overflow: hidden;
  background: var(--color-surface-2);
  display: grid;
  place-items: center;
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb-ph {
  font-size: var(--text-caption);
  color: var(--color-text-3);
}

.hit-body {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  gap: 2px;
}

.name {
  font-size: var(--text-body);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chev {
  color: var(--color-text-3);
}

.overlay {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(15, 23, 42, 0.4);
  padding: var(--sp-4);
}

.sheet {
  width: 100%;
  max-width: 520px;
  max-height: 84vh;
  overflow-y: auto;
  background: var(--color-surface);
  border-radius: var(--r-lg);
  padding: var(--sp-5);
  display: grid;
  gap: var(--sp-2);
  margin-bottom: var(--tabbar-total);
}

.close {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--color-surface-2);
  color: var(--color-text-2);
}

.media {
  display: grid;
  place-items: center;
  background: var(--color-surface-2);
  border-radius: var(--r-md);
  min-height: 120px;
  overflow: hidden;
}

.media img,
.media video {
  width: 100%;
  max-height: 300px;
  object-fit: contain;
}

.media-ph {
  color: var(--color-text-3);
  font-size: var(--text-small);
  padding: var(--sp-6);
}

.tagrow {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.instructions {
  line-height: 21px;
}

.steps {
  margin: 0;
  padding-left: var(--sp-5);
  display: grid;
  gap: 6px;
  font-size: var(--text-small);
  line-height: 20px;
  color: var(--color-text-2);
}

.attr {
  color: var(--color-text-3);
}

.credit {
  text-align: center;
  margin-top: var(--sp-4);
  color: var(--color-text-3);
}

.override {
  display: grid;
  gap: var(--sp-2);
  padding-top: var(--sp-3);
  border-top: 1px solid var(--color-line);
}
</style>
