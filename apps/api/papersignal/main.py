from __future__ import annotations

import os
from contextlib import asynccontextmanager

import json
import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .routers import archive, auth, intelligence, platform, strategy, study
from .security import client_ip, limiter


class JsonFormatter(logging.Formatter):
    def format(self, r: logging.LogRecord) -> str:
        d = {"t": self.formatTime(r), "lvl": r.levelname, "log": r.name, "msg": r.getMessage()}
        for k in ("req_id", "path", "status", "ms", "method"):
            if hasattr(r, k):
                d[k] = getattr(r, k)
        return json.dumps(d)


def configure_logging():
    h = logging.StreamHandler()
    h.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [h]
    root.setLevel(logging.INFO)


log = logging.getLogger("papersignal.http")


@asynccontextmanager
async def _lifespan(_app: FastAPI):  # pragma: no cover - exercised by the running server
    configure_logging()
    if os.environ.get("PAPERSIGNAL_INLINE_WORKER") == "1":
        from .jobs.worker import start_inline_thread

        start_inline_thread()
    yield


def create_app() -> FastAPI:
    s = get_settings()
    if s.env == "production" and len(s.secret_key) < 32:
        raise RuntimeError("PAPERSIGNAL_SECRET_KEY must be set (32+ chars) in production")
    app = FastAPI(lifespan=_lifespan, title="PaperSignal API", version="1.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origins, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["content-type", "x-csrf-token", "authorization"])

    @app.middleware("http")
    async def guard(request: Request, call_next):
        rid = uuid.uuid4().hex[:12]
        t0 = time.time()
        if request.url.path.startswith("/api/") and request.url.path not in ("/api/health", "/api/ready"):
            if not limiter.check(f"global:{client_ip(request)}", s.rate_limit_per_minute):
                return JSONResponse({"detail": "Too many requests. Slow down and try again shortly."}, status_code=429)
        cl = request.headers.get("content-length")
        if cl and cl.isdigit() and int(cl) > (s.max_upload_mb * s.max_files_per_batch + 5) * 1024 * 1024:
            return JSONResponse({"detail": "Request body too large."}, status_code=413)
        resp = await call_next(request)
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        resp.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        resp.headers.setdefault("X-Robots-Tag", "noindex")
        resp.headers["X-Request-ID"] = rid
        if s.cookie_secure:
            resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        log.info("request", extra={"req_id": rid, "path": request.url.path, "status": resp.status_code, "method": request.method,
                                   "ms": round((time.time() - t0) * 1000, 1)})
        return resp

    @app.exception_handler(RequestValidationError)
    async def validation(_: Request, exc: RequestValidationError):
        errs = [{"field": ".".join(str(x) for x in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()]
        return JSONResponse({"detail": "Some fields are invalid.", "errors": errs}, status_code=422)

    for r in (auth.router, archive.router, intelligence.router, strategy.router, study.router, platform.router):
        app.include_router(r)

    return app


app = create_app()
