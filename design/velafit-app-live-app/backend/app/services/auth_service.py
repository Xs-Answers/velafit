import uuid
from typing import Any, Dict, Optional

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    utcnow,
    verify_password,
)
from ..models.entities import User, UserOAuthIdentity, UserProfile
from ..repositories.velafit_repo import VelaFitRepository
from .email_service import email_otp_service
from .sms_service import sms_service
from .wechat_client import wechat_client


def serialize_user(user: User) -> Dict[str, Any]:
    joined_days = max(1, (utcnow() - user.created_at).days + 1)
    providers = [ident.provider for ident in (user.identities or [])]
    primary_username = user.id
    phone_number = None
    email_addr = None
    for ident in (user.identities or []):
        if ident.provider == "email":
            email_addr = ident.identifier
            primary_username = ident.identifier
        elif ident.provider == "phone":
            phone_number = ident.identifier
            if not email_addr:
                primary_username = ident.identifier
        elif ident.provider == "password" and not email_addr and not phone_number:
            primary_username = ident.identifier
        elif primary_username == user.id:
            primary_username = ident.identifier
    return {
        "id": user.id,
        "username": primary_username,
        "email": email_addr,
        "phone": phone_number,
        "nickname": user.nickname,
        "avatarUrl": user.avatar_url,
        "isGuest": user.is_guest,
        "providers": providers,
        "emailBound": bool(email_addr),
        "phoneBound": bool(phone_number),
        "wechatBound": any(p.startswith("wechat") for p in providers),
        "joinedDays": joined_days,
        "createdAt": user.created_at.isoformat() + "Z",
    }


class AuthService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = VelaFitRepository(db)

    async def _issue_token_pair(
        self, user: User, username: str, provider: str, device_info: Optional[str] = None
    ) -> Dict[str, Any]:
        access_token, expires_in = create_access_token(
            user_id=user.id, username=username, is_guest=user.is_guest, provider=provider
        )
        raw_refresh, token_hash, expires_at = generate_refresh_token()
        await self.repo.save_refresh_token(
            user_id=user.id, token_hash=token_hash, expires_at=expires_at, device_info=device_info
        )
        await self.db.commit()
        reloaded = await self.repo.get_user_by_id(user.id)
        return {
            "ok": True,
            "token": access_token,
            "accessToken": access_token,
            "refreshToken": raw_refresh,
            "tokenType": "Bearer",
            "expiresIn": expires_in,
            "user": serialize_user(reloaded or user),
        }

    async def register(
        self, username: str, password: str, nickname: Optional[str] = None, device_info: Optional[str] = None
    ) -> Dict[str, Any]:
        uname = username.strip().lower()
        if await self.repo.find_identity("password", uname):
            raise HTTPException(status_code=409, detail="该账号已注册，请直接登录")
        uid = f"u_{uuid.uuid4().hex[:16]}"
        user = User(id=uid, nickname=(nickname or "").strip() or uname, is_guest=False)
        self.db.add(user)
        self.db.add(UserProfile(user_id=uid))
        self.db.add(
            UserOAuthIdentity(
                user_id=uid,
                provider="password",
                identifier=uname,
                credential_hash=hash_password(password),
            )
        )
        await self.db.flush()
        return await self._issue_token_pair(user, uname, "password", device_info)

    async def login(
        self, username: str, password: str, device_info: Optional[str] = None
    ) -> Dict[str, Any]:
        uname = username.strip().lower()
        ident = await self.repo.find_identity("password", uname)
        if not ident or not ident.credential_hash or not verify_password(password, ident.credential_hash):
            raise HTTPException(status_code=401, detail="账号或密码不正确")
        return await self._issue_token_pair(ident.user, uname, "password", device_info)

    async def guest_login(
        self, device_id: Optional[str] = None, nickname: Optional[str] = "访客", device_info: Optional[str] = None
    ) -> Dict[str, Any]:
        dev_key = (device_id or uuid.uuid4().hex[:12]).strip().lower()
        ident = await self.repo.find_identity("guest", dev_key)
        if ident:
            return await self._issue_token_pair(ident.user, f"guest_{dev_key}", "guest", device_info)

        uid = f"g_{uuid.uuid4().hex[:16]}"
        user = User(id=uid, nickname=(nickname or "访客").strip() or "访客", is_guest=True)
        self.db.add(user)
        self.db.add(UserProfile(user_id=uid))
        self.db.add(UserOAuthIdentity(user_id=uid, provider="guest", identifier=dev_key))
        await self.db.flush()
        return await self._issue_token_pair(user, f"guest_{dev_key}", "guest", device_info)

    async def wechat_login(
        self,
        code: str,
        scene: str = "app",
        state: Optional[str] = None,
        mock_nickname: Optional[str] = None,
        device_info: Optional[str] = None,
        bind_to_user_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        wx = await wechat_client.exchange_code(
            code=code, scene=scene, state=state, mock_nickname=mock_nickname
        )
        provider = wx["provider"]
        openid = wx["openid"]
        unionid = wx.get("unionid")

        # Lookup existing identity by unionid first, then (provider, openid)
        ident = await self.repo.find_identity_by_union_id(unionid) if unionid else None
        if not ident:
            ident = await self.repo.find_identity(provider, openid)

        is_new_user = False
        if bind_to_user_id:
            # Guest upgrade or bind WeChat to current logged-in account
            if ident and ident.user_id != bind_to_user_id:
                raise HTTPException(status_code=409, detail="该微信号已绑定其他 VelaFit 账号")
            user = await self.repo.get_user_by_id(bind_to_user_id)
            if not user:
                raise HTTPException(status_code=404, detail="当前用户不存在")
            user.is_guest = False
            if wx.get("nickname") and (not user.nickname or user.nickname == "访客"):
                user.nickname = wx["nickname"]
            if wx.get("avatar_url") and not user.avatar_url:
                user.avatar_url = wx["avatar_url"]
            if not ident:
                self.db.add(
                    UserOAuthIdentity(
                        user_id=user.id,
                        provider=provider,
                        identifier=openid,
                        union_id=unionid,
                        raw_profile=wx.get("raw") or {},
                    )
                )
            await self.db.flush()
        elif ident:
            user = ident.user
            if wx.get("avatar_url") and not user.avatar_url:
                user.avatar_url = wx["avatar_url"]
        else:
            is_new_user = True
            uid = f"wx_{uuid.uuid4().hex[:16]}"
            user = User(
                id=uid,
                nickname=wx.get("nickname") or "微信用户",
                avatar_url=wx.get("avatar_url"),
                is_guest=False,
            )
            self.db.add(user)
            self.db.add(UserProfile(user_id=uid))
            self.db.add(
                UserOAuthIdentity(
                    user_id=uid,
                    provider=provider,
                    identifier=openid,
                    union_id=unionid,
                    raw_profile=wx.get("raw") or {},
                )
            )
            await self.db.flush()

        res = await self._issue_token_pair(user, openid, provider, device_info)
        res["isNewUser"] = is_new_user
        return res

    async def sms_login(
        self,
        phone: str,
        code: str,
        nickname: Optional[str] = None,
        device_info: Optional[str] = None,
        bind_to_user_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        verified_phone = await sms_service.verify_code(phone, code)
        ident = await self.repo.find_identity("phone", verified_phone)
        is_new_user = False

        if bind_to_user_id:
            if ident and ident.user_id != bind_to_user_id:
                raise HTTPException(status_code=409, detail="该手机号已绑定其他 VelaFit 账号")
            user = await self.repo.get_user_by_id(bind_to_user_id)
            if not user:
                raise HTTPException(status_code=404, detail="当前用户不存在")
            user.is_guest = False
            if not ident:
                self.db.add(
                    UserOAuthIdentity(
                        user_id=user.id,
                        provider="phone",
                        identifier=verified_phone,
                    )
                )
            await self.db.flush()
        elif ident:
            user = ident.user
        else:
            is_new_user = True
            uid = f"p_{uuid.uuid4().hex[:16]}"
            default_nick = (nickname or "").strip() or f"VelaFit_{verified_phone[-4:]}"
            user = User(id=uid, nickname=default_nick, is_guest=False)
            self.db.add(user)
            self.db.add(UserProfile(user_id=uid))
            self.db.add(
                UserOAuthIdentity(
                    user_id=uid,
                    provider="phone",
                    identifier=verified_phone,
                )
            )
            await self.db.flush()

        res = await self._issue_token_pair(user, verified_phone, "phone", device_info)
        res["isNewUser"] = is_new_user
        return res

    async def email_login(
        self,
        email: str,
        code: str,
        nickname: Optional[str] = None,
        device_info: Optional[str] = None,
        bind_to_user_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Passwordless Email OTP login or seamless guest-to-formal account upgrade (zero data loss)."""
        verified_email = await email_otp_service.verify_code(email, code)
        ident = await self.repo.find_identity("email", verified_email)
        is_new_user = False
        upgraded_from_guest = False

        if bind_to_user_id:
            if ident and ident.user_id != bind_to_user_id:
                raise HTTPException(status_code=409, detail="该邮箱已绑定其他 VelaFit 账号")
            user = await self.repo.get_user_by_id(bind_to_user_id)
            if not user:
                raise HTTPException(status_code=404, detail="当前用户不存在")
            if user.is_guest:
                upgraded_from_guest = True
                user.is_guest = False
                if not user.nickname or user.nickname == "访客":
                    user.nickname = (nickname or "").strip() or verified_email.split("@")[0]
            if not ident:
                self.db.add(
                    UserOAuthIdentity(
                        user_id=user.id,
                        provider="email",
                        identifier=verified_email,
                    )
                )
            await self.db.flush()
        elif ident:
            user = ident.user
        else:
            is_new_user = True
            uid = f"e_{uuid.uuid4().hex[:16]}"
            default_nick = (nickname or "").strip() or verified_email.split("@")[0]
            user = User(id=uid, nickname=default_nick, is_guest=False)
            self.db.add(user)
            self.db.add(UserProfile(user_id=uid))
            self.db.add(
                UserOAuthIdentity(
                    user_id=uid,
                    provider="email",
                    identifier=verified_email,
                )
            )
            await self.db.flush()

        res = await self._issue_token_pair(user, verified_email, "email", device_info)
        res["isNewUser"] = is_new_user
        res["upgradedFromGuest"] = upgraded_from_guest
        return res

    async def list_devices(self, user_id: str) -> Dict[str, Any]:
        rows = await self.repo.list_active_refresh_tokens(user_id)
        return {
            "ok": True,
            "devices": [
                {
                    "id": r.id,
                    "deviceInfo": r.device_info or "未知设备",
                    "createdAt": r.created_at.isoformat() + "Z",
                    "expiresAt": r.expires_at.isoformat() + "Z",
                }
                for r in rows
            ],
        }

    async def revoke_device(self, user_id: str, token_id: str) -> Dict[str, Any]:
        revoked = await self.repo.revoke_refresh_token_by_id(user_id, token_id)
        await self.db.commit()
        return {"ok": True, "revoked": revoked}

    async def refresh(self, raw_refresh_token: str, device_info: Optional[str] = None) -> Dict[str, Any]:
        token_hash = hash_refresh_token(raw_refresh_token)
        rec = await self.repo.get_refresh_token(token_hash)
        if not rec:
            raise HTTPException(status_code=401, detail="Refresh Token 无效")
        if rec.revoked_at is not None:
            # Reuse detection: revoke all sessions of this user
            await self.repo.revoke_all_user_tokens(rec.user_id)
            await self.db.commit()
            raise HTTPException(status_code=401, detail="检测到 Refresh Token 异常重放，已安全登出所有设备")
        if rec.expires_at < utcnow():
            raise HTTPException(status_code=401, detail="登录已过期，请重新登录")

        rec.revoked_at = utcnow()
        user = await self.repo.get_user_by_id(rec.user_id)
        if not user or not user.is_active:
            raise HTTPException(status_code=401, detail="用户不存在或已停用")
        return await self._issue_token_pair(user, user.id, "refresh", device_info or rec.device_info)

    async def logout(self, user_id: str, raw_refresh_token: Optional[str] = None, revoke_all: bool = False) -> Dict[str, Any]:
        if revoke_all:
            await self.repo.revoke_all_user_tokens(user_id)
        elif raw_refresh_token:
            rec = await self.repo.get_refresh_token(hash_refresh_token(raw_refresh_token))
            if rec and rec.user_id == user_id and rec.revoked_at is None:
                rec.revoked_at = utcnow()
        await self.db.commit()
        return {"ok": True}
