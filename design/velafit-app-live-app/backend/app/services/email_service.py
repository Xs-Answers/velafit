import json
import re
import secrets
import smtplib
from email.message import EmailMessage
from typing import Any, Dict

import httpx
from fastapi import HTTPException

from ..core.config import get_settings
from ..core.redis import cache

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
EMAIL_OTP_TTL_SECONDS = 300
EMAIL_OTP_COOLDOWN_SECONDS = 60
EMAIL_OTP_MAX_ATTEMPTS = 5


def normalize_email(raw: str) -> str:
    email = raw.strip().lower()
    if not EMAIL_RE.match(email) or len(email) > 128:
        raise HTTPException(status_code=400, detail="请输入有效的邮箱地址")
    return email


class EmailOtpService:
    """Passwordless Email 6-digit OTP service (Resend / SMTP / Sandbox Mock) with cooldown & brute-force protection."""

    CODE_PREFIX = "email_otp:"
    COOLDOWN_PREFIX = "email_otp_cd:"

    async def send_code(self, raw_email: str) -> Dict[str, Any]:
        email = normalize_email(raw_email)
        if await cache.get(f"{self.COOLDOWN_PREFIX}{email}"):
            raise HTTPException(status_code=429, detail="验证码发送过于频繁，请 60 秒后再试")

        code = f"{secrets.randbelow(900000) + 100000}"
        payload = json.dumps({"code": code, "attempts": 0})
        await cache.set_ex(f"{self.CODE_PREFIX}{email}", payload, ttl_seconds=EMAIL_OTP_TTL_SECONDS)
        await cache.set_ex(f"{self.COOLDOWN_PREFIX}{email}", "1", ttl_seconds=EMAIL_OTP_COOLDOWN_SECONDS)

        settings = get_settings()
        delivered_via = "mock"

        if settings.resend_api_key.strip():
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.post(
                        "https://api.resend.com/emails",
                        headers={"Authorization": f"Bearer {settings.resend_api_key.strip()}"},
                        json={
                            "from": settings.email_from,
                            "to": [email],
                            "subject": f"VelaFit 登录验证码：{code}",
                            "html": (
                                f"<div style='font-family:system-ui,sans-serif;padding:20px'>"
                                f"<h2 style='margin:0 0 12px'>VelaFit · 吃与练</h2>"
                                f"<p>你的一次性登录验证码为：</p>"
                                f"<div style='font-size:32px;font-weight:800;letter-spacing:6px;margin:16px 0;color:#4f6bf6'>{code}</div>"
                                f"<p style='color:#64748b;font-size:13px'>5 分钟内有效，请勿泄露给他人。</p></div>"
                            ),
                        },
                    )
                    if resp.is_success:
                        delivered_via = "resend"
                    elif not settings.email_mock_enabled:
                        raise HTTPException(status_code=502, detail=f"邮件发送失败: HTTP {resp.status_code}")
            except HTTPException:
                raise
            except Exception as exc:
                if not settings.email_mock_enabled:
                    raise HTTPException(status_code=502, detail=f"邮件网关异常: {exc}")

        elif settings.smtp_host.strip() and settings.smtp_user.strip():
            try:
                msg = EmailMessage()
                msg["Subject"] = f"VelaFit 登录验证码：{code}"
                msg["From"] = settings.email_from or settings.smtp_user
                msg["To"] = email
                msg.set_content(f"你的 VelaFit 登录验证码为：{code}（5 分钟内有效）。")
                with smtplib.SMTP(settings.smtp_host.strip(), settings.smtp_port, timeout=10) as server:
                    server.starttls()
                    server.login(settings.smtp_user.strip(), settings.smtp_password.strip())
                    server.send_message(msg)
                delivered_via = "smtp"
            except Exception as exc:
                if not settings.email_mock_enabled:
                    raise HTTPException(status_code=502, detail=f"SMTP 发送失败: {exc}")

        elif not settings.email_mock_enabled:
            raise HTTPException(status_code=503, detail="服务端尚未配置邮箱发送通道（RESEND_API_KEY 或 SMTP）")

        out: Dict[str, Any] = {
            "ok": True,
            "email": email,
            "expiresIn": EMAIL_OTP_TTL_SECONDS,
            "cooldown": EMAIL_OTP_COOLDOWN_SECONDS,
            "provider": delivered_via,
        }
        if settings.email_mock_enabled and delivered_via == "mock":
            out["debugCode"] = code
        return out

    async def verify_code(self, raw_email: str, code: str) -> str:
        email = normalize_email(raw_email)
        key = f"{self.CODE_PREFIX}{email}"
        stored_raw = await cache.get(key)
        if not stored_raw:
            raise HTTPException(status_code=400, detail="邮箱验证码已过期或未发送，请重新获取")

        data = json.loads(stored_raw)
        attempts = int(data.get("attempts", 0))
        if attempts >= EMAIL_OTP_MAX_ATTEMPTS:
            await cache.delete(key)
            raise HTTPException(status_code=429, detail="验证码错误次数过多，请重新获取")

        if str(data.get("code")) != code.strip():
            data["attempts"] = attempts + 1
            await cache.set_ex(key, json.dumps(data), ttl_seconds=EMAIL_OTP_TTL_SECONDS)
            raise HTTPException(status_code=400, detail="邮箱验证码不正确")

        await cache.delete(key)
        return email


email_otp_service = EmailOtpService()
