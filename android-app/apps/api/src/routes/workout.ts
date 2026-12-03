import type { FastifyInstance } from 'fastify';
import { getExercise, searchExercises, taxonomy, toClientExercise, type Gender } from '../db/repo/exercises.ts';
import {
  activePlan,
  createGeneratedPlan,
  createSession,
  getPlan,
  listSessions,
  sessionStats,
  setPlanStatus,
  type SetRow
} from '../db/repo/workout.ts';
import { getUser } from '../db/repo/me.ts';
import { generateWorkoutPlan, type GoalType } from '../domain/planner.ts';
import { libraryRows } from '../db/repo/exercises.ts';
import { getDb } from '../db/client.ts';
import { today } from '../domain/dates.ts';

/** 示例计划（三分化推拉腿）：真动作、真 id，拿到就能练，也能改 */
function buildExamplePlan(db = getDb()) {
  const rows = libraryRows(db).filter((r) => r.training_type === 'strength');
  const pick = (parts: string[], n: number) =>
    rows.filter((r) => (r.body_parts ?? '').split(';').some((bp) => parts.includes(bp))).slice(0, n);

  const makeDay = (dayIndex: number, title: string, parts: string[], kind: 'train' | 'rest' = 'train') =>
    kind === 'rest'
      ? { dayIndex, kind, title: '休息日', focus: [], exercises: [] as Array<{ exerciseId: number; name: string; sets: number; reps: string; restSec: number }> }
      : {
          dayIndex,
          kind,
          title,
          focus: parts,
          exercises: pick(parts, 4).map((r) => ({
            exerciseId: r.id,
            name: r.name_zh,
            sets: 4,
            reps: '8-12',
            restSec: 90
          }))
        };

  return [
    makeDay(1, '推（胸肩三头）', ['bp_chest', 'bp_shoulders', 'bp_triceps']),
    makeDay(2, '拉（背二头）', ['bp_back', 'bp_biceps']),
    makeDay(3, '腿 + 臀', ['bp_legs', 'bp_glutes']),
    makeDay(4, '休息日', [], 'rest'),
    makeDay(5, '推 B', ['bp_shoulders', 'bp_chest']),
    makeDay(6, '拉 B', ['bp_back', 'bp_forearms']),
    makeDay(7, '腿 B', ['bp_glutes', 'bp_legs', 'bp_abs'])
  ];
}

export function workoutRoutes(app: FastifyInstance): void {
  // ---------------- 动作库 ----------------
  app.get('/api/exercises', async (req) => {
    const q = req.query as {
      q?: string;
      bodyPart?: string;
      difficulty?: string;
      equipment?: string;
      trainingType?: string;
      source?: string;
      gender?: string;
      limit?: string;
      offset?: string;
    };
    const gender = (q.gender === 'female' ? 'female' : q.gender === 'male' ? 'male' : 'other') as Gender;
    const { items, total } = searchExercises({
      q: q.q,
      bodyPart: q.bodyPart,
      difficulty: q.difficulty,
      equipment: q.equipment,
      trainingType: q.trainingType,
      source: q.source,
      limit: q.limit ? Number(q.limit) : 30,
      offset: q.offset ? Number(q.offset) : 0
    });
    return { total, items: items.map((row) => toClientExercise(row, gender)) };
  });

  app.get('/api/exercises/taxonomy', async () => taxonomy());

  app.get('/api/exercises/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const ex = getExercise(id);
    if (!ex) return reply.code(404).send({ error: 'exercise_not_found', id });
    return ex;
  });

  // ---------------- 训练计划 ----------------
  app.get('/api/workout/plan', async (req) => {
    const idParam = (req.query as { id?: string }).id;
    const plan = idParam ? getPlan(Number(idParam)) : activePlan();
    if (!plan) return { plan: null };
    return {
      plan: {
        id: plan.id,
        name: plan.name,
        status: plan.status,
        cycleType: plan.cycle_type,
        goal: plan.goal,
        days: JSON.parse(plan.days_json)
      },
      stats: sessionStats()
    };
  });

  /** 按目标/水平/每周天数生成（或预览）计划 */
  app.post('/api/workout/plan/generate', async (req, reply) => {
    const body = req.body as
      | { daysPerWeek?: number; level?: string; goal?: string; dryRun?: boolean; replaceActive?: boolean }
      | undefined;
    const daysPerWeek = Number(body?.daysPerWeek ?? 3);
    if (daysPerWeek < 2 || daysPerWeek > 6) {
      return reply.code(400).send({ error: 'bad_days', message: '每周训练天数应在 2–6 之间' });
    }
    const level = (body?.level ?? 'beginner') as 'beginner' | 'intermediate' | 'advanced';
    if (!['beginner', 'intermediate', 'advanced'].includes(level)) {
      return reply.code(400).send({ error: 'bad_level', allowed: ['beginner', 'intermediate', 'advanced'] });
    }
    const goal = ((body?.goal as GoalType | undefined) ?? (getUser().goal_type as GoalType) ?? 'lose') as GoalType;

    if (body?.dryRun) {
      const preview = generateWorkoutPlan({ goal, daysPerWeek, level, exercises: libraryRows() });
      return { dryRun: true, plan: preview };
    }
    const { plan, id } = createGeneratedPlan({ daysPerWeek, level, goal, replaceActive: body?.replaceActive });
    return { ok: true, id, plan };
  });

  /** 用户自己排的计划（前端编辑器提交整周 days） */
  app.post('/api/workout/plan/custom', async (req, reply) => {
    const body = req.body as
      | { name?: string; goal?: string; days?: Array<{ dayIndex: number; kind: 'train' | 'rest'; title: string; focus?: string[]; exercises: Array<{ exerciseId: number; name: string; sets: number; reps: string; restSec: number }> }> }
      | undefined;
    if (!body?.days || body.days.length !== 7) {
      return reply.code(400).send({ error: 'bad_days', message: '需要 7 天的完整安排' });
    }
    const db = getDb();
    db.prepare("UPDATE workout_plans SET status = 'ended' WHERE status = 'active'").run();
    const info = db
      .prepare('INSERT INTO workout_plans (name, status, cycle_type, days_json, goal) VALUES (?,?,?,?,?)')
      .run(body.name ?? '自定义计划', 'active', 'weekly', JSON.stringify(body.days), body.goal ?? 'lose');
    return { ok: true, id: Number(info.lastInsertRowid) };
  });

  /** 示例计划（先不接 agent，给一份可编辑的样例） */
  app.get('/api/workout/plan/example', async () => ({
    name: '样例：三分化推拉腿',
    split: 'ppl3',
    note: '这是 agent 之后要生成的那类计划的样例，可以先按自己的情况改。',
    days: buildExamplePlan()
  }));

  app.post('/api/workout/plan/:id/status', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const body = req.body as { status?: string } | undefined;
    const status = body?.status;
    if (!status || !['active', 'paused', 'ended'].includes(status)) {
      return reply.code(400).send({ error: 'bad_status' });
    }
    if (!getPlan(id)) return reply.code(404).send({ error: 'plan_not_found', id });
    setPlanStatus(id, status as 'active' | 'paused' | 'ended');
    return { ok: true, id, status };
  });

  // ---------------- 训练记录 ----------------
  app.get('/api/workout/sessions', async (req) => {
    const limit = Number((req.query as { limit?: string }).limit ?? 20);
    return { sessions: listSessions(limit), stats: sessionStats() };
  });

  app.post('/api/workout/sessions', async (req, reply) => {
    const body = req.body as
      | {
          date?: string;
          planId?: number;
          dayIndex?: number;
          title?: string;
          intensity?: number;
          startedAt?: string;
          endedAt?: string;
          notes?: string;
          sets?: Array<{ exerciseId: number; exerciseName?: string; setIndex?: number; weightKg?: number; reps?: number; done?: boolean }>;
        }
      | undefined;

    if (!body?.sets || body.sets.length === 0) {
      return reply.code(400).send({ error: 'empty_sets', message: '至少记录一组' });
    }
    const sets: SetRow[] = body.sets.map((s, i) => ({
      exerciseId: Number(s.exerciseId),
      exerciseName: s.exerciseName ?? '',
      setIndex: Number(s.setIndex ?? i + 1),
      weightKg: Number(s.weightKg ?? 0),
      reps: Number(s.reps ?? 0),
      done: s.done !== false
    }));
    const bad = sets.find((s) => !Number.isFinite(s.weightKg) || !Number.isFinite(s.reps) || s.reps < 0 || s.weightKg < 0);
    if (bad) return reply.code(400).send({ error: 'bad_set', set: bad });

    const session = createSession({
      date: body.date ?? today(),
      planId: body.planId ?? null,
      dayIndex: body.dayIndex ?? null,
      title: body.title ?? null,
      startedAt: body.startedAt,
      endedAt: body.endedAt ?? new Date().toISOString(),
      intensity: body.intensity ?? null,
      notes: body.notes ?? null,
      sets
    });
    return { ok: true, session, stats: sessionStats() };
  });
}
