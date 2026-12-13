import time
import uuid
from collections import deque
from typing import Optional
from .config import get_settings

try:
    import redis.asyncio as aioredis
except Exception:  # pragma: no cover
    aioredis = None


class StateCache:
    """Async Redis wrapper (supports redis:// & Upstash rediss:// TLS) with automatic in-memory fallback."""

    def __init__(self) -> None:
        self._client = None
        self._memory: dict[str, tuple[str, float]] = {}
        self._windows: dict[str, deque[float]] = {}

    async def _get_client(self):
        settings = get_settings()
        if not settings.redis_url or aioredis is None:
            return None
        if self._client is None:
            self._client = aioredis.from_url(
                settings.redis_url.strip(),
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=3,
                socket_timeout=3,
                health_check_interval=30,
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

    async def check_rate_limit(
        self, key: str, limit: int, window_seconds: int
    ) -> tuple[bool, int, int]:
        """
        Sliding-window rate limiter using Redis ZSET (ZREMRANGEBYSCORE + ZCARD + ZADD + EXPIRE).
        Returns: (allowed, remaining, retry_after_seconds)
        """
        now = time.time()
        window_start = now - window_seconds
        rkey = f"rl:{key}"

        client = await self._get_client()
        if client is not None:
            try:
                pipe = client.pipeline(transaction=True)
                pipe.zremrangebyscore(rkey, 0, window_start)
                pipe.zcard(rkey)
                _, current_count = await pipe.execute()
                if int(current_count) >= limit:
                    oldest = await client.zrange(rkey, 0, 0, withscores=True)
                    retry = max(1, int(window_seconds - (now - oldest[0][1]))) if oldest else window_seconds
                    return False, 0, retry
                member = f"{now}:{uuid.uuid4().hex[:8]}"
                pipe2 = client.pipeline(transaction=True)
                pipe2.zadd(rkey, {member: now})
                pipe2.expire(rkey, window_seconds + 5)
                await pipe2.execute()
                remaining = max(0, limit - int(current_count) - 1)
                return True, remaining, 0
            except Exception:
                pass

        # In-memory exact sliding-window fallback
        dq = self._windows.setdefault(rkey, deque())
        while dq and dq[0] <= window_start:
            dq.popleft()
        if len(dq) >= limit:
            retry = max(1, int(window_seconds - (now - dq[0])))
            return False, 0, retry
        dq.append(now)
        return True, max(0, limit - len(dq)), 0

    async def ping(self) -> bool:
        client = await self._get_client()
        if client is None:
            return False
        try:
            return bool(await client.ping())
        except Exception:
            return False


cache = StateCache()
