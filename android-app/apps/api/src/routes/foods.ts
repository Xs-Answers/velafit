import type { FastifyInstance } from 'fastify';
import {
  foodCounts,
  getBarcodeCache,
  getFood,
  getFoodByBarcode,
  putBarcodeCache,
  searchFoods,
  upsertLabelFood
} from '../db/repo/foods.ts';
import { getDb } from '../db/client.ts';
import { lookupCandidates, normalizeBarcode, validateBarcode } from '../domain/barcode.ts';
import { parseNutritionLabel } from '../domain/label.ts';
import { resolveEnergy, round } from '../domain/energy.ts';

type OffNutriments = Record<string, number | string | undefined>;

type OffProduct = {
  code?: string;
  product_name?: string;
  product_name_zh?: string;
  product_name_en?: string;
  brands?: string;
  quantity?: string;
  serving_quantity?: number | string;
  nutriments?: OffNutriments;
  image_small_url?: string;
  image_url?: string;
};

const OFF_TIMEOUT_MS = 8000;

async function fetchOpenFoodFacts(code: string): Promise<{ status: number; product?: OffProduct }> {
  const url = `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=code,product_name,product_name_zh,product_name_en,brands,quantity,serving_quantity,nutriments,image_small_url,image_url`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OFF_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'OreaHealth/0.1 (portfolio project; contact: local)' }
    });
    if (!res.ok) return { status: res.status };
    const json = (await res.json()) as { status?: number; product?: OffProduct };
    return { status: json.status ?? 0, product: json.product };
  } finally {
    clearTimeout(timer);
  }
}

function num(v: number | string | undefined): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** 把 OFF 的 nutriments 映射成我们的每 100g 口径 */
function fromOff(product: OffProduct): {
  name: string;
  brand: string | null;
  kcal: number;
  kj: number;
  protein_g: number | null;
  fat_g: number | null;
  carb_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  energy_basis: string;
  warnings: string[];
} {
  const n = product.nutriments ?? {};
  const kcal100 = num(n['energy-kcal_100g']);
  const kj100 = num(n['energy-kj_100g']) ?? num(n.energy_100g);
  const protein = num(n.proteins_100g);
  const fat = num(n.fat_100g);
  const carb = num(n.carbohydrates_100g);
  const fiber = num(n.fiber_100g);
  const sugar = num(n.sugars_100g);
  const sodiumG = num(n.sodium_100g);
  const salt = num(n.salt_100g);

  const energy = resolveEnergy({
    kcal: kcal100,
    kj: kj100,
    protein_g: protein,
    fat_g: fat,
    carb_g: carb,
    fiber_g: fiber,
    datasetKcal: salt && !kcal100 && !kj100 ? null : null
  });

  return {
    name: product.product_name_zh || product.product_name || product.product_name_en || `商品 ${product.code ?? ''}`,
    brand: product.brands ?? null,
    kcal: energy.kcal,
    kj: energy.kj,
    protein_g: protein,
    fat_g: fat,
    carb_g: carb,
    fiber_g: fiber,
    sugar_g: sugar,
    sodium_mg: sodiumG !== null ? round(sodiumG * 1000, 1) : salt !== null ? round((salt * 1000) / 2.54, 1) : null,
    energy_basis: energy.basis,
    warnings: energy.warnings
  };
}

export function foodsRoutes(app: FastifyInstance): void {
  app.get('/api/foods', async (req) => {
    const q = (req.query as { q?: string; limit?: string }).q ?? '';
    const limit = Number((req.query as { limit?: string }).limit ?? 20);
    const hits = searchFoods(q, { limit });
    return { query: q, count: hits.length, items: hits };
  });

  app.get('/api/foods/stats', async () => ({ sources: foodCounts() }));

  app.get('/api/foods/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const food = getFood(id);
    if (!food) return reply.code(404).send({ error: 'food_not_found', id });
    return food;
  });

  /**
   * 条码识别：本地库 → 缓存 → OpenFoodFacts，三层依次降级。
   * 返回里带 provider 与 energyBasis，前端可以如实告诉用户「这个热量是标签来的还是反推的」。
   */
  app.get('/api/foods/barcode/:code', async (req, reply) => {
    const raw = (req.params as { code: string }).code;
    const validation = validateBarcode(raw);
    const db = getDb();

    if (!validation.ok) {
      const code = normalizeBarcode(raw);
      if (code) putBarcodeCache({ barcode: code, status: 'invalid', error: validation.reason });
      return reply.code(400).send({ found: false, reason: validation.reason, code });
    }

    const code = validation.code;
    const candidates = lookupCandidates(code);

    for (const candidate of candidates) {
      const local = getFoodByBarcode(candidate);
      if (local) {
        return { found: true, code, type: validation.type, provider: local.source_id, fromCache: true, food: local, warnings: [] };
      }
    }

    const cached = getBarcodeCache(code);
    if (cached && cached.status === 'not_found') {
      return {
        found: false,
        code,
        type: validation.type,
        provider: cached.provider,
        fromCache: true,
        reason: '这个条码在 Open Food Facts 里没有记录',
        fetchedAt: cached.fetched_at
      };
    }

    for (const candidate of candidates) {
      try {
        const res = await fetchOpenFoodFacts(candidate);
        if (res.status === 1 && res.product) {
          const mapped = fromOff(res.product);
          const foodId = upsertLabelFood({
            name_zh: mapped.name,
            brand: mapped.brand,
            barcode: candidate,
            kcal: mapped.kcal,
            kj: mapped.kj,
            protein_g: mapped.protein_g,
            fat_g: mapped.fat_g,
            carb_g: mapped.carb_g,
            fiber_g: mapped.fiber_g,
            sugar_g: mapped.sugar_g,
            sodium_mg: mapped.sodium_mg,
            energy_basis: mapped.energy_basis,
            confidence: 0.9
          });
          db.prepare("UPDATE foods SET source_id='openfoodfacts', serving_g=? WHERE id=? AND source_id='label'").run(
            num(res.product.serving_quantity),
            foodId
          );
          putBarcodeCache({ barcode: candidate, foodId, status: 'found', provider: 'openfoodfacts', raw: res.product });
          return {
            found: true,
            code: candidate,
            type: validation.type,
            provider: 'openfoodfacts',
            fromCache: false,
            food: getFood(foodId),
            warnings: mapped.warnings
          };
        }
        if (res.status === 0) {
          putBarcodeCache({ barcode: candidate, status: 'not_found', provider: 'openfoodfacts' });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        putBarcodeCache({ barcode: candidate, status: 'error', provider: 'openfoodfacts', error: message });
      }
    }

    return reply.code(404).send({
      found: false,
      code,
      type: validation.type,
      provider: 'openfoodfacts',
      reason: '本地库与 Open Food Facts 都没查到这个条码；可以用「营养表」方式录入一次，之后就能扫到了'
    });
  });

  /** 营养成分表解析：只做文本 → 结构化，不落库 */
  app.post('/api/label/parse', async (req, reply) => {
    const body = req.body as { text?: string } | undefined;
    if (!body?.text || body.text.trim().length < 8) {
      return reply.code(400).send({ error: 'empty_text', message: '把营养成分表上的文字贴进来（至少 8 个字符）' });
    }
    const parsed = parseNutritionLabel(body.text);
    return { ok: true, ...parsed };
  });

  /** 解析 + 落库成自定义食物 */
  app.post('/api/label/save', async (req, reply) => {
    const body = req.body as { text?: string; name?: string; brand?: string; barcode?: string; servingG?: number } | undefined;
    if (!body?.text) return reply.code(400).send({ error: 'empty_text' });
    const name = (body.name ?? '').trim();
    if (!name) return reply.code(400).send({ error: 'empty_name', message: '给它起个名字，比如「全麦吐司」' });

    const parsed = parseNutritionLabel(body.text);
    const db = getDb();
    const foodId = upsertLabelFood({
      name_zh: name,
      brand: body.brand ?? null,
      barcode: normalizeBarcode(body.barcode ?? '') || null,
      serving_g: body.servingG ?? (parsed.basis === 'per_serving' ? parsed.basisAmount : null),
      kcal: parsed.per100.kcal ?? null,
      kj: parsed.per100.kj ?? null,
      protein_g: parsed.per100.protein_g ?? null,
      fat_g: parsed.per100.fat_g ?? null,
      carb_g: parsed.per100.carb_g ?? null,
      fiber_g: parsed.per100.fiber_g ?? null,
      sugar_g: parsed.per100.sugar_g ?? null,
      sodium_mg: parsed.per100.sodium_mg ?? null,
      sat_fat_g: parsed.per100.sat_fat_g ?? null,
      trans_fat_g: parsed.per100.trans_fat_g ?? null,
      energy_basis: parsed.energyBasis,
      confidence: parsed.confidence,
      nrv_json: JSON.stringify({ nrv: parsed.nrv, basis: parsed.basis, basisAmount: parsed.basisAmount })
    });

    db.prepare('INSERT INTO label_scans (ocr_text, basis, basis_amount, parsed_json, warnings_json, confidence, food_id) VALUES (?,?,?,?,?,?,?)').run(
      body.text,
      parsed.basis,
      parsed.basisAmount,
      JSON.stringify(parsed.per100),
      JSON.stringify(parsed.warnings),
      parsed.confidence,
      foodId
    );

    return { ok: true, foodId, food: getFood(foodId), parsed };
  });
}
