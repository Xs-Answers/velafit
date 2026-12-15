"""
VelaFit 异步并发压测脚本（零第三方 Locust 依赖，直接基于 asyncio + httpx 测真实 QPS / P50 / P95 / P99）。

示例：
  python -m backend.evals.load_test --base-url https://velafit-api-835458249533.asia-east1.run.app --concurrency 20 --requests 100
"""

import argparse
import asyncio
import statistics
import time
from typing import Dict, List

import httpx


def _pct(vals: List[int], p: float) -> int:
    if not vals:
        return 0
    s = sorted(vals)
    idx = min(len(s) - 1, max(0, int(round((p / 100.0) * (len(s) - 1)))))
    return s[idx]


async def benchmark_endpoint(
    client: httpx.AsyncClient,
    name: str,
    method: str,
    path: str,
    concurrency: int,
    total_requests: int,
) -> Dict:
    sem = asyncio.Semaphore(concurrency)
    latencies: List[int] = []
    ok_count = 0
    err_count = 0

    async def one_req():
        nonlocal ok_count, err_count
        async with sem:
            t0 = time.perf_counter()
            try:
                r = await client.request(method, path)
                ms = int((time.perf_counter() - t0) * 1000)
                latencies.append(ms)
                if 200 <= r.status_code < 400:
                    ok_count += 1
                else:
                    err_count += 1
            except Exception:
                err_count += 1

    t_start = time.perf_counter()
    await asyncio.gather(*(one_req() for _ in range(total_requests)))
    elapsed = max(0.001, time.perf_counter() - t_start)

    return {
        "name": name,
        "requests": total_requests,
        "concurrency": concurrency,
        "ok": ok_count,
        "errors": err_count,
        "errorRatePct": round((err_count / max(1, total_requests)) * 100, 2),
        "qps": round(total_requests / elapsed, 1),
        "avgMs": round(statistics.mean(latencies)) if latencies else 0,
        "p50Ms": _pct(latencies, 50),
        "p95Ms": _pct(latencies, 95),
        "p99Ms": _pct(latencies, 99),
    }


async def run_suite(base_url: str, concurrency: int, total_requests: int) -> List[Dict]:
    limits = httpx.Limits(max_connections=concurrency + 10, max_keepalive_connections=concurrency)
    async with httpx.AsyncClient(base_url=base_url.rstrip("/"), timeout=20.0, limits=limits) as client:
        # Warmup
        await client.get("/api/v1/health")
        results = []
        results.append(
            await benchmark_endpoint(client, "GET /api/v1/health (PostgreSQL COUNT)", "GET", "/api/v1/health", concurrency, total_requests)
        )
        results.append(
            await benchmark_endpoint(client, "GET /api/v1/foods?q=鸡胸肉 (In-Memory Search)", "GET", "/api/v1/foods?q=鸡胸肉&limit=10", concurrency, total_requests)
        )
        results.append(
            await benchmark_endpoint(client, "GET /api/v1/admin/overview (Multi-Table PG Agg)", "GET", "/api/v1/admin/overview", concurrency, max(20, total_requests // 2))
        )
        return results


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="https://velafit-api-835458249533.asia-east1.run.app")
    parser.add_argument("--concurrency", type=int, default=20)
    parser.add_argument("--requests", type=int, default=80)
    args = parser.parse_args()

    res = asyncio.run(run_suite(args.base_url, args.concurrency, args.requests))
    print(f"=== VelaFit Live Load Test ({args.base_url}) | Concurrency={args.concurrency} ===")
    for r in res:
        print(
            f"  {r['name']}: QPS={r['qps']} | OK={r['ok']}/{r['requests']} (Err {r['errorRatePct']}%) "
            f"| Avg={r['avgMs']}ms P50={r['p50Ms']}ms P95={r['p95Ms']}ms P99={r['p99Ms']}ms"
        )


if __name__ == "__main__":
    main()
