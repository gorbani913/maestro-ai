import contextvars
import json
import logging
import os
import secrets
import uuid
from datetime import datetime, timezone

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

correlation_id: contextvars.ContextVar[str | None] = contextvars.ContextVar("correlation_id", default=None)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return json.dumps({
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname.lower(),
            "service": "ai-agents",
            "correlationId": correlation_id.get(),
            # Do not emit arbitrary exception strings, request bodies, or credentials.
            "message": record.msg if isinstance(record.msg, str) else "application_log",
        })


handler = logging.StreamHandler()
handler.setFormatter(JsonFormatter())
logger = logging.getLogger("maestro")
logger.handlers = [handler]
logger.setLevel(logging.INFO)
logger.propagate = False


class HealthResponse(BaseModel):
    status: str
    service: str
    database: str


def verify_service(request: Request) -> None:
    configured = os.environ.get("INTERNAL_SERVICE_TOKEN", "")
    if len(configured) < 32:
        raise HTTPException(503, "Service configuration unavailable")
    expected = "Bearer " + configured
    supplied = request.headers.get("authorization", "")
    if not secrets.compare_digest(supplied.encode(), expected.encode()):
        raise HTTPException(401, "Service credential required")


def check_database() -> None:
    with psycopg.connect(
        host=os.environ["DB_HOST"],
        port=int(os.environ.get("DB_PORT", "5432")),
        dbname=os.environ["DB_NAME"],
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        connect_timeout=3,
        options="-c statement_timeout=3000",
    ) as conn:
        conn.execute("SELECT 1").fetchone()


app = FastAPI(title="Maestro AI Agent Service", version="0.1.0", docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def observe_request(request: Request, call_next):
    supplied = request.headers.get("x-correlation-id", "")
    try:
        parsed = uuid.UUID(supplied)
        request_id = str(parsed) if parsed.version and parsed.variant == uuid.RFC_4122 else str(uuid.uuid4())
    except ValueError:
        request_id = str(uuid.uuid4())
    token = correlation_id.set(request_id)
    try:
        response = await call_next(request)
        response.headers["x-correlation-id"] = request_id
        logger.info("http_request")
        return response
    except Exception:
        logger.error("request_failed")
        return JSONResponse(
            status_code=500,
            content={"detail": "Service unavailable"},
            headers={"x-correlation-id": request_id},
        )
    finally:
        correlation_id.reset(token)


@app.exception_handler(Exception)
async def unexpected_error(_request: Request, _error: Exception):
    logger.error("request_failed")
    return JSONResponse(
        status_code=500,
        content={"detail": "Service unavailable"},
        headers={"x-correlation-id": correlation_id.get() or str(uuid.uuid4())},
    )


@app.get("/health", response_model=HealthResponse)
def health():
    try:
        check_database()
    except Exception:
        logger.warning("database_unavailable")
        raise HTTPException(503, "Database unavailable") from None
    return HealthResponse(status="ok", service="ai-agents", database="ok")


@app.get("/api/v1/internal/capabilities", dependencies=[Depends(verify_service)])
def capabilities():
    return {"service": "ai-agents", "modelCallsEnabled": False, "mortgageMutationsAllowed": False}
