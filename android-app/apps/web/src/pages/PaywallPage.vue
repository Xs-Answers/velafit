<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';

const router = useRouter();
const plan = ref<'yearly' | 'annual' | 'lifetime'>('yearly');

const perks = [
  ['🤖', '无限次 AI 识别', '拍照或文字记录，自动识别热量与营养'],
  ['📈', '历史数据与趋势分析', '解锁全部历史记录与长期变化洞察'],
  ['🎬', '动作指导视频', '高清演示、分步教学与注意事项'],
  ['❤️', '身体健康状态追踪', '心率、睡眠、步数、饮水与体重'],
  ['🗂️', '不限数量的训练计划', '免费用户仅可保存 1 个计划'],
  ['📅', '饮食日历与计划', '提前安排体重管理期的每一餐'],
  ['🏅', '勋章与激励体系', '完成目标获得徽章，记录长期坚持']
];

const plans = [
  { k: 'yearly', name: '年费会员', price: '¥198', sub: '¥16.5/月 · 首年最划算', tag: '推荐' },
  { k: 'annual', name: '年度优惠档', price: '¥138', sub: '留存专享 · 一次性付清', tag: '' },
  { k: 'lifetime', name: '终身买断', price: '¥328', sub: '一次付费 · 永久使用', tag: '' }
] as const;
</script>

<template>
  <div class="page">
    <TopBar title="高级版" subtitle="解锁 Orea 的完整体验" back />

    <section class="hero">
      <h2>获得完整体验</h2>
      <p>记录、训练、洞察，一处打通。</p>
    </section>

    <section class="card perks">
      <div v-for="[icon, title, sub] in perks" :key="title" class="perk">
        <span class="perk-ic">{{ icon }}</span>
        <div class="perk-body">
          <b>{{ title }}</b>
          <span>{{ sub }}</span>
        </div>
        <span class="tick">✓</span>
      </div>
    </section>

    <section class="plans">
      <button
        v-for="p in plans"
        :key="p.k"
        class="plan"
        :class="{ 'plan--on': plan === p.k }"
        type="button"
        @click="plan = p.k"
      >
        <div class="plan-top">
          <b>{{ p.name }}</b>
          <span v-if="p.tag" class="tag">{{ p.tag }}</span>
        </div>
        <div class="plan-price num">{{ p.price }}<i>/ {{ p.k === 'lifetime' ? '永久' : '年' }}</i></div>
        <span class="plan-sub">{{ p.sub }}</span>
      </button>
    </section>

    <button class="btn btn--block btn--accent" type="button" @click="router.push('/me')">开始 3 天免费试用</button>
    <p class="note">价格取自原 App 的 StoreKit 配置（$29.99/年 · $19.99/年 · $49.99 买断），实际扣费走 App Store 区域定价；这里只做展示。</p>
    <button class="link" type="button" @click="router.push('/me')">以后再说</button>
  </div>
</template>

<style scoped>
.hero {
  padding: var(--sp-2) 2px var(--sp-4);
}

.hero h2 {
  font-size: var(--text-h1);
  font-weight: 800;
  letter-spacing: -0.01em;
}

.hero p {
  font-size: var(--text-small);
  color: var(--color-text-2);
  margin-top: 4px;
}

.perks {
  display: grid;
  gap: 2px;
  padding: var(--sp-2) var(--sp-4);
}

.perk {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: 12px 0;
  border-top: 1px solid var(--color-line);
}

.perk:first-child {
  border-top: 0;
}

.perk-ic {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  background: var(--color-primary-weak);
  font-size: 17px;
  flex: 0 0 36px;
}

.perk-body {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 2px;
}

.perk-body b {
  font-size: var(--text-small);
  font-weight: 600;
}

.perk-body span {
  font-size: var(--text-caption);
  color: var(--color-text-2);
  line-height: 1.5;
}

.tick {
  color: var(--color-primary);
  font-size: var(--text-small);
  font-weight: 700;
}

.plans {
  display: grid;
  gap: var(--sp-2);
  margin-top: var(--gap-card);
}

.plan {
  display: grid;
  gap: 3px;
  padding: 14px var(--sp-4);
  border: 0;
  border-radius: var(--r-md);
  background: var(--color-surface);
  box-shadow: inset 0 0 0 1px var(--color-line);
  text-align: left;
}

.plan--on {
  box-shadow: inset 0 0 0 2px var(--color-text);
}

.plan-top {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
}

.plan-top b {
  font-size: var(--text-body);
  font-weight: 600;
}

.tag {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: var(--r-pill);
  background: var(--color-primary-weak);
  color: var(--color-primary-deep);
  font-weight: 600;
}

.plan-price {
  font-size: var(--text-h1);
  font-weight: 700;
  line-height: 1.1;
}

.plan-price i {
  font-style: normal;
  font-size: var(--text-caption);
  color: var(--color-text-3);
  font-weight: 500;
  margin-left: 2px;
}

.plan-sub {
  font-size: var(--text-caption);
  color: var(--color-text-2);
}

.note {
  font-size: 11px;
  line-height: 1.6;
  color: var(--color-text-3);
  margin: var(--sp-3) 2px 0;
}

.link {
  width: 100%;
  min-height: 44px;
  border: 0;
  background: none;
  color: var(--color-text-2);
  font-size: var(--text-caption);
  margin-top: var(--sp-2);
}

.page > .btn {
  margin-top: var(--gap-card);
}
</style>
