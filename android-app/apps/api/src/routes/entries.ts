import type { FastifyInstance } from 'fastify';
import {
  addWater,
  addWeight,
  createEntry,
  dayTotals,
  deleteEntry,
  isMeal,
  listEntries,
  MEAL_LABEL,
  waterTotal,
  weightSeries,
  type Meal
} from '../db/repo/entries.ts';
import { getFood } from '../db/repo/foods.ts';
import { getUser } from '../db/repo/me.ts';
import { today } from '../domain/dates.ts';

export function entriesRoutes(app: FastifyInstance): void {
  app.get('/api/entries', async (req) => {
    const date = (req.query as { date?: string }).date ?? today();
    const entries = listEntries(date);
    const user = getUser();
    return {
      date,
      totals: dayTotals(date),
      goals: {
        kcal: user.calorie_goal,
        protein_g: user.protein_goal_g,
        fat_g: user.fat_goal_g,
        carb_g: user.carb_goal_g
      },
      mealLabels: MEAL_LABEL,
      entries
    };
  });

  app.post('/api/entries', async (req, reply) => {
    const body = req.body as
      | {
          date?: string;
          meal?: string;
          foodId?: number;
          grams?: number;
          quantityLabel?: string;
          nutrition?: {
            name: string;
            kcal: number;
            protein_g?: number;
            fat_g?: number;
            carb_g?: number;
            fiber_g?: number;
            sugar_g?: number;
            sodium_mg?: number;
          };
          source?: string;
          note?: string;
        }
      | undefined;

    if (!body) return reply.code(400).send({ error: 'empty_body' });
    const meal = body.meal ?? 'lunch';
    if (!isMeal(meal)) return reply.code(400).send({ error: 'bad_meal', allowed: Object.keys(MEAL_LABEL) });
    const grams = Number(body.grams ?? 100);
    if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) {
      return reply.code(400).send({ error: 'bad_grams', message: '克数应在 0–5000 之间' });
    }

    if (!body.foodId && !body.nutrition) {
      return reply.code(400).send({ error: 'need_food_or_nutrition' });
    }
    if (body.foodId && !getFood(Number(body.foodId))) {
      return reply.code(404).send({ error: 'food_not_found', foodId: body.foodId });
    }

    try {
      const entry = createEntry({
        date: body.date ?? today(),
        meal: meal as Meal,
        foodId: body.foodId ?? null,
        quantityG: grams,
        quantityLabel: body.quantityLabel ?? `${grams}g`,
        name: body.nutrition?.name,
        nutrition: body.nutrition
          ? {
              name: body.nutrition.name,
              kcal: Number(body.nutrition.kcal),
              protein_g: Number(body.nutrition.protein_g ?? 0),
              fat_g: Number(body.nutrition.fat_g ?? 0),
              carb_g: Number(body.nutrition.carb_g ?? 0),
              fiber_g: Number(body.nutrition.fiber_g ?? 0),
              sugar_g: Number(body.nutrition.sugar_g ?? 0),
              sodium_mg: Number(body.nutrition.sodium_mg ?? 0)
            }
          : undefined,
        source: body.source ?? 'manual',
        note: body.note ?? null
      });
      return { ok: true, entry, totals: dayTotals(entry.date) };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.code(400).send({ error: 'create_failed', message });
    }
  });

  app.delete('/api/entries/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const ok = deleteEntry(id);
    if (!ok) return reply.code(404).send({ error: 'entry_not_found', id });
    return { ok: true, id };
  });

  // ---------------- 饮水 ----------------
  app.get('/api/water', async (req) => {
    const date = (req.query as { date?: string }).date ?? today();
    const user = getUser();
    return { date, ml: waterTotal(date), goalMl: user.water_goal_ml ?? 2000 };
  });

  app.post('/api/water', async (req, reply) => {
    const body = req.body as { date?: string; ml?: number } | undefined;
    const ml = Number(body?.ml ?? 250);
    if (!Number.isFinite(ml) || ml <= 0 || ml > 5000) {
      return reply.code(400).send({ error: 'bad_ml' });
    }
    const date = body?.date ?? today();
    const total = addWater(date, ml);
    const user = getUser();
    return { ok: true, date, ml: total, goalMl: user.water_goal_ml ?? 2000 };
  });

  // ---------------- 体重 ----------------
  app.get('/api/weight', async (req) => {
    const limit = Number((req.query as { limit?: string }).limit ?? 30);
    const user = getUser();
    return {
      series: weightSeries(limit),
      currentKg: user.weight_kg,
      targetKg: user.target_weight_kg
    };
  });

  app.post('/api/weight', async (req, reply) => {
    const body = req.body as { date?: string; kg?: number } | undefined;
    const kg = Number(body?.kg);
    if (!Number.isFinite(kg) || kg < 20 || kg > 300) {
      return reply.code(400).send({ error: 'bad_weight', message: '体重应在 20–300 kg' });
    }
    const date = body?.date ?? today();
    addWeight(date, kg);
    return { ok: true, date, kg };
  });
}
