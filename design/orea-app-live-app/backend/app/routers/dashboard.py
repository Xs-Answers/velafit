from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..core.config import get_settings
from ..core.database import engine, get_db
from ..models.entities import (
    AgentMessage,
    AgentSession,
    DailyMetric,
    MealRecord,
    User,
    UserOAuthIdentity,
    WorkoutLog,
    WorkoutPlan,
)

router = APIRouter(tags=["Admin Dashboard"])
BJ_TZ = timezone(timedelta(hours=8))


def _check_dashboard_token(token: Optional[str]) -> None:
    expected = get_settings().dashboard_token.strip()
    if expected and (token or "").strip() != expected:
        raise HTTPException(status_code=401, detail="需要有效的 dashboard token (?token=...)")


def _fmt_bj(dt: Optional[datetime]) -> str:
    if not dt:
        return "—"
    return dt.replace(tzinfo=timezone.utc).astimezone(BJ_TZ).strftime("%Y-%m-%d %H:%M:%S")


@router.get("/api/v1/admin/overview")
async def admin_overview(
    token: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    _check_dashboard_token(token)
    settings = get_settings()

    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    total_meals = (await db.execute(select(func.count(MealRecord.id)))).scalar_one()
    total_workouts = (await db.execute(select(func.count(WorkoutLog.id)))).scalar_one()
    total_plans = (await db.execute(select(func.count(WorkoutPlan.id)))).scalar_one()
    total_sessions = (await db.execute(select(func.count(AgentSession.id)))).scalar_one()
    total_agent_msgs = (
        await db.execute(select(func.count(AgentMessage.id)).where(AgentMessage.role == "assistant"))
    ).scalar_one()

    cloud_llm_msgs = (
        await db.execute(
            select(func.count(AgentMessage.id)).where(
                AgentMessage.role == "assistant", AgentMessage.provider == "cloud-llm"
            )
        )
    ).scalar_one()
    avg_latency = (
        await db.execute(
            select(func.avg(AgentMessage.latency_ms)).where(
                AgentMessage.role == "assistant", AgentMessage.latency_ms > 0
            )
        )
    ).scalar_one()

    # Provider breakdown
    prov_rows = (
        await db.execute(
            select(UserOAuthIdentity.provider, func.count(UserOAuthIdentity.id)).group_by(
                UserOAuthIdentity.provider
            )
        )
    ).all()
    provider_counts = {str(p): int(c) for p, c in prov_rows}

    # Per-user summary
    users = (
        await db.execute(
            select(User)
            .options(selectinload(User.identities), selectinload(User.profile))
            .order_by(desc(User.created_at))
            .limit(50)
        )
    ).scalars().all()

    meal_counts = dict(
        (await db.execute(select(MealRecord.user_id, func.count(MealRecord.id)).group_by(MealRecord.user_id))).all()
    )
    workout_counts = dict(
        (await db.execute(select(WorkoutLog.user_id, func.count(WorkoutLog.id)).group_by(WorkoutLog.user_id))).all()
    )
    agent_counts = dict(
        (
            await db.execute(
                select(AgentMessage.user_id, func.count(AgentMessage.id))
                .where(AgentMessage.role == "assistant")
                .group_by(AgentMessage.user_id)
            )
        ).all()
    )

    user_list: List[Dict[str, Any]] = []
    for u in users:
        provs = [i.provider for i in (u.identities or [])]
        ident_label = next((i.identifier for i in (u.identities or [])), u.id)
        user_list.append(
            {
                "id": u.id,
                "nickname": u.nickname,
                "identifier": ident_label,
                "providers": provs,
                "isGuest": u.is_guest,
                "currentWeightKg": u.profile.current_weight_kg if u.profile else None,
                "goalWeightKg": u.profile.goal_weight_kg if u.profile else None,
                "mealCount": int(meal_counts.get(u.id, 0)),
                "workoutCount": int(workout_counts.get(u.id, 0)),
                "agentTurns": int(agent_counts.get(u.id, 0)),
                "createdAt": _fmt_bj(u.created_at),
            }
        )

    # Recent Agent calls
    recent_agent_rows = (
        await db.execute(
            select(AgentMessage)
            .where(AgentMessage.role == "assistant")
            .order_by(desc(AgentMessage.id))
            .limit(20)
        )
    ).scalars().all()
    recent_agent = [
        {
            "id": m.id,
            "userId": m.user_id,
            "sessionId": m.session_id,
            "provider": m.provider or "unknown",
            "model": m.model or "unknown",
            "latencyMs": m.latency_ms,
            "toolCalls": [t.get("name") for t in (m.tool_calls_json or []) if isinstance(t, dict)],
            "actions": [a.get("type") for a in (m.actions_json or []) if isinstance(a, dict)],
            "preview": (m.content or "")[:110],
            "createdAt": _fmt_bj(m.created_at),
        }
        for m in recent_agent_rows
    ]

    # Recent Meals (sorted by updated_at DESC and displaying actual meal_items!)
    recent_meal_rows = (
        await db.execute(
            select(MealRecord)
            .options(selectinload(MealRecord.items))
            .order_by(desc(MealRecord.updated_at), desc(MealRecord.id))
            .limit(20)
        )
    ).scalars().all()
    recent_meals = []
    for r in recent_meal_rows:
        item_names = [f"{it.name}({round(it.portion_g)}g)" for it in (r.items or [])]
        display_dish = " + ".join(item_names) if item_names else (r.dish_name or "餐食记录")
        recent_meals.append(
            {
                "id": r.id,
                "userId": r.user_id,
                "date": r.record_date,
                "mealType": r.meal_type,
                "dish": display_dish,
                "kcal": r.total_kcal,
                "protein": r.total_protein,
                "carb": r.total_carb,
                "fat": r.total_fat,
                "source": r.source,
                "createdAt": _fmt_bj(r.updated_at or r.created_at),
            }
        )

    # 7-day trend (Beijing local date)
    now_bj = datetime.now(BJ_TZ)
    day_keys = [(now_bj - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(6, -1, -1)]
    meals_by_day = dict(
        (
            await db.execute(
                select(MealRecord.record_date, func.count(MealRecord.id))
                .where(MealRecord.record_date.in_(day_keys))
                .group_by(MealRecord.record_date)
            )
        ).all()
    )
    workouts_by_day = dict(
        (
            await db.execute(
                select(WorkoutLog.record_date, func.count(WorkoutLog.id))
                .where(WorkoutLog.record_date.in_(day_keys))
                .group_by(WorkoutLog.record_date)
            )
        ).all()
    )
    metrics_by_day = dict(
        (
            await db.execute(
                select(DailyMetric.record_date, func.count(DailyMetric.id))
                .where(DailyMetric.record_date.in_(day_keys))
                .group_by(DailyMetric.record_date)
            )
        ).all()
    )
    trend_7d = [
        {
            "date": dk,
            "label": dk[5:],
            "meals": int(meals_by_day.get(dk, 0)),
            "workouts": int(workouts_by_day.get(dk, 0)),
            "metrics": int(metrics_by_day.get(dk, 0)),
        }
        for dk in day_keys
    ]

    return {
        "ok": True,
        "serverTime": now_bj.strftime("%Y-%m-%d %H:%M:%S CST"),
        "environment": {
            "database": engine.dialect.name,
            "version": settings.app_version,
            "chatModel": settings.effective_chat_model,
            "aiConfigured": bool(settings.effective_openai_key or settings.gemini_api_key),
        },
        "kpis": {
            "totalUsers": total_users,
            "totalMeals": total_meals,
            "totalWorkouts": total_workouts,
            "totalPlans": total_plans,
            "totalSessions": total_sessions,
            "totalAgentTurns": total_agent_msgs,
            "cloudLlmTurns": cloud_llm_msgs,
            "avgLatencyMs": round(float(avg_latency or 0)),
            "providerCounts": provider_counts,
        },
        "trend7d": trend_7d,
        "users": user_list,
        "recentAgent": recent_agent,
        "recentMeals": recent_meals,
    }


DASHBOARD_HTML = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>VelaFit 云端实时数据看板 · PostgreSQL 16 &amp; Coach Agent</title>
<style>
  :root {
    --bg: #0b1120; --card: #111a2e; --card-2: #17233d; --line: rgba(148,163,184,.14);
    --ink: #f1f5f9; --muted: #94a3b8; --blue: #6b85f8; --green: #22c55e; --amber: #f59e0b; --cyan: #38bdf8;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    background: radial-gradient(circle at top right, #172554 0%, var(--bg) 45%);
    color: var(--ink); min-height: 100vh; padding: 24px 20px 60px;
  }
  .wrap { max-width: 1220px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
  header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
    padding: 18px 22px; border-radius: 18px; background: var(--card); border: 1px solid var(--line);
  }
  .brand { display: flex; align-items: center; gap: 12px; }
  .dot { width: 11px; height: 11px; border-radius: 99px; background: var(--green); box-shadow: 0 0 12px var(--green); }
  h1 { margin: 0; font-size: 20px; letter-spacing: -.01em; }
  .sub { font-size: 12.5px; color: var(--muted); margin-top: 3px; }
  .actions { display: flex; align-items: center; gap: 10px; }
  .pill {
    padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600;
    background: rgba(107,133,248,.16); color: #a5b4fc; border: 1px solid rgba(107,133,248,.28);
  }
  .btn {
    padding: 8px 14px; border-radius: 10px; border: 1px solid var(--line); background: var(--card-2);
    color: var(--ink); font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .btn:hover { background: #1e293b; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 14px; }
  .kpi {
    padding: 16px 18px; border-radius: 16px; background: var(--card); border: 1px solid var(--line);
  }
  .kpi-lbl { font-size: 12px; color: var(--muted); }
  .kpi-val { font-size: 28px; font-weight: 800; margin: 6px 0 4px; font-variant-numeric: tabular-nums; }
  .kpi-sub { font-size: 11.5px; color: var(--muted); }
  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; }
  .panel {
    padding: 18px 20px; border-radius: 16px; background: var(--card); border: 1px solid var(--line);
    display: flex; flex-direction: column; gap: 12px; overflow: hidden;
  }
  .panel-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .panel h2 { margin: 0; font-size: 15px; font-weight: 700; }
  .bars { display: grid; grid-template-columns: repeat(7, 1fr); gap: 10px; align-items: end; height: 150px; padding-top: 12px; }
  .bar-col { display: flex; flex-direction: column; align-items: center; gap: 6px; height: 100%; justify-content: flex-end; }
  .bar-stack { width: 100%; max-width: 32px; display: flex; flex-direction: column; gap: 2px; justify-content: flex-end; }
  .bar-seg { width: 100%; border-radius: 4px; min-height: 3px; }
  .bar-lbl { font-size: 11px; color: var(--muted); }
  .tbl-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  th { color: var(--muted); font-weight: 600; font-size: 11.5px; }
  td.wrap-cell { white-space: normal; max-width: 320px; line-height: 1.45; }
  .tag {
    display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; margin-right: 4px;
    background: rgba(56,189,248,.14); color: #7dd3fc;
  }
  .tag.phone { background: rgba(34,197,94,.15); color: #86efac; }
  .tag.wx { background: rgba(16,185,129,.18); color: #6ee7b7; }
  .tag.llm { background: rgba(107,133,248,.2); color: #c7d2fe; }
  .tag.warn { background: rgba(245,158,11,.18); color: #fcd34d; }
  .search {
    padding: 6px 10px; border-radius: 8px; border: 1px solid var(--line);
    background: var(--card-2); color: var(--ink); font-size: 12px; outline: none;
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">
      <span class="dot"></span>
      <div>
        <h1>VelaFit 云端实时数据看板</h1>
        <div class="sub" id="metaLine">正在连接 PostgreSQL 16 实时指标…</div>
      </div>
    </div>
    <div class="actions">
      <span class="pill" id="dbBadge">DB: --</span>
      <button class="btn" onclick="loadData()">立即刷新</button>
    </div>
  </header>

  <section class="kpis" id="kpiGrid"></section>

  <section class="grid-2">
    <div class="panel">
      <div class="panel-head">
        <h2>近 7 日活跃趋势（饮食 / 运动 / 身体指标）</h2>
        <span class="sub">绿色=饮食 · 蓝色=指标 · 橙色=运动</span>
      </div>
      <div class="bars" id="trendBars"></div>
    </div>
    <div class="panel">
      <div class="panel-head">
        <h2>登录渠道分布</h2>
        <span class="sub">多端身份表 user_oauth_identities</span>
      </div>
      <div id="providerList" style="display:flex;flex-wrap:wrap;gap:10px;padding-top:8px;"></div>
    </div>
  </section>

  <section class="panel">
    <div class="panel-head">
      <h2>注册用户与多账号隔离明细</h2>
      <input class="search" id="userFilter" placeholder="搜索昵称 / 手机号 / ID…" oninput="renderUsers()" />
    </div>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr><th>用户 ID</th><th>昵称</th><th>登录方式</th><th>体重 → 目标</th><th>餐食</th><th>运动</th><th>Agent 轮次</th><th>注册时间 (CST)</th></tr>
        </thead>
        <tbody id="userTbody"></tbody>
      </table>
    </div>
  </section>

  <section class="grid-2">
    <div class="panel">
      <div class="panel-head">
        <h2>VelaFit Coach Agent 调用审计（实时）</h2>
        <span class="sub">最近 20 条</span>
      </div>
      <div class="tbl-wrap">
        <table>
          <thead>
            <tr><th>模型 / 耗时</th><th>调用工具</th><th>回复摘要</th><th>时间</th></tr>
          </thead>
          <tbody id="agentTbody"></tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <h2>最近饮食入库记录</h2>
        <span class="sub">最近 20 条</span>
      </div>
      <div class="tbl-wrap">
        <table>
          <thead>
            <tr><th>日期 / 餐次</th><th>菜品</th><th>热量 / 蛋白</th><th>来源</th></tr>
          </thead>
          <tbody id="mealTbody"></tbody>
        </table>
      </div>
    </div>
  </section>
</div>

<script>
let cachedUsers = [];
const qs = new URLSearchParams(location.search);
const token = qs.get('token') || '';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

function renderUsers() {
  const q = (document.getElementById('userFilter').value || '').trim().toLowerCase();
  const list = cachedUsers.filter(u =>
    !q || u.nickname.toLowerCase().includes(q) || u.id.toLowerCase().includes(q) || (u.identifier||'').toLowerCase().includes(q)
  );
  document.getElementById('userTbody').innerHTML = list.map(u => {
    const tags = (u.providers || []).map(p => {
      const cls = p === 'phone' ? 'phone' : p.startsWith('wechat') ? 'wx' : '';
      return `<span class="tag ${cls}">${esc(p)}</span>`;
    }).join('') || '<span class="tag">default</span>';
    const wt = u.currentWeightKg != null ? `${u.currentWeightKg} → ${u.goalWeightKg ?? '-'} kg` : '—';
    return `<tr>
      <td><code>${esc(u.id)}</code></td>
      <td><b>${esc(u.nickname)}</b></td>
      <td>${tags}</td>
      <td>${wt}</td>
      <td>${u.mealCount}</td>
      <td>${u.workoutCount}</td>
      <td>${u.agentTurns}</td>
      <td style="color:var(--muted)">${esc(u.createdAt)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="8" style="color:var(--muted)">暂无用户数据</td></tr>';
}

async function loadData() {
  const url = '/api/v1/admin/overview' + (token ? '?token=' + encodeURIComponent(token) : '');
  const res = await fetch(url);
  if (!res.ok) {
    document.getElementById('metaLine').textContent = '鉴权失败或接口错误（HTTP ' + res.status + '）';
    return;
  }
  const d = await res.json();
  document.getElementById('metaLine').textContent =
    `服务器北京时间：${d.serverTime} · 模型：${d.environment.chatModel} · 版本 v${d.environment.version}（每 15s 自动刷新）`;
  document.getElementById('dbBadge').textContent = `DB: ${d.environment.database.toUpperCase()}`;

  const k = d.kpis;
  const cards = [
    ['注册总用户', k.totalUsers, '多账号严格隔离'],
    ['饮食入库条数', k.totalMeals, 'meal_records + meal_items'],
    ['运动打卡条数', k.totalWorkouts, `训练计划 ${k.totalPlans} 份`],
    ['Agent 总对话轮次', k.totalAgentTurns, `会话数 ${k.totalSessions}`],
    ['云端 Qwen 命中', k.cloudLlmTurns, `平均响应 ${k.avgLatencyMs} ms`]
  ];
  document.getElementById('kpiGrid').innerHTML = cards.map(([l,v,s]) =>
    `<div class="kpi"><div class="kpi-lbl">${l}</div><div class="kpi-val">${v}</div><div class="kpi-sub">${s}</div></div>`
  ).join('');

  const maxTotal = Math.max(1, ...d.trend7d.map(x => x.meals + x.workouts + x.metrics));
  document.getElementById('trendBars').innerHTML = d.trend7d.map(x => {
    const mh = Math.round((x.meals / maxTotal) * 100);
    const kh = Math.round((x.metrics / maxTotal) * 100);
    const wh = Math.round((x.workouts / maxTotal) * 100);
    return `<div class="bar-col" title="${x.date}: 饮食${x.meals} / 指标${x.metrics} / 运动${x.workouts}">
      <div class="bar-stack" style="height:110px">
        ${x.workouts ? `<div class="bar-seg" style="height:${wh}%;background:var(--amber)"></div>` : ''}
        ${x.metrics ? `<div class="bar-seg" style="height:${kh}%;background:var(--cyan)"></div>` : ''}
        ${x.meals ? `<div class="bar-seg" style="height:${mh}%;background:var(--green)"></div>` : ''}
      </div>
      <div class="bar-lbl">${x.label}</div>
    </div>`;
  }).join('');

  const pEntries = Object.entries(k.providerCounts || {});
  document.getElementById('providerList').innerHTML = pEntries.length
    ? pEntries.map(([p, c]) => `<div class="kpi" style="min-width:120px;flex:1"><div class="kpi-lbl">${esc(p)}</div><div class="kpi-val" style="font-size:22px">${c}</div></div>`).join('')
    : '<span style="color:var(--muted);font-size:13px">暂无认证渠道统计</span>';

  cachedUsers = d.users || [];
  renderUsers();

  document.getElementById('agentTbody').innerHTML = (d.recentAgent || []).map(a => `<tr>
    <td><span class="tag ${a.provider==='cloud-llm'?'llm':'warn'}">${esc(a.model)}</span><div style="font-size:11px;color:var(--muted);margin-top:3px">${a.latencyMs} ms</div></td>
    <td>${(a.toolCalls || []).map(t => `<span class="tag">${esc(t)}</span>`).join('') || '—'}</td>
    <td class="wrap-cell">${esc(a.preview)}</td>
    <td style="color:var(--muted)">${esc(a.createdAt.slice(5,16))}</td>
  </tr>`).join('') || '<tr><td colspan="4" style="color:var(--muted)">暂无 Agent 调用记录</td></tr>';

  document.getElementById('mealTbody').innerHTML = (d.recentMeals || []).map(m => `<tr>
    <td><b>${esc(m.date.slice(5))}</b> ${esc(m.mealType)}</td>
    <td class="wrap-cell">${esc(m.dish)}</td>
    <td><b>${m.kcal}</b> kcal · 蛋白 ${m.protein}g</td>
    <td><span class="tag ${m.source==='agent'?'llm':''}">${esc(m.source)}</span></td>
  </tr>`).join('') || '<tr><td colspan="4" style="color:var(--muted)">暂无饮食入库记录</td></tr>';
}

loadData();
setInterval(loadData, 15000);
</script>
</body>
</html>
"""


@router.get("/", response_class=HTMLResponse)
@router.get("/dashboard", response_class=HTMLResponse)
async def dashboard_page(token: Optional[str] = Query(default=None)):
    _check_dashboard_token(token)
    return HTMLResponse(content=DASHBOARD_HTML)
