import type { FastifyInstance } from 'fastify';
import { getUser, recomputeTargets, updateUser, type UserPatch } from '../db/repo/me.ts';
import { dayTotals, waterTotal } from '../db/repo/entries.ts';
import { sessionStats } from '../db/repo/workout.ts';
import { today } from '../domain/dates.ts';
import { ACTIVITY_LABEL, GOAL_LABEL } from '../domain/planner.ts';

export function meRoutes(app: FastifyInstance): void {
  app.get('/api/me', async () => {
    const u = getUser();
    const date = today();
    return {
      profile: {
        nickname: u.nickname,
        gender: u.gender,
        birthday: u.birthday,
        heightCm: u.height_cm,
        weightKg: u.weight_kg,
        activityLevel: u.activity_level,
        goalType: u.goal_type,
        targetWeightKg: u.target_weight_kg,
        speedKgWeek: u.speed_kg_week,
        waterGoalMl: u.water_goal_ml,
        stepGoal: u.step_goal,
        displayCalories: u.display_calories,
        homeMode: u.home_mode,
        language: u.language
      },
      goals: {
        kcal: u.calorie_goal,
        protein_g: u.protein_goal_g,
        fat_g: u.fat_goal_g,
        carb_g: u.carb_goal_g
      },
      labels: { activity: ACTIVITY_LABEL, goal: GOAL_LABEL },
      today: { date, totals: dayTotals(date), waterMl: waterTotal(date) },
      workout: sessionStats()
    };
  });

  app.patch('/api/me', async (req, reply) => {
    const body = (req.body ?? {}) as UserPatch;
    if (typeof body.display_calories === 'number' && ![0, 1].includes(body.display_calories)) {
      return reply.code(400).send({ error: 'bad_display_calories' });
    }
    if (body.home_mode && !['eaten', 'remaining'].includes(body.home_mode)) {
      return reply.code(400).send({ error: 'bad_home_mode' });
    }
    const u = updateUser(body);
    return { ok: true, profile: u };
  });

  app.post('/api/me/targets', async () => recomputeTargets());
}
