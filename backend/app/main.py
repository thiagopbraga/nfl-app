"""Ponto de entrada FastAPI do backend Gridiron Hub."""

from contextlib import asynccontextmanager

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import init_db
from app.services.push_worker import check_and_dispatch_alerts

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    scheduler: AsyncIOScheduler | None = None
    if settings.enable_scheduler:
        scheduler = AsyncIOScheduler(timezone="UTC")
        scheduler.add_job(
            check_and_dispatch_alerts,
            trigger="interval",
            minutes=5,
            id="web_push_alert_check",
            replace_existing=True,
        )
        scheduler.start()
    try:
        yield
    finally:
        if scheduler is not None:
            scheduler.shutdown(wait=False)


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api/v1")


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    """Sanitiza campos sensíveis (como password) antes de retornar erros 422."""
    sanitized: list[dict] = []
    for err in exc.errors():
        cleaned = dict(err)
        loc = cleaned.get("loc") or ()
        if any(str(part).lower() == "password" for part in loc):
            cleaned["input"] = "[REDACTED]"
        sanitized.append(cleaned)
    return JSONResponse(status_code=422, content={"detail": jsonable_encoder(sanitized)})
