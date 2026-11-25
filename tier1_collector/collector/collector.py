"""Tier 1 Local Collector — Privacy-First FastAPI Application.

Runs background system metric collection scheduler, privacy gate,
persistent SQLite outbox, and reliable egress delivery to Tier 2 SaaS.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
from fastapi import FastAPI, HTTPException, status
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel

from . import __version__
from .config import (
    CREDENTIALS_FILE,
    DB_PATH,
    DEV_MODE,
    EGRESS_AUTH_TOKEN,
    ENROLLMENT_TOKEN,
    LOCAL_HOST,
    LOCAL_PORT,
    LOG_PATH,
    REGION,
    SAMPLE_INTERVAL_SECONDS,
    SOURCE_TIMEZONE,
    TENANT_ID,
    TIER2_BASE_URL,
    TIER2_ENROLL_PATH,
    CollectorMode,
)
from .egress import EgressWorker
from .privacy import apply_gate, hash_source_id
from .storage import OutboxStore
from .system_agent import SystemAgent, parse_organizer_stream

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("tier1.collector")

# Module-level instances
store = OutboxStore(DB_PATH)
agent = SystemAgent(LOG_PATH)
source_id = hash_source_id()

_state: dict[str, Any] = {
    "mode": CollectorMode.LIVE_SYSTEM,
    "last_ingest_ts": None,
    "events_ingested": 0,
    "tenant_id": TENANT_ID,
    "api_key": EGRESS_AUTH_TOKEN,
}


# --------------------------------------------------------------------------- #
# Automatic Enrollment Helper
# --------------------------------------------------------------------------- #
async def enroll_with_token(token: str) -> Optional[str]:
    """Enroll collector with Tier 2 using a single-use token."""
    url = f"{TIER2_BASE_URL}{TIER2_ENROLL_PATH}"
    body = {
        "enrollment_token": token,
        "source_id": source_id,
        "version": __version__,
        "mode": _state["mode"].value,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, json=body)
            if resp.status_code == 201:
                data = resp.json()
                api_key = data["api_key"]
                _state["api_key"] = api_key
                _state["tenant_id"] = data["tenant_id"]
                # Persist credentials locally
                with open(CREDENTIALS_FILE, "w", encoding="utf-8") as f:
                    json.dump({"source_id": source_id, "api_key": api_key, "tenant_id": data["tenant_id"]}, f, indent=2)
                logger.info("Successfully enrolled with Tier 2! Tenant: %s", data["tenant_id"])
                return api_key
            logger.error("Collector enrollment failed (HTTP %d): %s", resp.status_code, resp.text)
    except Exception as exc:
        logger.error("Enrollment connection error: %s", exc)
    return None


# --------------------------------------------------------------------------- #
# Background Live Metric Collection Scheduler
# --------------------------------------------------------------------------- #
async def _collection_loop(stop_event: asyncio.Event) -> None:
    """Continuously sample genuine machine metrics and pass through privacy gate."""
    logger.info("Tier 1 Live collection scheduler started (interval: %.1fs)", SAMPLE_INTERVAL_SECONDS)
    while not stop_event.is_set():
        try:
            if _state["mode"] == CollectorMode.LIVE_SYSTEM:
                sample = agent.sample()
                _ingest(sample)
        except Exception:
            logger.exception("Metric collection error")

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=SAMPLE_INTERVAL_SECONDS)
        except asyncio.TimeoutError:
            continue


# --------------------------------------------------------------------------- #
# Core Ingestion & Provenance Stamping
# --------------------------------------------------------------------------- #
def _stamp_payload(raw: dict[str, Any]) -> dict[str, Any]:
    """Stamp unique UUID event ID and provenance metadata BEFORE privacy gate."""
    data = dict(raw)
    # Generate unique UUID4 prior to filtering so it is preserved in both raw & approved
    data["payload_id"] = str(raw.get("payload_id") or uuid.uuid4())
    data["tenant_id"] = _state["tenant_id"]
    data["region"] = data.get("region", REGION)
    data["source_id"] = source_id  # pseudonymous SHA-256 hash of hostname
    data["source_timezone"] = data.get("source_timezone", SOURCE_TIMEZONE)
    data["timestamp_utc"] = data.get("timestamp_utc") or datetime.now(timezone.utc).isoformat()
    return data


def _ingest(raw_payload: dict[str, Any]) -> dict[str, Any]:
    """Full privacy-gated ingest path: stamp, filter, and buffer."""
    stamped = _stamp_payload(raw_payload)
    approved, dropped = apply_gate(stamped)

    # Ensure raw log contents never leave
    approved.pop("log", None)
    approved.pop("raw_log", None)

    # Persist in local SQLite outbox
    payload_id = store.record_event(stamped, approved, dropped)

    _state["last_ingest_ts"] = datetime.now(timezone.utc).isoformat()
    _state["events_ingested"] += 1
    return {
        "payload_id": payload_id,
        "queued": True,
        "dropped_fields": dropped,
        "approved_egress": approved,
    }


def _status_payload() -> dict[str, Any]:
    return {
        "source_id": source_id,
        "status": "running",
        "version": __version__,
        "mode": _state["mode"].value,
        "queue_depth": store.buffered_count(),
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
    }


# --------------------------------------------------------------------------- #
# Application Lifespan
# --------------------------------------------------------------------------- #
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Reload stored credentials if available
    if os.path.exists(CREDENTIALS_FILE):
        try:
            with open(CREDENTIALS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data.get("tenant_id"):
                    _state["tenant_id"] = data["tenant_id"]
                if data.get("api_key"):
                    _state["api_key"] = data["api_key"]
        except Exception:
            pass

    # Check for credentials or attempt automatic enrollment
    if not _state["api_key"] and ENROLLMENT_TOKEN:
        logger.info("Attempting automatic enrollment with provided TIER1_ENROLLMENT_TOKEN...")
        enrolled_key = await enroll_with_token(ENROLLMENT_TOKEN)
        if enrolled_key:
            _state["api_key"] = enrolled_key

    if not _state["api_key"]:
        if DEV_MODE:
            logger.warning("No collector credentials found! Running with DEV_MODE fallback token.")
            _state["api_key"] = "collector-secret-token"
        else:
            raise RuntimeError(
                "Missing required collector credentials. Please set TIER1_API_KEY or TIER1_ENROLLMENT_TOKEN."
            )

    worker = EgressWorker(store, status_provider=_status_payload, auth_token=_state["api_key"])
    app.state.worker = worker
    await worker.start()

    stop_event = asyncio.Event()
    collection_task = asyncio.create_task(_collection_loop(stop_event))

    logger.info("Tier 1 Collector v%s running on http://%s:%d (Source ID: %s)", __version__, LOCAL_HOST, LOCAL_PORT, source_id)
    yield
    stop_event.set()
    collection_task.cancel()
    try:
        await collection_task
    except asyncio.CancelledError:
        pass
    await worker.stop()
    store.close()


app = FastAPI(title="Tier 1 Local Collector", version=__version__, lifespan=lifespan)


# --------------------------------------------------------------------------- #
# Endpoints
# --------------------------------------------------------------------------- #
class IngestRawRequest(BaseModel):
    payload: dict[str, Any]


class ModeRequest(BaseModel):
    mode: CollectorMode


@app.post("/local/ingest-raw")
async def ingest_raw(req: IngestRawRequest) -> JSONResponse:
    raw = req.payload
    if _state["mode"] == CollectorMode.ORGANIZER_STREAM:
        raw = parse_organizer_stream(raw)
    result = _ingest(raw)
    return JSONResponse(result, status_code=202)


@app.post("/local/mode")
async def set_mode(req: ModeRequest) -> JSONResponse:
    if not DEV_MODE and req.mode == CollectorMode.ORGANIZER_STREAM:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Simulation mode (ORGANIZER_STREAM) is disabled in production.",
        )
    _state["mode"] = req.mode
    logger.info("Mode switched to %s", req.mode.value)
    return JSONResponse({"mode": req.mode.value, "source_id": source_id})


@app.get("/local/mode")
async def get_mode() -> JSONResponse:
    return JSONResponse({"mode": _state["mode"].value, "source_id": source_id})


@app.post("/local/simulate-secret-log")
async def simulate_secret_log() -> JSONResponse:
    if not DEV_MODE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Simulation endpoints are disabled in production.",
        )
    line = agent.inject_failed_login()
    return JSONResponse(
        {
            "written": True,
            "line": line,
            "note": "Log kept local; secrets are redacted at the privacy gate.",
        }
    )


@app.get("/local/egress-proof")
async def egress_proof(limit: int = 30) -> JSONResponse:
    records = store.recent(limit)
    return JSONResponse(
        {
            "source_id": source_id,
            "mode": _state["mode"].value,
            "queue_depth": store.buffered_count(),
            "sent_count": store.sent_count(),
            "total_ingested": _state["events_ingested"],
            "records": records,
        }
    )


@app.get("/local/status")
async def status_endpoint() -> JSONResponse:
    return JSONResponse(
        {
            "version": __version__,
            "source_id": source_id,
            "tenant_id": _state["tenant_id"],
            "mode": _state["mode"].value,
            "queue_depth": store.buffered_count(),
            "sent_count": store.sent_count(),
            "last_ingest_ts": _state["last_ingest_ts"],
            "events_ingested": _state["events_ingested"],
            "db_path": DB_PATH,
            "log_path": LOG_PATH,
        }
    )


@app.get("/")
async def index() -> HTMLResponse:
    panel_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "egress_panel.html")
    try:
        with open(panel_path, "r", encoding="utf-8") as f:
            return HTMLResponse(content=f.read())
    except FileNotFoundError:
        return HTMLResponse(content="<h1>Panel Not Available</h1>", status_code=404)


def main() -> None:
    import uvicorn
    uvicorn.run("collector.collector:app", host=LOCAL_HOST, port=LOCAL_PORT, reload=False)


if __name__ == "__main__":
    main()
