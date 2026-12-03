import type { FastifyInstance } from 'fastify';
import { commitAgentItems, logAgentTurn, runAgent } from '../agent/agent.ts';
import { addWater, addWeight, dayTotals, isMeal, type Meal } from '../db/repo/entries.ts';
import { today } from '../domain/dates.ts';

export function agentRoutes(app: FastifyInstance): void {
  /**
   * 语音/文字记录。前端先把语音转成文字（Web Speech API / 原生 ASR），再打这个接口：
   * 传 commit=false 只做识别（给用户确认），commit=true 直接落库。
   */
  app.post('/api/agent/log', async (req, reply) => {
    const body = req.body as
      | { text?: string; date?: string; meal?: string; commit?: boolean }
      | undefined;
    const text = (body?.text ?? '').trim();
    if (text.length < 2) {
      return reply.code(400).send({ error: 'empty_text', message: '说一句话，比如「中午吃了一碗米饭和一份鸡胸肉」' });
    }
    const date = body?.date ?? today();
    const started = Date.now();
    const result = runAgent(text, { date });
    const startedAt = started;
    let committed = false;
    let createdIds: number[] = [];
    let waterMl: number | undefined;
    let weightKg: number | undefined;

    if (body?.commit) {
      if (result.intent === 'log_food') {
        const meal = body?.meal && isMeal(body.meal) ? (body.meal as Meal) : (result.meal as Meal);
        createdIds = commitAgentItems(result, { date, meal });
        committed = createdIds.length > 0;
      } else if (result.intent === 'log_water' && result.waterMl) {
        waterMl = addWater(date, result.waterMl);
        committed = true;
      } else if (result.intent === 'log_weight' && result.weightKg) {
        addWeight(date, result.weightKg);
        weightKg = result.weightKg;
        committed = true;
      }
    }

    logAgentTurn({ transcript: text, result, latencyMs: Date.now() - startedAt, committed });

    return {
      ok: true,
      transcript: text,
      date,
      committed,
      createdIds,
      waterMl,
      weightKg,
      totals: dayTotals(date),
      ...result
    };
  });

  /** 最近若干次 Agent 交互（调试与演示用，也能当作品集里的可观测性证据） */
  app.get('/api/agent/turns', async (req) => {
    const limit = Number((req.query as { limit?: string }).limit ?? 10);
    const { getDb } = await import('../db/client.ts');
    const rows = getDb()
      .prepare('SELECT id, created_at, transcript, intent, engine, latency_ms, committed FROM agent_turns ORDER BY id DESC LIMIT ?')
      .all(limit);
    return { turns: rows };
  });
}
