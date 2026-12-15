from typing import Any, Dict, Optional
from fastapi import Header, HTTPException, Query, Request, Response

from ..core.config import get_settings
from ..core.redis import cache
from ..core.security import decode_access_token


def rate_limit(scope: str, limit: int, window_seconds: int):
    """FastAPI dependency enforcing distributed Redis ZSET sliding-window rate limiting."""

    async def _dependency(
        request: Request,
        response: Response,
        authorization: Optional[str] = Header(default=None),
    ) -> None:
        identity = request.client.host if request.client else "unknown"
        if authorization and authorization.lower().startswith("bearer "):
            payload = decode_access_token(authorization[7:].strip())
            if payload and payload.get("sub"):
                identity = f"u:{payload['sub']}"
        allowed, remaining, retry_after = await cache.check_rate_limit(
            f"{scope}:{identity}", limit=limit, window_seconds=window_seconds
        )
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail=f"请求过于频繁（{scope} 限流：{limit}次/{window_seconds}秒），请 {retry_after} 秒后再试",
                headers={"Retry-After": str(retry_after)},
            )

    return _dependency


def resolve_user_id(
    authorization: Optional[str] = Header(default=None),
    userId: Optional[str] = Query(default=None),
) -> str:
    """Resolve authenticated user_id from Bearer JWT; respects REQUIRE_AUTH in production."""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        payload = decode_access_token(token)
        if not payload or not payload.get("sub"):
            raise HTTPException(status_code=401, detail="登录已失效，请重新登录")
        return str(payload["sub"])
    if get_settings().require_auth:
        raise HTTPException(status_code=401, detail="请先登录后再访问")
    return userId or "default"


def require_auth_payload(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="缺少 Authorization Bearer Token")
    payload = decode_access_token(authorization[7:].strip())
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Token 无效或已过期")
    return payload
