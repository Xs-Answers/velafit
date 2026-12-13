import hashlib
import secrets
from typing import Any, Dict, Optional
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException

from ..core.config import get_settings
from ..core.redis import cache


class WeChatOAuthClient:
    """WeChat Open Platform OAuth2 client supporting App / Web / MiniProgram + Sandbox Mock."""

    STATE_PREFIX = "wx_oauth_state:"

    async def create_authorize_config(self, scene: str = "app") -> Dict[str, Any]:
        settings = get_settings()
        state = secrets.token_urlsafe(24)
        await cache.set_ex(f"{self.STATE_PREFIX}{state}", scene, ttl_seconds=600)

        app_id = self._pick_credentials(scene)[0]
        authorize_url = ""
        if app_id and scene == "web" and settings.wechat_redirect_uri:
            qs = urlencode(
                {
                    "appid": app_id,
                    "redirect_uri": settings.wechat_redirect_uri,
                    "response_type": "code",
                    "scope": "snsapi_login",
                    "state": state,
                }
            )
            authorize_url = f"https://open.weixin.qq.com/connect/qrconnect?{qs}#wechat_redirect"

        return {
            "ok": True,
            "scene": scene,
            "appId": app_id,
            "configured": bool(app_id),
            "mockEnabled": settings.wechat_mock_enabled,
            "state": state,
            "authorizeUrl": authorize_url,
        }

    def _pick_credentials(self, scene: str) -> tuple[str, str]:
        s = get_settings()
        if scene == "web":
            return (s.wechat_web_app_id or s.wechat_app_id).strip(), (s.wechat_web_app_secret or s.wechat_app_secret).strip()
        if scene == "mini":
            return (s.wechat_mini_app_id or s.wechat_app_id).strip(), (s.wechat_mini_app_secret or s.wechat_app_secret).strip()
        return s.wechat_app_id.strip(), s.wechat_app_secret.strip()

    async def exchange_code(
        self, code: str, scene: str = "app", state: Optional[str] = None, mock_nickname: Optional[str] = None
    ) -> Dict[str, Any]:
        settings = get_settings()

        # Verify CSRF state if supplied
        if state:
            saved = await cache.pop(f"{self.STATE_PREFIX}{state}")
            if saved is None and not (scene == "mock" and settings.wechat_mock_enabled):
                raise HTTPException(status_code=400, detail="微信授权 state 已过期或无效，请重新发起登录")

        app_id, app_secret = self._pick_credentials(scene)

        # Sandbox mock mode when developer hasn't bound official WeChat Open Platform credentials yet
        if scene == "mock" or (not app_id or not app_secret):
            if not settings.wechat_mock_enabled:
                raise HTTPException(status_code=503, detail="服务端尚未配置微信 AppID/AppSecret")
            digest = hashlib.sha256(f"wx_mock:{code}".encode("utf-8")).hexdigest()[:16]
            nick = (mock_nickname or "").strip() or f"微信用户_{digest[:4].upper()}"
            return {
                "openid": f"wx_mock_openid_{digest}",
                "unionid": f"wx_mock_union_{digest}",
                "nickname": nick,
                "avatar_url": None,
                "provider": "wechat_mock",
                "raw": {"mock": True, "code": code, "scene": scene},
            }

        async with httpx.AsyncClient(timeout=10.0) as client:
            if scene == "mini":
                resp = await client.get(
                    "https://api.weixin.qq.com/sns/jscode2session",
                    params={
                        "appid": app_id,
                        "secret": app_secret,
                        "js_code": code,
                        "grant_type": "authorization_code",
                    },
                )
                data = resp.json()
                if data.get("errcode"):
                    raise HTTPException(status_code=401, detail=f"微信小程序授权失败: {data.get('errmsg')}")
                openid = str(data["openid"])
                return {
                    "openid": openid,
                    "unionid": data.get("unionid"),
                    "nickname": f"微信用户_{openid[-4:]}",
                    "avatar_url": None,
                    "provider": "wechat_mini",
                    "raw": data,
                }

            # App / Web OAuth2: code -> access_token + openid + unionid
            tok_resp = await client.get(
                "https://api.weixin.qq.com/sns/oauth2/access_token",
                params={
                    "appid": app_id,
                    "secret": app_secret,
                    "code": code,
                    "grant_type": "authorization_code",
                },
            )
            tok_data = tok_resp.json()
            if tok_data.get("errcode") or not tok_data.get("openid"):
                raise HTTPException(
                    status_code=401,
                    detail=f"微信授权换取 Token 失败: {tok_data.get('errmsg', 'invalid code')}",
                )

            openid = str(tok_data["openid"])
            unionid = tok_data.get("unionid")
            wx_token = tok_data.get("access_token")
            nickname = f"微信用户_{openid[-4:]}"
            avatar_url = None
            raw_profile = dict(tok_data)

            if wx_token:
                try:
                    info_resp = await client.get(
                        "https://api.weixin.qq.com/sns/userinfo",
                        params={"access_token": wx_token, "openid": openid, "lang": "zh_CN"},
                    )
                    info_data = info_resp.json()
                    if not info_data.get("errcode"):
                        nickname = info_data.get("nickname") or nickname
                        avatar_url = info_data.get("headimgurl") or None
                        unionid = info_data.get("unionid") or unionid
                        raw_profile["userinfo"] = info_data
                except Exception:
                    pass

            return {
                "openid": openid,
                "unionid": unionid,
                "nickname": nickname,
                "avatar_url": avatar_url,
                "provider": f"wechat_{scene}",
                "raw": raw_profile,
            }


wechat_client = WeChatOAuthClient()
