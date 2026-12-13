import json
import re
import secrets
from typing import Any, Dict

import httpx
from fastapi import HTTPException

from ..core.config import get_settings
from ..core.redis import cache

PHONE_RE = re.compile(r"^1[3-9]\d{9}$")
SMS_TTL_SECONDS = 300
SMS_COOLDOWN_SECONDS = 60
SMS_MAX_ATTEMPTS = 5


def normalize_cn_phone(raw: str) -> str:
    digits = re.sub(r"[\s\-+]", "", raw.strip())
    if digits.startswith("86") and len(digits) == 13:
        digits = digits[2:]
    if not PHONE_RE.match(digits):
        raise HTTPException(status_code=400, detail="请输入正确的 11 位中国大陆手机号")
    return digits


class SmsService:
    """Enterprise SMS verification code service with 60s cooldown, 5-min TTL, and brute-force protection."""

    CODE_PREFIX = "sms_code:"
    COOLDOWN_PREFIX = "sms_cooldown:"

    async def send_code(self, raw_phone: str) -> Dict[str, Any]:
        phone = normalize_cn_phone(raw_phone)
        if await cache.get(f"{self.COOLDOWN_PREFIX}{phone}"):
            raise HTTPException(status_code=429, detail="验证码发送过于频繁，请 60 秒后再试")

        code = f"{secrets.randbelow(900000) + 100000}"
        payload = json.dumps({"code": code, "attempts": 0})
        await cache.set_ex(f"{self.CODE_PREFIX}{phone}", payload, ttl_seconds=SMS_TTL_SECONDS)
        await cache.set_ex(f"{self.COOLDOWN_PREFIX}{phone}", "1", ttl_seconds=SMS_COOLDOWN_SECONDS)

        settings = get_settings()
        delivered_via = "mock"

        if settings.sms_webhook_url.strip():
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.post(
                        settings.sms_webhook_url.strip(),
                        json={"phone": phone, "code": code, "ttl": SMS_TTL_SECONDS},
                    )
                    if resp.is_success:
                        delivered_via = "webhook"
            except Exception as exc:
                if not settings.sms_mock_enabled:
                    raise HTTPException(status_code=502, detail=f"短信网关发送失败: {exc}")

        elif not settings.sms_mock_enabled:
            raise HTTPException(status_code=503, detail="服务端尚未配置正式短信通道（SMS_WEBHOOK_URL / 阿里云短信）")

        out: Dict[str, Any] = {
            "ok": True,
            "phone": phone,
            "expiresIn": SMS_TTL_SECONDS,
            "cooldown": SMS_COOLDOWN_SECONDS,
            "provider": delivered_via,
        }
        if settings.sms_mock_enabled and delivered_via == "mock":
            out["debugCode"] = code
        return out

    async def verify_code(self, raw_phone: str, code: str) -> str:
        phone = normalize_cn_phone(raw_phone)
        key = f"{self.CODE_PREFIX}{phone}"
        stored_raw = await cache.get(key)
        if not stored_raw:
            raise HTTPException(status_code=400, detail="验证码已过期或未发送，请重新获取")

        data = json.loads(stored_raw)
        attempts = int(data.get("attempts", 0))
        if attempts >= SMS_MAX_ATTEMPTS:
            await cache.delete(key)
            raise HTTPException(status_code=429, detail="验证码错误次数过多，请重新获取")

        if str(data.get("code")) != code.strip():
            data["attempts"] = attempts + 1
            await cache.set_ex(key, json.dumps(data), ttl_seconds=SMS_TTL_SECONDS)
            raise HTTPException(status_code=400, detail="短信验证码不正确")

        # One-time use: burn immediately upon verification
        await cache.delete(key)
        return phone


sms_service = SmsService()
