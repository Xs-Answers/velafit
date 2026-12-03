import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeTargets, generateWorkoutPlan, basalMetabolicRate, type ExerciseRow } from '../src/domain/planner.ts';
import { splitSegments, parseQuantity, detectMeal } from '../src/agent/nlu.ts';

describe('planner · 热量目标', () => {
  it('Mifflin-St Jeor：女 30 岁 165cm 58kg', () => {
    const bmr = basalMetabolicRate({ gender: 'female', age: 30, heightCm: 165, weightKg: 58 });
    assert.ok(Math.abs(bmr - 1300) < 5, `bmr=${bmr}`);
  });

  it('减脂 0.5kg/周 ≈ TDEE - 550 kcal', () => {
    const t = computeTargets({
      gender: 'female', age: 30, heightCm: 165, weightKg: 58,
      activityLevel: 'moderate', goalType: 'lose', speedKgWeek: 0.5
    });
    assert.ok(Math.abs(t.tdee - 2015) < 20, `tdee=${t.tdee}`);
    assert.ok(Math.abs(t.calorieGoal - (t.tdee - 550)) <= 1, `goal=${t.calorieGoal}`);
  });

  it('低于 1200 会被抬到下限并留说明', () => {
    const t = computeTargets({
      gender: 'female', age: 60, heightCm: 150, weightKg: 45,
      activityLevel: 'inactive', goalType: 'lose', speedKgWeek: 1
    });
    assert.equal(t.calorieGoal, 1200);
    assert.equal(t.clamped, true);
    assert.ok(t.notes.length > 0);
  });

  it('宏量之和与目标热量大致吻合（碳水吃余量）', () => {
    const t = computeTargets({
      gender: 'male', age: 28, heightCm: 178, weightKg: 75,
      activityLevel: 'active', goalType: 'build_muscle', speedKgWeek: 0.3
    });
    const kcalFromMacros = t.proteinG * 4 + t.fatG * 9 + t.carbG * 4;
    assert.ok(Math.abs(kcalFromMacros - t.calorieGoal) < 25, `${kcalFromMacros} vs ${t.calorieGoal}`);
  });
});

const LIB: ExerciseRow[] = [
  ...['bp_chest', 'bp_back', 'bp_legs', 'bp_glutes', 'bp_shoulders', 'bp_abs', 'bp_biceps', 'bp_triceps'].flatMap((bp, i) =>
    Array.from({ length: 4 }, (_, k) => ({
      id: i * 10 + k + 1,
      name_zh: `${bp}-动作${k}`,
      name_en: null,
      difficulty: k === 0 ? 'beginner' : k === 3 ? 'advanced' : 'intermediate',
      training_type: 'strength',
      body_parts: bp,
      equipment: 'eq_dumbbell'
    }))
  ),
  { id: 900, name_zh: '开合跳', name_en: null, difficulty: 'beginner', training_type: 'warm_up', body_parts: 'bp_legs', equipment: 'eq_bodyweight' },
  { id: 901, name_zh: '泡沫轴放松', name_en: null, difficulty: 'beginner', training_type: 'stretch_relax', body_parts: 'bp_back', equipment: 'eq_foam_roller' }
];

describe('planner · 训练计划生成', () => {
  it('输出 7 天，训练日数等于每周天数', () => {
    const plan = generateWorkoutPlan({ goal: 'lose', daysPerWeek: 3, level: 'beginner', exercises: LIB });
    assert.equal(plan.days.length, 7);
    assert.equal(plan.days.filter((d) => d.kind === 'train').length, 3);
    assert.equal(plan.days.filter((d) => d.kind === 'rest').length, 4);
  });

  it('每个训练日都有动作，且带热身与放松', () => {
    const plan = generateWorkoutPlan({ goal: 'build_muscle', daysPerWeek: 4, level: 'beginner', exercises: LIB });
    for (const day of plan.days.filter((d) => d.kind === 'train')) {
      assert.ok(day.exercises.length >= 3, `day ${day.dayIndex} 只有 ${day.exercises.length} 个动作`);
      assert.ok(day.exercises.some((e) => e.name.includes('热身')), '缺热身');
      assert.ok(day.exercises.some((e) => e.name.includes('放松')), '缺放松');
    }
  });

  it('beginner 不会排 advanced 动作', () => {
    const plan = generateWorkoutPlan({ goal: 'lose', daysPerWeek: 3, level: 'beginner', exercises: LIB });
    const advancedIds = LIB.filter((e) => e.difficulty === 'advanced').map((e) => e.id);
    for (const day of plan.days) {
      for (const ex of day.exercises) {
        assert.ok(!advancedIds.includes(ex.exerciseId), `${ex.name} 是 advanced`);
      }
    }
  });

  it('力量动作不会在整周重复（热身/放松每天重复是允许的）', () => {
    const plan = generateWorkoutPlan({ goal: 'lose', daysPerWeek: 6, level: 'advanced', exercises: LIB });
    const ids = plan.days
      .flatMap((d) => d.exercises)
      .filter((e) => !e.name.includes('热身') && !e.name.includes('放松'))
      .map((e) => e.exerciseId);
    assert.equal(new Set(ids).size, ids.length, '出现重复的力量动作');
  });

  it('动作库不够时退化：每天至少 3 个动作并给出说明', () => {
    const tiny = LIB.filter((e) => e.difficulty === 'beginner');
    const plan = generateWorkoutPlan({ goal: 'lose', daysPerWeek: 4, level: 'beginner', exercises: tiny });
    for (const day of plan.days.filter((d) => d.kind === 'train')) {
      assert.ok(day.exercises.length >= 3, `day ${day.dayIndex} 只有 ${day.exercises.length} 个`);
    }
    assert.ok(plan.notes.some((n) => n.includes('动作库偏小')), JSON.stringify(plan.notes));
  });
});

describe('nlu · 口语解析', () => {
  it('中文量词折算克数', () => {
    const q = parseQuantity('一碗米饭');
    assert.equal(q.grams, 250);
    assert.equal(q.rest.trim(), '米饭');
  });

  it('阿拉伯数字 + 单位优先', () => {
    const q = parseQuantity('150克鸡胸肉');
    assert.equal(q.grams, 150);
    assert.equal(q.rest.trim(), '鸡胸肉');
  });

  it('半份', () => {
    const q = parseQuantity('半份沙拉');
    assert.equal(q.grams, 100);
  });

  it('体积按 1ml≈1g', () => {
    assert.equal(parseQuantity('350ml牛奶').grams, 350);
  });

  it('没有数量时给默认值', () => {
    assert.equal(parseQuantity('米饭', 100).grams, 100);
  });

  it('按标点与连词切段', () => {
    assert.deepEqual(splitSegments('一碗米饭和一个鸡蛋、还有一杯牛奶'), ['一碗米饭', '一个鸡蛋', '一杯牛奶']);
  });

  it('餐次：显式优先，其次按时间', () => {
    assert.equal(detectMeal('中午吃了面').meal, 'lunch');
    assert.equal(detectMeal('吃了点东西', new Date('2026-03-14T08:10:00')).meal, 'breakfast');
    assert.equal(detectMeal('吃了点东西', new Date('2026-03-14T22:10:00')).meal, 'snack');
  });
});
