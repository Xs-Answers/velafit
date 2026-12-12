<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { saveLocal, type LocalExercise } from '../lib/localExercises.ts';

const router = useRouter();

const name = ref('');
const nameZh = ref('');
const bodyPart = ref('bp_chest');
const equipment = ref('eq_dumbbell');
const difficulty = ref<LocalExercise['difficulty']>('beginner');
const trainingType = ref<LocalExercise['trainingType']>('strength');
const gender = ref<LocalExercise['gender']>('other');
const instructions = ref('');
const file = ref<File | null>(null);
const previewKind = ref<'image' | 'gif' | 'video' | null>(null);
const previewUrl = ref('');
const saving = ref(false);

const bodyParts = [
  ['bp_chest', '胸'], ['bp_back', '背'], ['bp_legs', '腿'], ['bp_glutes', '臀'],
  ['bp_shoulders', '肩'], ['bp_abs', '核心'], ['bp_biceps', '二头'], ['bp_triceps', '三头'], ['bp_forearms', '前臂']
] as const;

const equipments = [
  ['eq_bodyweight', '自重'], ['eq_dumbbell', '哑铃'], ['eq_barbell', '杠铃'], ['eq_cable', '龙门/绳索'],
  ['eq_machine', '器械'], ['eq_smith_machine', '史密斯'], ['eq_kettlebell', '壶铃'], ['eq_resistance_band', '弹力带']
] as const;

const canSave = computed(() => name.value.trim().length > 0);

function onPick(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0] ?? null;
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  file.value = f;
  if (!f) {
    previewKind.value = null;
    previewUrl.value = '';
    return;
  }
  previewKind.value = f.type.startsWith('video') ? 'video' : f.type === 'image/gif' ? 'gif' : 'image';
  previewUrl.value = URL.createObjectURL(f);
}

async function save() {
  if (!canSave.value) return;
  saving.value = true;
  await saveLocal(
    {
      name: name.value.trim(),
      nameZh: nameZh.value.trim() || name.value.trim(),
      bodyPart: bodyPart.value,
      equipment: equipment.value,
      difficulty: difficulty.value,
      trainingType: trainingType.value,
      gender: gender.value,
      instructions: instructions.value.trim()
    },
    file.value
  );
  saving.value = false;
  router.back();
}
</script>

<template>
  <div class="page">
    <TopBar title="添加动作" subtitle="存在这台设备上，不上传" back />

    <section class="card stack">
      <div class="field">
        <label>动作名称（必填）</label>
        <input v-model="name" class="input" placeholder="例如：单臂哑铃划船" />
      </div>
      <div class="field">
        <label>中文名（可选，留空同上）</label>
        <input v-model="nameZh" class="input" placeholder="单臂哑铃划船" />
      </div>

      <div class="field">
        <label>部位</label>
        <div class="chips">
          <button v-for="[k, t] in bodyParts" :key="k" class="chip" :class="{ 'chip--on': bodyPart === k }" type="button" @click="bodyPart = k">{{ t }}</button>
        </div>
      </div>
      <div class="field">
        <label>器械</label>
        <div class="chips">
          <button v-for="[k, t] in equipments" :key="k" class="chip" :class="{ 'chip--on': equipment === k }" type="button" @click="equipment = k">{{ t }}</button>
        </div>
      </div>
      <div class="field">
        <label>难度</label>
        <div class="chips">
          <button v-for="d in [{ k: 'beginner', t: '新手' }, { k: 'intermediate', t: '中级' }, { k: 'advanced', t: '进阶' }]" :key="d.k" class="chip" :class="{ 'chip--on': difficulty === d.k }" type="button" @click="difficulty = d.k as LocalExercise['difficulty']">{{ d.t }}</button>
        </div>
      </div>
      <div class="field">
        <label>类型</label>
        <div class="chips">
          <button v-for="t in [{ k: 'strength', t: '力量' }, { k: 'cardio', t: '有氧' }, { k: 'stretch', t: '拉伸' }]" :key="t.k" class="chip" :class="{ 'chip--on': trainingType === t.k }" type="button" @click="trainingType = t.k as LocalExercise['trainingType']">{{ t.t }}</button>
        </div>
      </div>
      <div class="field">
        <label>示范对象</label>
        <div class="chips">
          <button v-for="g in [{ k: 'female', t: '女' }, { k: 'male', t: '男' }, { k: 'other', t: '通用' }]" :key="g.k" class="chip" :class="{ 'chip--on': gender === g.k }" type="button" @click="gender = g.k as LocalExercise['gender']">{{ g.t }}</button>
        </div>
      </div>

      <div class="field">
        <label>示范素材（图片 / GIF / 视频，可选）</label>
        <input class="input file" type="file" accept="image/*,video/*" @change="onPick" />
        <div v-if="previewUrl" class="preview">
          <img v-if="previewKind !== 'video'" :src="previewUrl" alt="预览" />
          <video v-else :src="previewUrl" controls muted autoplay loop playsinline />
          <div class="caption">{{ previewKind === 'gif' ? 'GIF 动图' : previewKind === 'video' ? '视频' : '图片' }} · 只存在本机</div>
        </div>
      </div>

      <div class="field">
        <label>动作说明（可选）</label>
        <textarea v-model="instructions" class="textarea" rows="4" placeholder="怎么做、注意什么" />
      </div>

      <button class="btn btn--block btn--accent" type="button" :disabled="!canSave || saving" @click="save">
        {{ saving ? '保存中…' : '保存到本地' }}
      </button>
      <p class="caption">素材存在浏览器的 IndexedDB 里，元数据在 localStorage；不会上传到服务端。</p>
    </section>
  </div>
</template>

<style scoped>
.stack {
  display: grid;
  gap: var(--sp-4);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}

.preview {
  display: grid;
  gap: 6px;
  justify-items: start;
}

.preview img,
.preview video {
  width: 100%;
  max-width: 220px;
  border-radius: var(--r-md);
  border: 1px solid var(--color-line);
  background: var(--color-surface-2);
}

.file {
  padding: var(--sp-2);
  font-size: var(--text-small);
}
</style>
