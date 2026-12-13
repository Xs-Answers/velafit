import time
from typing import Optional
from .config import get_settings

try:
    import redis.asyncio as aioredis
except Exception:  # pragma: no cover
    aioredis = None


class StateCache:
    """Async Redis wrapper with automatic in-memory TTL fallback for local dev."""

    def __init__(self) -> None:
        self._client = None
        self._memory: dict[str, tuple[str, float]] = {}

    async def _get_client(self):
        settings = get_settings()
        if not settings.redis_url or aioredis is None:
            return None
        if self._client is None:
            self._client = aioredis.from_url(
                settings.redis_url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=2,
            )
        return self._client

    def _gc_memory(self) -> None:
        now = time.time()
        expired = [k for k, (_, exp) in self._memory.items() if exp <= now]
        for k in expired:
            self._memory.pop(k, None)

    async def set_ex(self, key: str, value: str, ttl_seconds: int) -> None:
        client = await self._get_client()
        if client is not None:
            try:
                await client.setex(key, ttl_seconds, value)
                return
            except Exception:
                pass
        self._gc_memory()
        self._memory[key] = (value, time.time() + ttl_seconds)

    async def get(self, key: str) -> Optional[str]:
        client = await self._get_client()
        if client is not None:
            try:
                return await client.get(key)
            except Exception:
                pass
        self._gc_memory()
        entry = self._memory.get(key)
        if not entry:
            return None
        val, exp = entry
        if exp <= time.time():
            self._memory.pop(key, None)
            return None
        return val

    async def pop(self, key: str) -> Optional[str]:
        val = await self.get(key)
        if val is not None:
            await self.delete(key)
        return val

    async def delete(self, key: str) -> None:
        client = await self._get_client()
        if client is not None:
            try:
                await client.delete(key)
                return
            except Exception:
                pass
        self._memory.pop(key, None)

    async def ping(self) -> bool:
        client = await self._get_client()
        if client is None:
            return False
        try:
            return bool(await client.ping())
        except Exception:
            return False


cache = StateCache()
