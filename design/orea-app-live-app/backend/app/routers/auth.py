from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database import get_db
from ..repositories.orea_repo import OreaRepository
from ..schemas.dto import (
    GuestLoginRequest,
    LoginRequest,
    LogoutRequest,
    RefreshTokenRequest,
    RegisterRequest,
    SmsLoginRequest,
    SmsSendRequest,
    WeChatLoginRequest,
)
from ..services.auth_service import AuthService, serialize_user
from ..services.sms_service import sms_service
from ..services.wechat_client import wechat_client
from .deps import rate_limit, require_auth_payload

router = APIRouter(tags=["Auth"])


@router.post("/api/auth/register")
@router.post("/api/v1/auth/register")
async def auth_register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).register(
        payload.username, payload.password, payload.nickname, payload.deviceInfo
    )


@router.post("/api/auth/login")
@router.post("/api/v1/auth/login")
async def auth_login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).login(payload.username, payload.password, payload.deviceInfo)


@router.post("/api/auth/guest")
@router.post("/api/v1/auth/guest")
async def auth_guest(payload: GuestLoginRequest, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).guest_login(payload.deviceId, payload.nickname, payload.deviceInfo)


@router.post("/api/auth/refresh")
@router.post("/api/v1/auth/refresh")
async def auth_refresh(payload: RefreshTokenRequest, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).refresh(payload.refreshToken, payload.deviceInfo)


@router.post("/api/auth/logout")
@router.post("/api/v1/auth/logout")
async def auth_logout(
    payload: LogoutRequest,
    token_payload: Dict[str, Any] = Depends(require_auth_payload),
    db: AsyncSession = Depends(get_db),
):
    return await AuthService(db).logout(
        str(token_payload["sub"]), payload.refreshToken, payload.revokeAll
    )


@router.get("/api/auth/me")
@router.get("/api/v1/auth/me")
async def auth_me(
    token_payload: Dict[str, Any] = Depends(require_auth_payload),
    db: AsyncSession = Depends(get_db),
):
    user = await OreaRepository(db).get_user_by_id(str(token_payload["sub"]))
    if not user:
        raise HTTPException(status_code=401, detail="用户不存在")
    return {"ok": True, "user": serialize_user(user)}


@router.get("/api/auth/wechat/config")
@router.get("/api/v1/auth/wechat/config")
async def wechat_config(scene: str = Query(default="app", pattern="^(app|web|mini|mock)$")):
    return await wechat_client.create_authorize_config(scene)


@router.post("/api/auth/wechat/login")
@router.post("/api/v1/auth/wechat/login")
async def wechat_login(payload: WeChatLoginRequest, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).wechat_login(
        code=payload.code,
        scene=payload.scene,
        state=payload.state,
        mock_nickname=payload.mockNickname,
        device_info=payload.deviceInfo,
    )


@router.post("/api/auth/sms/send", dependencies=[Depends(rate_limit("sms_send", 10, 600))])
@router.post("/api/v1/auth/sms/send", dependencies=[Depends(rate_limit("sms_send", 10, 600))])
async def sms_send(payload: SmsSendRequest):
    return await sms_service.send_code(payload.phone)


@router.post("/api/auth/sms/login")
@router.post("/api/v1/auth/sms/login")
async def sms_login(payload: SmsLoginRequest, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).sms_login(
        phone=payload.phone,
        code=payload.code,
        nickname=payload.nickname,
        device_info=payload.deviceInfo,
    )


@router.post("/api/auth/sms/bind")
@router.post("/api/v1/auth/sms/bind")
async def sms_bind(
    payload: SmsLoginRequest,
    token_payload: Dict[str, Any] = Depends(require_auth_payload),
    db: AsyncSession = Depends(get_db),
):
    return await AuthService(db).sms_login(
        phone=payload.phone,
        code=payload.code,
        nickname=payload.nickname,
        device_info=payload.deviceInfo,
        bind_to_user_id=str(token_payload["sub"]),
    )


@router.post("/api/auth/wechat/bind")
@router.post("/api/v1/auth/wechat/bind")
async def wechat_bind(
    payload: WeChatLoginRequest,
    token_payload: Dict[str, Any] = Depends(require_auth_payload),
    db: AsyncSession = Depends(get_db),
):
    """Upgrade a guest or password account by binding WeChat OAuth identity while keeping all data."""
    return await AuthService(db).wechat_login(
        code=payload.code,
        scene=payload.scene,
        state=payload.state,
        mock_nickname=payload.mockNickname,
        device_info=payload.deviceInfo,
        bind_to_user_id=str(token_payload["sub"]),
    )
