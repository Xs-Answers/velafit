import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .core.config import get_settings
from .core.database import engine, init_db_schema
from .routers import agent, auth, core_api, dashboard


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db_schema()
    yield
    await engine.dispose()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_id_and_timing(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        t0 = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        response.headers["X-Process-Time-Ms"] = str(int((time.perf_counter() - t0) * 1000))
        return response

    app.include_router(auth.router)
    app.include_router(agent.router)
    app.include_router(core_api.router)
    app.include_router(dashboard.router)
    return app


app = create_app()
