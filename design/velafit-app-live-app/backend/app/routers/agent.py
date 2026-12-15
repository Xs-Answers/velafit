from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database import get_db
from ..repositories.velafit_repo import VelaFitRepository, plan_record_to_dict
from ..schemas.dto import AgentChatRequest, ApplyPlanRequest
from ..agent.contracts import AgentRequestConflict
from ..services.agent_service import AgentService
from .deps import rate_limit, resolve_user_id

router = APIRouter(tags=["VelaFit Coach Agent"])


@router.post("/api/agent/chat", dependencies=[Depends(rate_limit("agent_chat", 20, 60))])
@router.post("/api/v1/agent/chat", dependencies=[Depends(rate_limit("agent_chat", 20, 60))])
async def agent_chat(
    payload: AgentChatRequest,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    date_str = payload.selectedDate or (payload.context or {}).get("selectedDate")
    try:
        return await AgentService(db).chat(
            user_id=uid,
            message=payload.effective_message,
            image=payload.image,
            session_id=payload.sessionId,
            selected_date=date_str,
            mode=payload.mode,
            request_id=payload.requestId,
        )
    except AgentRequestConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/api/agent/chat/stream", dependencies=[Depends(rate_limit("agent_chat", 20, 60))])
@router.post("/api/v1/agent/chat/stream", dependencies=[Depends(rate_limit("agent_chat", 20, 60))])
async def agent_chat_stream(
    payload: AgentChatRequest,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Server-Sent Events (SSE) streaming endpoint for real-time tool progress and reply streaming."""
    date_str = payload.selectedDate or (payload.context or {}).get("selectedDate")
    gen = AgentService(db).chat_stream(
        user_id=uid,
        message=payload.effective_message,
        image=payload.image,
        session_id=payload.sessionId,
        selected_date=date_str,
        mode=payload.mode,
        request_id=payload.requestId,
    )
    return StreamingResponse(
        gen,
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/api/agent/sessions")
@router.get("/api/v1/agent/sessions")
async def list_sessions(
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    rows = await VelaFitRepository(db).list_agent_sessions(uid)
    return {
        "ok": True,
        "sessions": [
            {
                "id": s.id,
                "title": s.title,
                "createdAt": s.created_at.isoformat() + "Z",
                "updatedAt": s.updated_at.isoformat() + "Z",
            }
            for s in rows
        ],
    }


@router.get("/api/agent/sessions/{session_id}/messages")
@router.get("/api/v1/agent/sessions/{session_id}/messages")
async def get_session_messages(
    session_id: str,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    rows = await VelaFitRepository(db).get_session_messages(uid, session_id)
    return {
        "ok": True,
        "sessionId": session_id,
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "actions": m.actions_json or [],
                "toolCalls": m.tool_calls_json or [],
                "provider": m.provider,
                "model": m.model,
                "latencyMs": m.latency_ms,
                "createdAt": m.created_at.isoformat() + "Z",
            }
            for m in rows
        ],
    }


@router.post("/api/agent/apply-plan")
@router.post("/api/v1/agent/apply-plan")
async def apply_agent_plan(
    payload: ApplyPlanRequest,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    if not payload.plan or not payload.plan.get("days"):
        raise HTTPException(status_code=400, detail="无效的训练计划数据")
    repo = VelaFitRepository(db)
    saved = await repo.save_workout_plan(uid, payload.plan, source="agent", activate=True)
    await db.commit()
    return {"ok": True, "plan": plan_record_to_dict(saved)}


@router.get("/api/agent/memories")
@router.get("/api/v1/agent/memories")
async def list_user_memories(
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    rows = await VelaFitRepository(db).list_user_memories(uid)
    return {
        "ok": True,
        "memories": [
            {
                "id": m.id,
                "category": m.category,
                "key": m.memory_key,
                "content": m.content,
                "confidence": m.confidence,
                "source": m.source,
                "updatedAt": m.updated_at.isoformat() + "Z",
            }
            for m in rows
        ],
    }


@router.delete("/api/agent/memories/{memory_id}")
@router.delete("/api/v1/agent/memories/{memory_id}")
async def delete_user_memory(
    memory_id: int,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    deleted = await VelaFitRepository(db).delete_user_memory(uid, memory_id)
    await db.commit()
    return {"ok": True, "deleted": deleted}
