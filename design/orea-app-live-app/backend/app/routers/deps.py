from typing import Any, Dict, Optional
from fastapi import Header, HTTPException, Query

from ..core.config import get_settings
from ..core.security import decode_access_token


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
