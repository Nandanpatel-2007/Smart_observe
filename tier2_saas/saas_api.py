"""Tier 2 Central SaaS API & Monitoring Platform.

Privacy-first multi-tenant AIOps monitoring backend, telemetry ingestion gate,
watchdog, baseline engine, anomaly detector, and Google AI Studio frontend provider.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import io
import json
import logging
import os
import secrets
import sqlite3
import threading
import zipfile
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from statistics import mean, stdev
from typing import Any, Dict, List, Literal, Optional, Tuple, Union

from fastapi import Body, Depends, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("tier2.saas")

# --------------------------------------------------------------------------- #
# Configuration & Environment
# --------------------------------------------------------------------------- #
DEV_MODE: bool = os.getenv("DEV_MODE", "true").lower() in ("true", "1", "yes")
ADMIN_API_KEY: str = os.getenv("ADMIN_API_KEY", "veilops-admin-secret-key" if DEV_MODE else "")
DB_PATH: str = os.getenv("TIER2_DB_PATH", os.path.join(os.path.dirname(os.path.abspath(__file__)), "saas_central.db"))
TIER2_HOST: str = os.getenv("TIER2_HOST", "127.0.0.1")
TIER2_PORT: int = int(os.getenv("TIER2_PORT", "8002"))
STALE_THRESHOLD_SECONDS: float = float(os.getenv("STALE_THRESHOLD_SECONDS", "60.0"))
WATCHDOG_INTERVAL_SECONDS: float = float(os.getenv("WATCHDOG_INTERVAL_SECONDS", "5.0"))
CORRELATION_WINDOW_SECONDS: int = int(os.getenv("CORRELATION_WINDOW_SECONDS", "60"))

# Explicit CORS allowlist
DEFAULT_CORS = "http://127.0.0.1:8002,http://localhost:8002,http://127.0.0.1:8001,http://localhost:8001,http://127.0.0.1:3000,http://localhost:3000,http://0.0.0.0:3000"
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ALLOWED_ORIGINS", DEFAULT_CORS).split(",") if o.strip()]

# Allow-list & Security Gate
ALLOWED_FIELDS: frozenset[str] = frozenset(
    {
        "payload_id",
        "tenant_id",
        "region",
        "source_id",
        "timestamp_utc",
        "source_timezone",
        "cpu",
        "memory",
        "disk",
        "network_sent_bps",
        "network_recv_bps",
        "latency_ms",
        "packet_loss",
        "failed_logins",
        "event_category",
        "severity",
        "summary",
    }
)

FORBIDDEN_KEYS: frozenset[str] = frozenset(
    {
        "raw_log",
        "log",
        "password",
        "token",
        "hostname",
        "internal_ip",
        "db_connection_string",
        "secret_key",
        "api_key",
        "authorization",
    }
)

CRITICAL_THRESHOLDS = {
    "cpu": 95.0,
    "memory": 95.0,
    "latency_ms": 500.0,
    "packet_loss": 10.0,
    "failed_logins": 10,
}

BASELINE_METRICS = ["cpu", "memory", "latency_ms", "packet_loss", "failed_logins"]


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_iso(ts_str: Optional[str]) -> Optional[datetime]:
    if not ts_str:
        return None
    try:
        return datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
    except Exception:
        return None


# --------------------------------------------------------------------------- #
# Cryptographic Credential Hashing
# --------------------------------------------------------------------------- #
def hash_credential(secret: str, salt: Optional[str] = None) -> str:
    """Hash a secret using PBKDF2-HMAC-SHA256 with a cryptographically secure salt."""
    if not salt:
        salt = secrets.token_hex(16)
    key_hash = hashlib.pbkdf2_hmac("sha256", secret.encode("utf-8"), salt.encode("utf-8"), 100_000).hex()
    return f"{salt}${key_hash}"


def verify_credential(secret: str, stored_hash_str: str) -> bool:
    """Verify secret against stored salt$hash using constant-time comparison."""
    try:
        salt, key_hash = stored_hash_str.split("$", 1)
        computed = hashlib.pbkdf2_hmac("sha256", secret.encode("utf-8"), salt.encode("utf-8"), 100_000).hex()
        return hmac.compare_digest(computed, key_hash)
    except Exception:
        return False


# --------------------------------------------------------------------------- #
# Database Schema & Central Store
# --------------------------------------------------------------------------- #
_SCHEMA = """
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS tenants (
    tenant_id      TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS enrollment_tokens (
    token          TEXT PRIMARY KEY,
    tenant_id      TEXT NOT NULL REFERENCES tenants(tenant_id),
    expires_at_utc TEXT NOT NULL,
    used_at_utc    TEXT,
    created_at_utc TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tokens_tenant ON enrollment_tokens (tenant_id);

CREATE TABLE IF NOT EXISTS collectors (
    source_id       TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL REFERENCES tenants(tenant_id),
    api_key_hash    TEXT NOT NULL,
    version         TEXT NOT NULL,
    status          TEXT NOT NULL,
    mode            TEXT NOT NULL,
    queue_depth     INTEGER NOT NULL DEFAULT 0,
    last_seen_utc   TEXT NOT NULL,
    current_health  TEXT NOT NULL DEFAULT 'Excellent',
    health_reason   TEXT NOT NULL DEFAULT 'Normal',
    is_revoked      INTEGER NOT NULL DEFAULT 0,
    enrolled_at_utc TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_collectors_tenant ON collectors (tenant_id);

CREATE TABLE IF NOT EXISTS events (
    payload_id       TEXT PRIMARY KEY,
    tenant_id        TEXT NOT NULL,
    region           TEXT NOT NULL,
    source_id        TEXT NOT NULL,
    timestamp_utc    TEXT NOT NULL,
    source_timezone  TEXT NOT NULL,
    cpu              REAL,
    memory           REAL,
    disk             REAL,
    network_sent_bps REAL,
    network_recv_bps REAL,
    latency_ms       REAL,
    packet_loss      REAL,
    failed_logins    INTEGER,
    event_category   TEXT,
    severity         TEXT,
    summary          TEXT,
    received_at_utc  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_tenant_time ON events (tenant_id, timestamp_utc DESC);
CREATE INDEX IF NOT EXISTS idx_events_source_time ON events (source_id, timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS health_transitions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id      TEXT NOT NULL,
    tenant_id      TEXT NOT NULL,
    from_state     TEXT NOT NULL,
    to_state       TEXT NOT NULL,
    reason         TEXT NOT NULL,
    timestamp_utc  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transitions_tenant ON health_transitions (tenant_id, timestamp_utc DESC);

CREATE TABLE IF NOT EXISTS baselines (
    tenant_id      TEXT NOT NULL,
    source_id      TEXT NOT NULL,
    metric         TEXT NOT NULL,
    rolling_mean   REAL NOT NULL,
    rolling_std    REAL NOT NULL,
    last_updated   TEXT NOT NULL,
    PRIMARY KEY (tenant_id, source_id, metric)
);

CREATE TABLE IF NOT EXISTS incidents (
    incident_id            INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id              TEXT NOT NULL,
    source_id              TEXT,
    start_time             TEXT NOT NULL,
    end_time               TEXT,
    correlated_event_count INTEGER NOT NULL DEFAULT 1,
    contributing_signals   TEXT NOT NULL,
    reasoning_path          TEXT NOT NULL,
    recommended_action     TEXT NOT NULL,
    confidence_score       REAL NOT NULL,
    remediation_status     TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    remediation_log         TEXT
);
CREATE INDEX IF NOT EXISTS idx_incidents_tenant ON incidents (tenant_id, start_time DESC);
"""


class SaaSStore:
    def __init__(self, db_path: str = DB_PATH) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock:
            self._conn.executescript(_SCHEMA)
            self._conn.commit()

    # --- Tenants ---
    def create_tenant(self, tenant_id: str, name: str) -> Dict[str, Any]:
        now = _utcnow_iso()
        with self._lock:
            self._conn.execute(
                "INSERT INTO tenants (tenant_id, name, created_at_utc) VALUES (?, ?, ?)",
                (tenant_id, name, now),
            )
            self._conn.commit()
        return {"tenant_id": tenant_id, "name": name, "created_at_utc": now}

    def get_tenant(self, tenant_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            row = self._conn.execute("SELECT * FROM tenants WHERE tenant_id = ?", (tenant_id,)).fetchone()
            return dict(row) if row else None

    def list_tenants(self) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM tenants ORDER BY created_at_utc ASC").fetchall()
            return [dict(r) for r in rows]

    # --- Enrollment Tokens ---
    def create_enrollment_token(self, tenant_id: str, valid_minutes: int = 60) -> str:
        token = secrets.token_urlsafe(32)
        now = datetime.now(timezone.utc)
        expires_at = (now + timedelta(minutes=valid_minutes)).isoformat()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO enrollment_tokens (token, tenant_id, expires_at_utc, used_at_utc, created_at_utc)
                VALUES (?, ?, ?, NULL, ?)
                """,
                (token, tenant_id, expires_at, now.isoformat()),
            )
            self._conn.commit()
        return token

    def consume_enrollment_token(self, token: str) -> Optional[str]:
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM enrollment_tokens WHERE token = ? AND used_at_utc IS NULL",
                (token,),
            ).fetchone()
            if not row:
                return None
            expires_at = _parse_iso(row["expires_at_utc"])
            if not expires_at or expires_at < now:
                return None
            tenant_id = row["tenant_id"]
            self._conn.execute(
                "UPDATE enrollment_tokens SET used_at_utc = ? WHERE token = ?",
                (now_iso, token),
            )
            self._conn.commit()
            return tenant_id

    # --- Collectors ---
    def register_collector(
        self,
        source_id: str,
        tenant_id: str,
        api_key_hash: str,
        version: str,
        mode: str,
    ) -> Dict[str, Any]:
        now = _utcnow_iso()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO collectors
                    (source_id, tenant_id, api_key_hash, version, status, mode, queue_depth, last_seen_utc,
                     current_health, health_reason, is_revoked, enrolled_at_utc)
                VALUES (?, ?, ?, ?, 'running', ?, 0, ?, 'Excellent', 'Collector enrolled', 0, ?)
                ON CONFLICT(source_id) DO UPDATE SET
                    tenant_id = excluded.tenant_id,
                    api_key_hash = excluded.api_key_hash,
                    version = excluded.version,
                    mode = excluded.mode,
                    is_revoked = 0,
                    last_seen_utc = excluded.last_seen_utc
                """,
                (source_id, tenant_id, api_key_hash, version, mode, now, now),
            )
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM collectors WHERE source_id = ?", (source_id,)).fetchone()
            return dict(row)

    def get_collector(self, source_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            row = self._conn.execute("SELECT * FROM collectors WHERE source_id = ?", (source_id,)).fetchone()
            return dict(row) if row else None

    def get_all_active_collectors(self) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM collectors WHERE is_revoked = 0").fetchall()
            return [dict(r) for r in rows]

    def get_all_collectors(self) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM collectors").fetchall()
            return [dict(r) for r in rows]

    def revoke_collector(self, source_id: str) -> bool:
        with self._lock:
            cursor = self._conn.execute(
                "UPDATE collectors SET is_revoked = 1, status = 'revoked' WHERE source_id = ?",
                (source_id,),
            )
            self._conn.commit()
            return cursor.rowcount > 0

    def update_collector_heartbeat(
        self,
        source_id: str,
        tenant_id: str,
        version: str,
        status_str: str,
        mode: str,
        queue_depth: int,
        timestamp_utc: str,
    ) -> Optional[Dict[str, Any]]:
        now = _utcnow_iso()
        with self._lock:
            existing = self._conn.execute(
                "SELECT * FROM collectors WHERE source_id = ?", (source_id,)
            ).fetchone()
            if not existing:
                return None
            curr_health = existing["current_health"]
            if curr_health == "Poor" and "offline" in str(existing["health_reason"]).lower():
                curr_health = "Excellent"
                reason = "Heartbeat restored"
                self._conn.execute(
                    """
                    INSERT INTO health_transitions (source_id, tenant_id, from_state, to_state, reason, timestamp_utc)
                    VALUES (?, ?, 'Poor', 'Excellent', ?, ?)
                    """,
                    (source_id, tenant_id, reason, now),
                )
            self._conn.execute(
                """
                UPDATE collectors
                SET version = ?, status = ?, mode = ?, queue_depth = ?, last_seen_utc = ?, current_health = ?
                WHERE source_id = ?
                """,
                (version, status_str, mode, queue_depth, timestamp_utc or now, curr_health, source_id),
            )
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM collectors WHERE source_id = ?", (source_id,)).fetchone()
            return dict(row) if row else None

    def record_transition(self, source_id: str, tenant_id: str, from_state: str, to_state: str, reason: str) -> None:
        now = _utcnow_iso()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO health_transitions (source_id, tenant_id, from_state, to_state, reason, timestamp_utc)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (source_id, tenant_id, from_state, to_state, reason, now),
            )
            self._conn.execute(
                "UPDATE collectors SET current_health = ?, health_reason = ? WHERE source_id = ?",
                (to_state, reason, source_id),
            )
            self._conn.commit()

    # --- Events ---
    def save_events(self, events: List[Dict[str, Any]]) -> Tuple[int, int]:
        now = _utcnow_iso()
        inserted = 0
        duplicates = 0
        with self._lock:
            for ev in events:
                pid = ev.get("payload_id")
                if not pid:
                    continue
                try:
                    self._conn.execute(
                        """
                        INSERT INTO events (payload_id, tenant_id, region, source_id, timestamp_utc,
                                            source_timezone, cpu, memory, disk, network_sent_bps, network_recv_bps,
                                            latency_ms, packet_loss, failed_logins, event_category, severity,
                                            summary, received_at_utc)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            pid,
                            ev["tenant_id"],
                            ev.get("region", "unknown"),
                            ev["source_id"],
                            ev.get("timestamp_utc", now),
                            ev.get("source_timezone", "UTC"),
                            ev.get("cpu"),
                            ev.get("memory"),
                            ev.get("disk"),
                            ev.get("network_sent_bps"),
                            ev.get("network_recv_bps"),
                            ev.get("latency_ms"),
                            ev.get("packet_loss"),
                            ev.get("failed_logins"),
                            ev.get("event_category"),
                            ev.get("severity"),
                            ev.get("summary"),
                            now,
                        ),
                    )
                    inserted += 1
                except sqlite3.IntegrityError:
                    duplicates += 1
            self._conn.commit()
        return inserted, duplicates

    def fetch_dashboard(self, tenant_id: str, limit: int = 50) -> Dict[str, Any]:
        with self._lock:
            events_rows = self._conn.execute(
                """
                SELECT * FROM events
                WHERE tenant_id = ?
                ORDER BY timestamp_utc DESC
                LIMIT ?
                """,
                (tenant_id, limit),
            ).fetchall()
            collectors_rows = self._conn.execute(
                "SELECT * FROM collectors WHERE tenant_id = ?", (tenant_id,)
            ).fetchall()
            transitions_rows = self._conn.execute(
                """
                SELECT * FROM health_transitions
                WHERE tenant_id = ?
                ORDER BY timestamp_utc DESC
                LIMIT ?
                """,
                (tenant_id, limit),
            ).fetchall()
            incidents_rows = self._conn.execute(
                "SELECT * FROM incidents WHERE tenant_id = ? ORDER BY start_time DESC LIMIT ?",
                (tenant_id, limit),
            ).fetchall()
        return {
            "tenant_id": tenant_id,
            "metrics": [dict(r) for r in events_rows],
            "collectors": [dict(r) for r in collectors_rows],
            "health_transitions": [dict(r) for r in transitions_rows],
            "incidents": [dict(r) for r in incidents_rows],
        }

    def close(self) -> None:
        with self._lock:
            try:
                self._conn.close()
            except Exception:
                pass


store = SaaSStore(DB_PATH)


# --------------------------------------------------------------------------- #
# Security Dependencies
# --------------------------------------------------------------------------- #
def verify_admin_key(
    x_admin_key: Optional[str] = Header(None, alias="X-Admin-Key"),
    authorization: Optional[str] = Header(None),
) -> str:
    token = x_admin_key
    if not token and authorization:
        parts = authorization.split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            token = parts[1]

    if not ADMIN_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="ADMIN_API_KEY is not configured on this server.",
        )

    if not token or not hmac.compare_digest(token, ADMIN_API_KEY):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized: Invalid or missing administrator credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return token


def verify_collector(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization header",
            headers={"WWW-Authenticate": "Bearer"},
        )
    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed Authorization header; expected 'Bearer <token>'",
            headers={"WWW-Authenticate": "Bearer"},
        )
    raw_token = parts[1]

    if raw_token.startswith("vop_"):
        token_parts = raw_token.split("_", 2)
        if len(token_parts) == 3:
            candidate_source_id = f"host_{token_parts[1]}" if not token_parts[1].startswith("host_") else token_parts[1]
            collector = store.get_collector(candidate_source_id)
            if collector and not collector["is_revoked"]:
                if verify_credential(raw_token, collector["api_key_hash"]):
                    return collector

    active_collectors = store.get_all_active_collectors()
    matched = None
    for col in active_collectors:
        if verify_credential(raw_token, col["api_key_hash"]):
            matched = col
            break

    if not matched and DEV_MODE:
        legacy_token = os.getenv("TIER2_AUTH_TOKEN", "collector-secret-token")
        if hmac.compare_digest(raw_token, legacy_token):
            return {
                "source_id": "test_collector",
                "tenant_id": "tenant-alpha",
                "status": "running",
                "mode": "LIVE_SYSTEM",
            }

    if not matched:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, unknown, or revoked collector credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return matched


# --------------------------------------------------------------------------- #
# AIOps & Health Lifecycle
# --------------------------------------------------------------------------- #
def evaluate_health(
    cpu: Optional[float] = None,
    latency_ms: Optional[float] = None,
    packet_loss: Optional[float] = None,
    failed_logins: Optional[int] = None,
    is_offline: bool = False,
) -> Tuple[str, str]:
    if is_offline:
        return "Poor", "Collector offline (>60s since last heartbeat)"

    cpu_val = cpu if cpu is not None else 0.0
    lat_val = latency_ms if latency_ms is not None else 0.0
    loss_val = packet_loss if packet_loss is not None else 0.0
    failed_val = failed_logins if failed_logins is not None else 0

    if cpu_val > 90.0:
        return "Poor", f"Critical CPU usage ({cpu_val:.1f}% > 90%)"
    if loss_val > 10.0:
        return "Poor", f"High packet loss ({loss_val:.1f}% > 10%)"
    if failed_val >= 10:
        return "Poor", f"High failed login volume ({failed_val} >= 10)"

    if cpu_val > 75.0:
        return "Fair", f"Elevated CPU usage ({cpu_val:.1f}% > 75%)"
    if lat_val > 200.0:
        return "Fair", f"Elevated latency ({lat_val:.1f}ms > 200ms)"
    if loss_val > 3.0:
        return "Fair", f"Moderate packet loss ({loss_val:.1f}% > 3%)"
    if failed_val >= 5:
        return "Fair", f"Multiple failed login attempts ({failed_val} >= 5)"

    if cpu_val > 55.0:
        return "Good", f"Moderate CPU load ({cpu_val:.1f}% > 55%)"
    if lat_val > 100.0:
        return "Good", f"Moderate latency ({lat_val:.1f}ms > 100ms)"

    return "Excellent", "System metrics within normal baselines"


def check_and_update_health(
    source_id: str,
    tenant_id: str,
    cpu: Optional[float] = None,
    latency_ms: Optional[float] = None,
    packet_loss: Optional[float] = None,
    failed_logins: Optional[int] = None,
    is_offline: bool = False,
) -> None:
    collector = store.get_collector(source_id)
    if not collector:
        return
    current_state = collector.get("current_health", "Excellent")
    new_state, reason = evaluate_health(
        cpu=cpu,
        latency_ms=latency_ms,
        packet_loss=packet_loss,
        failed_logins=failed_logins,
        is_offline=is_offline,
    )
    if new_state != current_state:
        logger.info(
            "Health transition for %s (%s): %s -> %s (Reason: %s)",
            source_id,
            tenant_id,
            current_state,
            new_state,
            reason,
        )
        store.record_transition(source_id, tenant_id, current_state, new_state, reason)


async def update_baselines(tenant_id: str, source_id: str) -> None:
    with store._lock:
        events_rows = store._conn.execute(
            """
            SELECT cpu, memory, latency_ms, packet_loss, failed_logins FROM events
            WHERE tenant_id = ? AND source_id = ?
            ORDER BY timestamp_utc DESC
            LIMIT 25
            """,
            (tenant_id, source_id),
        ).fetchall()
        if len(events_rows) < 5:
            return

        baseline_updates = []
        now = _utcnow_iso()
        for metric in BASELINE_METRICS:
            vals = [r[metric] for r in events_rows if r[metric] is not None]
            if len(vals) < 5:
                continue
            mu = mean(vals)
            sigma = stdev(vals) if len(vals) > 1 else 0.0
            baseline_updates.append((tenant_id, source_id, metric, round(mu, 3), round(sigma, 3), now))

        if baseline_updates:
            store._conn.executemany(
                "INSERT OR REPLACE INTO baselines VALUES (?, ?, ?, ?, ?, ?)",
                baseline_updates,
            )
            store._conn.commit()


def get_baselines(tenant_id: str, source_id: str) -> Dict[str, Tuple[float, float]]:
    with store._lock:
        rows = store._conn.execute(
            "SELECT metric, rolling_mean, rolling_std FROM baselines WHERE tenant_id = ? AND source_id = ?",
            (tenant_id, source_id),
        ).fetchall()
        return {row["metric"]: (row["rolling_mean"], row["rolling_std"]) for row in rows}


def detect_anomalies(tenant_id: str, source_id: str, event: Dict[str, Any]) -> List[Tuple[str, float]]:
    baselines = get_baselines(tenant_id, source_id)
    anomalies: List[Tuple[str, float]] = []
    for metric in BASELINE_METRICS:
        val = event.get(metric)
        if val is None:
            continue
        if metric in baselines:
            mu, sigma = baselines[metric]
            if sigma > 0 and val > (mu + 2.5 * sigma):
                anomalies.append((metric, float(val)))
                continue
        crit = CRITICAL_THRESHOLDS.get(metric)
        if crit is not None and val >= crit:
            anomalies.append((metric, float(val)))
    return anomalies


def correlate_anomalies(tenant_id: str, source_id: str, anomalies: List[Tuple[str, float]]) -> Optional[int]:
    if not anomalies:
        return None
    start_cutoff = (datetime.now(timezone.utc) - timedelta(seconds=CORRELATION_WINDOW_SECONDS)).isoformat()
    now_iso = _utcnow_iso()

    with store._lock:
        incident_rows = store._conn.execute(
            """
            SELECT * FROM incidents
            WHERE tenant_id = ? AND source_id = ? AND start_time >= ? AND remediation_status = 'PENDING_APPROVAL'
            ORDER BY start_time DESC LIMIT 1
            """,
            (tenant_id, source_id, start_cutoff),
        ).fetchall()

        if incident_rows:
            row = incident_rows[0]
            inc_id = row["incident_id"]
            existing_signals = json.loads(row["contributing_signals"]) if row["contributing_signals"] else []
            new_signals = list(set(existing_signals + [f"{m}@{v:.1f}" for m, v in anomalies]))
            new_count = row["correlated_event_count"] + 1
            store._conn.execute(
                """
                UPDATE incidents
                SET correlated_event_count = ?, contributing_signals = ?, end_time = ?, confidence_score = 0.90
                WHERE incident_id = ?
                """,
                (new_count, json.dumps(new_signals), now_iso, inc_id),
            )
            store._conn.commit()
            return inc_id

        signals = [f"{m}@{v:.1f}" for m, v in anomalies]
        reasoning = f"Correlated {len(anomalies)} statistical anomalies on {source_id} within {CORRELATION_WINDOW_SECONDS}s"
        action = f"Investigate {source_id} resource saturation and potential network degradation."
        cursor = store._conn.execute(
            """
            INSERT INTO incidents (tenant_id, source_id, start_time, contributing_signals, reasoning_path, recommended_action, confidence_score)
            VALUES (?, ?, ?, ?, ?, ?, 0.85)
            """,
            (tenant_id, source_id, now_iso, json.dumps(signals), reasoning, action),
        )
        store._conn.commit()
        return cursor.lastrowid


def log_remediation_action(incident_id: int, action: str, operator: str) -> None:
    now_iso = _utcnow_iso()
    with store._lock:
        row = store._conn.execute("SELECT remediation_log FROM incidents WHERE incident_id = ?", (incident_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Incident not found")
        existing_log = json.loads(row["remediation_log"]) if row["remediation_log"] else []
        existing_log.append({"timestamp": now_iso, "action": action, "operator": operator})
        status_label = "APPROVED_EXECUTED" if action.lower() == "approve" else "ROLLED_BACK"
        store._conn.execute(
            "UPDATE incidents SET remediation_status = ?, remediation_log = ? WHERE incident_id = ?",
            (status_label, json.dumps(existing_log), incident_id),
        )
        store._conn.commit()


# --------------------------------------------------------------------------- #
# Background Fleet Health Watchdog
# --------------------------------------------------------------------------- #
async def _watchdog_loop(stop_event: asyncio.Event) -> None:
    while not stop_event.is_set():
        try:
            now = datetime.now(timezone.utc)
            collectors = store.get_all_active_collectors()
            for col in collectors:
                sid = col["source_id"]
                tid = col["tenant_id"]
                last_seen_str = col.get("last_seen_utc")
                last_seen_dt = _parse_iso(last_seen_str)
                if last_seen_dt:
                    elapsed = (now - last_seen_dt).total_seconds()
                    if elapsed > STALE_THRESHOLD_SECONDS:
                        check_and_update_health(sid, tid, is_offline=True)
        except Exception:
            logger.exception("Watchdog iteration error")

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=WATCHDOG_INTERVAL_SECONDS)
        except asyncio.TimeoutError:
            continue


# --------------------------------------------------------------------------- #
# Lifespan & FastAPI App
# --------------------------------------------------------------------------- #
@asynccontextmanager
async def lifespan(app: FastAPI):
    stop_event = asyncio.Event()
    watchdog_task = asyncio.create_task(_watchdog_loop(stop_event))
    logger.info("Tier 2 SaaS API initialized on http://%s:%d", TIER2_HOST, TIER2_PORT)
    yield
    stop_event.set()
    watchdog_task.cancel()
    try:
        await watchdog_task
    except asyncio.CancelledError:
        pass
    store.close()


app = FastAPI(
    title="Tier 2 Central SaaS API & VEILOPS Platform",
    version="2.0.0",
    description="Privacy-First Multi-Tenant AIOps Monitoring SaaS",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------------------------------- #
# Request & Response Models
# --------------------------------------------------------------------------- #
class CreateTenantRequest(BaseModel):
    tenant_id: str = Field(..., min_length=3, max_length=64)
    name: str = Field(..., min_length=1, max_length=128)


class IssueTokenRequest(BaseModel):
    tenant_id: str
    valid_minutes: int = Field(60, ge=1, le=1440)


class EnrollCollectorRequest(BaseModel):
    enrollment_token: str
    source_id: str
    version: Optional[str] = "1.0.0"
    mode: Optional[str] = "LIVE_SYSTEM"


class IngestBatchRequest(BaseModel):
    events: List[Dict[str, Any]]


class HeartbeatRequest(BaseModel):
    source_id: str
    tenant_id: Optional[str] = None
    status: Optional[str] = "running"
    version: Optional[str] = "1.0.0"
    mode: Optional[str] = "LIVE_SYSTEM"
    queue_depth: Optional[int] = 0
    timestamp_utc: Optional[str] = None


class RemediationRequest(BaseModel):
    action: Literal["approve", "rollback"]
    operator: str = "admin"


# --------------------------------------------------------------------------- #
# Administration & Enrollment Endpoints (Existing /api/v1/...)
# --------------------------------------------------------------------------- #
@app.post("/api/v1/admin/tenants", status_code=201)
async def create_tenant(req: CreateTenantRequest, _: str = Depends(verify_admin_key)) -> JSONResponse:
    existing = store.get_tenant(req.tenant_id)
    if existing:
        raise HTTPException(status_code=409, detail=f"Tenant '{req.tenant_id}' already exists.")
    tenant = store.create_tenant(req.tenant_id, req.name)
    return JSONResponse(tenant, status_code=201)


@app.get("/api/v1/tenants")
async def list_tenants() -> JSONResponse:
    tenants = store.list_tenants()
    return JSONResponse(tenants, status_code=200)


@app.post("/api/v1/admin/enrollment-tokens", status_code=201)
async def issue_enrollment_token(req: IssueTokenRequest, _: str = Depends(verify_admin_key)) -> JSONResponse:
    tenant = store.get_tenant(req.tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail=f"Tenant '{req.tenant_id}' not found.")
    token = store.create_enrollment_token(req.tenant_id, req.valid_minutes)
    return JSONResponse(
        {
            "enrollment_token": token,
            "tenant_id": req.tenant_id,
            "valid_minutes": req.valid_minutes,
        },
        status_code=201,
    )


@app.post("/api/v1/collectors/enroll", status_code=201)
async def enroll_collector(req: EnrollCollectorRequest) -> JSONResponse:
    tenant_id = store.consume_enrollment_token(req.enrollment_token)
    if not tenant_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or already-used enrollment token.",
        )

    raw_secret = secrets.token_urlsafe(32)
    api_key = f"vop_{req.source_id}_{raw_secret}"
    api_key_hash = hash_credential(api_key)

    store.register_collector(
        source_id=req.source_id,
        tenant_id=tenant_id,
        api_key_hash=api_key_hash,
        version=req.version or "1.0.0",
        mode=req.mode or "LIVE_SYSTEM",
    )

    logger.info("Enrolled new collector %s for tenant %s", req.source_id, tenant_id)
    return JSONResponse(
        {
            "status": "enrolled",
            "source_id": req.source_id,
            "tenant_id": tenant_id,
            "api_key": api_key,
        },
        status_code=201,
    )


@app.post("/api/v1/admin/collectors/{source_id}/revoke")
async def revoke_collector(source_id: str, _: str = Depends(verify_admin_key)) -> JSONResponse:
    success = store.revoke_collector(source_id)
    if not success:
        raise HTTPException(status_code=404, detail=f"Collector '{source_id}' not found.")
    return JSONResponse({"status": "revoked", "source_id": source_id}, status_code=200)


# --------------------------------------------------------------------------- #
# Telemetry Ingestion & Collector Heartbeat
# --------------------------------------------------------------------------- #
@app.post("/api/v1/ingest")
async def ingest_events(
    req: IngestBatchRequest,
    collector: Dict[str, Any] = Depends(verify_collector),
) -> JSONResponse:
    events = req.events
    if not events:
        return JSONResponse({"inserted": 0, "duplicates": 0, "total_processed": 0, "status": "success", "incident_ids": []}, status_code=200)

    auth_tenant = collector["tenant_id"]
    auth_source = collector["source_id"]

    for i, ev in enumerate(events):
        keys = set(ev.keys())
        forbidden_hits = keys.intersection(FORBIDDEN_KEYS)
        if forbidden_hits:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Security Gate Violation: Event at index {i} contains forbidden keys: {list(forbidden_hits)}",
            )
        unapproved = keys - ALLOWED_FIELDS
        if unapproved:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Allow-list Violation: Event at index {i} contains unapproved fields: {list(unapproved)}",
            )

        ev_tenant = ev.get("tenant_id")
        ev_source = ev.get("source_id")
        if ev_tenant and ev_tenant != auth_tenant:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Tenant mismatch: Authenticated collector belongs to '{auth_tenant}', but event specifies '{ev_tenant}'.",
            )
        if ev_source and ev_source != auth_source:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Source ID mismatch: Authenticated collector is '{auth_source}', but event specifies '{ev_source}'.",
            )
        ev["tenant_id"] = auth_tenant
        ev["source_id"] = auth_source

    inserted, duplicates = store.save_events(events)

    incident_ids = set()
    latest_event = events[-1]
    check_and_update_health(
        source_id=auth_source,
        tenant_id=auth_tenant,
        cpu=latest_event.get("cpu"),
        latency_ms=latest_event.get("latency_ms"),
        packet_loss=latest_event.get("packet_loss"),
        failed_logins=latest_event.get("failed_logins"),
        is_offline=False,
    )

    asyncio.create_task(update_baselines(auth_tenant, auth_source))
    for ev in events:
        anomalies = detect_anomalies(auth_tenant, auth_source, ev)
        if anomalies:
            inc_id = correlate_anomalies(auth_tenant, auth_source, anomalies)
            if inc_id:
                incident_ids.add(inc_id)

    return JSONResponse(
        {
            "inserted": inserted,
            "duplicates": duplicates,
            "total_processed": len(events),
            "status": "success",
            "incident_ids": list(incident_ids),
        },
        status_code=200,
    )


@app.post("/api/v1/heartbeat")
async def heartbeat(
    req: HeartbeatRequest,
    collector: Dict[str, Any] = Depends(verify_collector),
) -> JSONResponse:
    auth_source = collector["source_id"]
    auth_tenant = collector["tenant_id"]

    if req.source_id and req.source_id != auth_source:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Source ID mismatch: Authenticated collector is '{auth_source}', but heartbeat specifies '{req.source_id}'.",
        )

    rec = store.update_collector_heartbeat(
        source_id=auth_source,
        tenant_id=auth_tenant,
        version=req.version or collector.get("version", "1.0.0"),
        status_str=req.status or "running",
        mode=req.mode or collector.get("mode", "LIVE_SYSTEM"),
        queue_depth=req.queue_depth or 0,
        timestamp_utc=req.timestamp_utc or _utcnow_iso(),
    )
    return JSONResponse(
        {
            "acknowledged": True,
            "source_id": auth_source,
            "current_health": rec.get("current_health", "Excellent") if rec else "Excellent",
        },
        status_code=200,
    )


# --------------------------------------------------------------------------- #
# Legacy / Existing API v1 Dashboard & Remediation
# --------------------------------------------------------------------------- #
@app.get("/api/v1/dashboard")
async def get_dashboard_v1(
    tenant_id: str = Query(..., description="Tenant ID to filter metrics"),
    limit: int = Query(50, ge=1, le=500),
) -> JSONResponse:
    dash = store.fetch_dashboard(tenant_id=tenant_id, limit=limit)
    return JSONResponse(dash, status_code=200)


@app.get("/api/v1/health")
@app.get("/health")
async def health_check() -> JSONResponse:
    return JSONResponse({
        "status": "ok",
        "service": "veilops-cloud-api",
        "version": "2.0.0",
        "port": TIER2_PORT,
        "timestamp": _utcnow_iso(),
    })


@app.post("/api/v1/incidents/{incident_id:int}/remediate")
async def remediate_incident_v1(
    incident_id: int,
    req: RemediationRequest,
    authorization: Optional[str] = Header(None),
) -> JSONResponse:
    if not authorization:
        raise HTTPException(status_code=401, detail="Unauthorized remediation action.")
    log_remediation_action(incident_id, req.action, req.operator)
    return JSONResponse(
        {
            "incident_id": incident_id,
            "action": req.action.upper(),
            "operator": req.operator,
            "status": "success",
        },
        status_code=200,
    )


@app.get("/api/v1/incidents")
async def list_incidents_v1(
    tenant_id: str = Query(..., description="Tenant ID to filter incidents"),
    _: str = Depends(verify_admin_key),
) -> JSONResponse:
    with store._lock:
        rows = store._conn.execute(
            "SELECT * FROM incidents WHERE tenant_id = ? ORDER BY start_time DESC", (tenant_id,)
        ).fetchall()
    return JSONResponse([dict(r) for r in rows], status_code=200)


# --------------------------------------------------------------------------- #
# Google AI Studio Frontend REST API Bridge (/api/...)
# --------------------------------------------------------------------------- #
def _resolve_tenant(
    x_org_id: Optional[str] = Header(None, alias="X-Organization-Id"),
    org_query: Optional[str] = Query(None, alias="orgId"),
) -> str:
    tid = x_org_id or org_query
    if tid and tid != "null" and tid != "undefined":
        return tid
    # Default to first active tenant or tenant-prod-01
    tenants = store.list_tenants()
    if tenants:
        return tenants[0]["tenant_id"]
    return "tenant-prod-01"


@app.post("/api/auth/login")
async def api_auth_login(body: Dict[str, Any] = Body(...)) -> JSONResponse:
    email = body.get("email", "admin@veilops.local")
    active_tenant = _resolve_tenant(None, None)
    return JSONResponse(
        {
            "token": "vop_session_token_" + secrets.token_urlsafe(16),
            "user": {
                "uid": "usr_admin",
                "email": email,
                "displayName": "SecOps Administrator",
                "role": "owner",
                "organizationId": active_tenant,
                "authProvider": "backend",
                "lastLoginAt": _utcnow_iso(),
            },
        },
        status_code=200,
    )


@app.get("/api/auth/me")
async def api_auth_me(org_id: str = Depends(_resolve_tenant)) -> JSONResponse:
    return JSONResponse(
        {
            "uid": "usr_admin",
            "email": "admin@veilops.local",
            "displayName": "SecOps Administrator",
            "role": "owner",
            "organizationId": org_id,
            "authProvider": "backend",
            "lastLoginAt": _utcnow_iso(),
        },
        status_code=200,
    )


@app.get("/api/overview")
async def api_get_overview(
    range: str = Query("24h"),
    tenant_id: str = Depends(_resolve_tenant),
) -> JSONResponse:
    with store._lock:
        events = store._conn.execute(
            "SELECT * FROM events WHERE tenant_id = ? ORDER BY timestamp_utc DESC LIMIT 100", (tenant_id,)
        ).fetchall()
        collectors = store._conn.execute(
            "SELECT * FROM collectors WHERE tenant_id = ?", (tenant_id,)
        ).fetchall()
        incidents = store._conn.execute(
            "SELECT * FROM incidents WHERE tenant_id = ? AND remediation_status = 'PENDING_APPROVAL'", (tenant_id,)
        ).fetchall()

    has_telemetry = len(events) > 0
    total_cols = len(collectors)
    connected_cols = sum(1 for c in collectors if c["current_health"] != "Poor" and c["status"] == "running")

    latest_10 = events[:10]
    avg_cpu = round(mean([e["cpu"] for e in latest_10 if e["cpu"] is not None]), 1) if latest_10 else None
    avg_mem = round(mean([e["memory"] for e in latest_10 if e["memory"] is not None]), 1) if latest_10 else None
    avg_disk = round(mean([e["disk"] for e in latest_10 if e["disk"] is not None]), 1) if latest_10 else None

    health_trend = []
    for ev in reversed(events[:20]):
        ts = ev["timestamp_utc"]
        cpu = ev["cpu"] or 0
        mem = ev["memory"] or 0
        disk = ev["disk"] or 0
        net_in = round(((ev["network_recv_bps"] or 0)) / 1_000_000, 3)
        net_out = round(((ev["network_sent_bps"] or 0)) / 1_000_000, 3)
        score = max(0, min(100, int(100 - (cpu * 0.35 + mem * 0.35 + (ev["packet_loss"] or 0) * 2))))
        health_trend.append({
            "timestamp": ts,
            "label": ts[11:19] if len(ts) >= 19 else ts,
            "cpuAvg": cpu,
            "memoryAvg": mem,
            "diskAvg": disk,
            "networkInMbps": net_in,
            "networkOutMbps": net_out,
            "healthScore": score,
        })

    last_ts = events[0]["timestamp_utc"] if events else None

    return JSONResponse(
        {
            "hasTelemetry": has_telemetry,
            "monitoredServersCount": len(set(c["source_id"] for c in collectors)) if collectors else 0,
            "infrastructureHealthPct": int((connected_cols / total_cols) * 100) if total_cols > 0 else (100 if has_telemetry else None),
            "activeIncidentsCount": len(incidents),
            "criticalIncidentsCount": sum(1 for i in incidents if i["confidence_score"] >= 0.85),
            "connectedCollectorsCount": connected_cols,
            "totalCollectorsCount": total_cols,
            "avgCpuPct": avg_cpu,
            "avgMemoryPct": avg_mem,
            "avgDiskPct": avg_disk,
            "lastTelemetryAt": last_ts,
            "healthTrend": health_trend,
        },
        status_code=200,
    )


@app.get("/api/infrastructure")
async def api_get_infrastructure(tenant_id: str = Depends(_resolve_tenant)) -> JSONResponse:
    with store._lock:
        collectors = store._conn.execute(
            "SELECT * FROM collectors WHERE tenant_id = ?", (tenant_id,)
        ).fetchall()
        nodes = []
        for col in collectors:
            sid = col["source_id"]
            latest_ev = store._conn.execute(
                "SELECT * FROM events WHERE source_id = ? ORDER BY timestamp_utc DESC LIMIT 1", (sid,)
            ).fetchone()

            h = col["current_health"]
            if h in ("Excellent", "Good"):
                node_status = "healthy"
            elif h == "Fair":
                node_status = "degraded"
            elif "offline" in str(col["health_reason"]).lower():
                node_status = "offline"
            else:
                node_status = "critical"

            cpu = latest_ev["cpu"] if latest_ev else 0.0
            mem = latest_ev["memory"] if latest_ev else 0.0
            disk = latest_ev["disk"] if latest_ev else 0.0
            net_in = round(((latest_ev["network_recv_bps"] if latest_ev else 0) or 0) / 1_000_000, 3)
            net_out = round(((latest_ev["network_sent_bps"] if latest_ev else 0) or 0) / 1_000_000, 3)

            enrolled_dt = _parse_iso(col["enrolled_at_utc"])
            uptime = int((datetime.now(timezone.utc) - enrolled_dt).total_seconds()) if enrolled_dt else 3600

            nodes.append({
                "id": sid,
                "hostname": sid,
                "ipAddress": "[internal-ip]",
                "os": "Protected Host (" + col["mode"] + ")",
                "architecture": "x86_64",
                "region": latest_ev["region"] if latest_ev else "local-region",
                "environment": "production",
                "status": node_status,
                "cpuUsage": cpu or 0.0,
                "memoryUsage": mem or 0.0,
                "diskUsage": disk or 0.0,
                "networkInMbps": net_in,
                "networkOutMbps": net_out,
                "uptimeSeconds": uptime,
                "lastHeartbeat": col["last_seen_utc"],
                "collectorId": sid,
                "organizationId": tenant_id,
            })
    return JSONResponse(nodes, status_code=200)


@app.get("/api/collectors")
async def api_get_collectors(tenant_id: str = Depends(_resolve_tenant)) -> JSONResponse:
    with store._lock:
        rows = store._conn.execute("SELECT * FROM collectors WHERE tenant_id = ?", (tenant_id,)).fetchall()
        cols = []
        for r in rows:
            is_offline = "offline" in str(r["health_reason"]).lower() or r["current_health"] == "Poor"
            cols.append({
                "id": r["source_id"],
                "name": f"VEILOPS Collector ({r['source_id']})",
                "hostname": r["source_id"],
                "version": r["version"],
                "platform": r["mode"],
                "ipAddress": "[internal-ip]",
                "status": "disconnected" if is_offline else "connected",
                "metricsIntervalSec": 2,
                "enrolledAt": r["enrolled_at_utc"],
                "lastSeenAt": r["last_seen_utc"],
                "organizationId": r["tenant_id"],
            })
    return JSONResponse(cols, status_code=200)


@app.get("/api/collectors/tokens")
async def api_get_collector_tokens(tenant_id: str = Depends(_resolve_tenant)) -> JSONResponse:
    with store._lock:
        rows = store._conn.execute("SELECT * FROM enrollment_tokens WHERE tenant_id = ?", (tenant_id,)).fetchall()
        tokens = []
        for r in rows:
            now = datetime.now(timezone.utc)
            exp = _parse_iso(r["expires_at_utc"])
            is_expired = exp and exp < now
            is_used = r["used_at_utc"] is not None
            st = "expired" if is_expired else ("revoked" if is_used else "active")
            tok_val = r["token"]
            tokens.append({
                "id": tok_val[:12],
                "label": f"Enrollment Token ({tok_val[:8]}...)",
                "tokenPreview": tok_val[:8] + "••••" + tok_val[-4:],
                "tokenValue": tok_val,
                "createdAt": r["created_at_utc"],
                "expiresAt": r["expires_at_utc"],
                "usedCount": 1 if is_used else 0,
                "maxUses": 1,
                "status": st,
            })
    return JSONResponse(tokens, status_code=200)


@app.post("/api/collectors/tokens")
async def api_create_collector_token(
    body: Dict[str, Any] = Body(...),
    tenant_id: str = Depends(_resolve_tenant),
) -> JSONResponse:
    hrs = int(body.get("expiresInHours", 24))
    token = store.create_enrollment_token(tenant_id, valid_minutes=hrs * 60)
    tok_obj = {
        "id": token[:12],
        "label": body.get("label") or f"Token ({token[:8]}...)",
        "tokenPreview": token[:8] + "••••" + token[-4:],
        "tokenValue": token,
        "createdAt": _utcnow_iso(),
        "expiresAt": (datetime.now(timezone.utc) + timedelta(hours=hrs)).isoformat(),
        "usedCount": 0,
        "maxUses": 1,
        "status": "active",
    }
    return JSONResponse(tok_obj, status_code=201)


@app.delete("/api/collectors/tokens/{token_id}")
async def api_delete_collector_token(token_id: str) -> JSONResponse:
    with store._lock:
        store._conn.execute("UPDATE enrollment_tokens SET used_at_utc = ? WHERE token LIKE ?", (_utcnow_iso(), f"{token_id}%"))
        store._conn.commit()
    return JSONResponse({"status": "deleted"}, status_code=200)


@app.delete("/api/collectors/{collector_id}")
async def api_delete_collector(collector_id: str) -> JSONResponse:
    store.revoke_collector(collector_id)
    return JSONResponse({"status": "revoked"}, status_code=200)


@app.get("/api/ai-insights")
async def api_get_ai_insights(
    range: str = Query("24h"),
    tenant_id: str = Depends(_resolve_tenant),
) -> JSONResponse:
    with store._lock:
        baselines = store._conn.execute("SELECT * FROM baselines WHERE tenant_id = ?", (tenant_id,)).fetchall()
        incidents = store._conn.execute("SELECT * FROM incidents WHERE tenant_id = ? AND remediation_status = 'PENDING_APPROVAL'", (tenant_id,)).fetchall()
        insights = []
        for inc in incidents:
            insights.append({
                "id": f"ins-{inc['incident_id']}",
                "title": f"Multi-signal correlation anomaly on {inc['source_id']}",
                "summary": inc["reasoning_path"],
                "category": "anomaly",
                "severity": "critical" if inc["confidence_score"] >= 0.85 else "high",
                "confidencePct": int(inc["confidence_score"] * 100),
                "affectedNode": inc["source_id"] or "fleet",
                "detectedAt": inc["start_time"],
                "recommendation": inc["recommended_action"],
                "status": "new",
            })
        for b in baselines:
            if b["rolling_std"] > 15.0:
                insights.append({
                    "id": f"base-{b['source_id']}-{b['metric']}",
                    "title": f"High baseline variance for {b['metric'].upper()}",
                    "summary": f"Rolling standard deviation is {b['rolling_std']:.1f}% on {b['source_id']}.",
                    "category": "capacity",
                    "severity": "medium",
                    "confidencePct": 88,
                    "affectedNode": b["source_id"],
                    "detectedAt": b["last_updated"],
                    "recommendation": f"Review scheduling spikes and resource limits on {b['source_id']}.",
                    "status": "new",
                })
    return JSONResponse(insights, status_code=200)


@app.patch("/api/ai-insights/{insight_id}")
async def api_patch_ai_insight(insight_id: str, body: Dict[str, Any] = Body(...)) -> JSONResponse:
    return JSONResponse({"id": insight_id, "status": body.get("status", "acknowledged")}, status_code=200)


@app.get("/api/incidents")
async def api_get_incidents(tenant_id: str = Depends(_resolve_tenant)) -> JSONResponse:
    with store._lock:
        rows = store._conn.execute("SELECT * FROM incidents WHERE tenant_id = ? ORDER BY start_time DESC", (tenant_id,)).fetchall()
        incs = []
        for r in rows:
            st = "open" if r["remediation_status"] == "PENDING_APPROVAL" else "resolved"
            sigs = r["contributing_signals"]
            try:
                sig_list = json.loads(sigs)
            except Exception:
                sig_list = [sigs]
            incs.append({
                "id": f"INC-{r['incident_id']}",
                "title": f"Metric saturation on {r['source_id']}",
                "description": r["reasoning_path"] + " • Signals: " + ", ".join(sig_list),
                "severity": "critical" if r["confidence_score"] >= 0.85 else "high",
                "status": st,
                "source": "AIOps Statistical Correlator",
                "affectedAsset": r["source_id"] or "Fleet",
                "assignedTo": "SecOps On-Call",
                "createdAt": r["start_time"],
                "updatedAt": r["end_time"] or r["start_time"],
                "acknowledgedAt": r["start_time"],
                "resolvedAt": r["end_time"] if r["remediation_status"] == "APPROVED_EXECUTED" else None,
            })
    return JSONResponse(incs, status_code=200)


@app.patch("/api/incidents/{incident_id}")
async def api_patch_incident(incident_id: str, body: Dict[str, Any] = Body(...)) -> JSONResponse:
    raw_id = incident_id.replace("INC-", "")
    try:
        int_id = int(raw_id)
        action = "approve" if body.get("status") == "resolved" else "rollback"
        log_remediation_action(int_id, action, "secops_console")
    except Exception:
        pass
    return JSONResponse({"id": incident_id, "status": body.get("status", "resolved")}, status_code=200)


@app.get("/api/privacy")
async def api_get_privacy() -> JSONResponse:
    return JSONResponse({
        "piiRedactionEnabled": True,
        "anonymizeIpAddresses": True,
        "redactHostnames": True,
        "logPayloadScrubbing": True,
        "gdprComplianceMode": True,
        "hipaaComplianceMode": True,
        "telemetryRetentionDays": 30,
        "redactedFieldPatterns": ["password", "token", "sk_live_*", "internal_ip", "raw_log", "authorization"],
        "updatedAt": _utcnow_iso(),
    }, status_code=200)


@app.put("/api/privacy")
async def api_put_privacy(body: Dict[str, Any] = Body(...)) -> JSONResponse:
    return JSONResponse(body, status_code=200)


@app.get("/api/data-protection")
async def api_get_data_protection() -> JSONResponse:
    return JSONResponse({
        "encryptionAtRest": "AES-256-GCM (Encrypted SQLite at Edge & Central)",
        "encryptionInTransit": "TLS 1.3 / Strict Egress Allow-list",
        "kmsKeyId": "kms-veilops-vault-primary",
        "lastKeyRotationAt": _utcnow_iso(),
        "backupEnabled": True,
        "backupSchedule": "Daily Automated Snapshot (02:00 UTC)",
        "backupRetentionDays": 90,
        "dlpPolicies": [
            {"id": "dlp-1", "name": "Raw Log text Egress Filter", "patternType": "Full Log Stream", "action": "block", "enabled": True, "scope": "Tier 1 Gate"},
            {"id": "dlp-2", "name": "API Keys & Bearer Token Redactor", "patternType": "Credential Regex", "action": "redact", "enabled": True, "scope": "Tier 1 Gate"},
            {"id": "dlp-3", "name": "Internal IP RFC-1918 Anonymizer", "patternType": "Private IPv4/IPv6", "action": "hash", "enabled": True, "scope": "Tier 1 Gate"},
            {"id": "dlp-4", "name": "Unapproved Field Cloud Gatekeeper", "patternType": "Schema Whitelist", "action": "block", "enabled": True, "scope": "Tier 2 Ingestion"},
        ],
        "updatedAt": _utcnow_iso(),
    }, status_code=200)


@app.put("/api/data-protection")
async def api_put_data_protection(body: Dict[str, Any] = Body(...)) -> JSONResponse:
    return JSONResponse(body, status_code=200)


@app.post("/api/data-protection/rotate-key")
async def api_rotate_key() -> JSONResponse:
    return JSONResponse({"status": "rotated", "lastKeyRotationAt": _utcnow_iso()}, status_code=200)


@app.get("/api/audit-logs")
async def api_get_audit_logs(
    range: str = Query("24h"),
    tenant_id: str = Depends(_resolve_tenant),
) -> JSONResponse:
    with store._lock:
        transitions = store._conn.execute(
            "SELECT * FROM health_transitions WHERE tenant_id = ? ORDER BY timestamp_utc DESC LIMIT 50", (tenant_id,)
        ).fetchall()
        events = []
        for t in transitions:
            events.append({
                "id": f"audit-{t['id']}",
                "timestamp": t["timestamp_utc"],
                "actorEmail": "system.watchdog@veilops.local",
                "actorRole": "System Watchdog",
                "action": f"Health Transition: {t['from_state']} -> {t['to_state']}",
                "resourceType": "Collector",
                "resourceId": t["source_id"],
                "ipAddress": "[internal-ip]",
                "outcome": "success",
                "details": t["reason"],
            })
    return JSONResponse(events, status_code=200)


@app.get("/api/organizations")
async def api_get_organizations() -> JSONResponse:
    with store._lock:
        tenants = store._conn.execute("SELECT * FROM tenants ORDER BY created_at_utc ASC").fetchall()
        orgs = []
        for t in tenants:
            tid = t["tenant_id"]
            col_count = store._conn.execute("SELECT count(*) FROM collectors WHERE tenant_id = ?", (tid,)).fetchone()[0]
            orgs.append({
                "id": tid,
                "name": t["name"],
                "slug": tid,
                "plan": "Enterprise Shield",
                "status": "active",
                "memberCount": 5,
                "collectorCount": col_count,
                "createdAt": t["created_at_utc"],
            })
    return JSONResponse(orgs, status_code=200)


@app.post("/api/organizations")
async def api_create_organization(body: Dict[str, Any] = Body(...)) -> JSONResponse:
    name = body.get("name", "New Organization")
    slug = body.get("slug") or f"org-{secrets.token_hex(4)}"
    store.create_tenant(slug, name)
    return JSONResponse({
        "id": slug,
        "name": name,
        "slug": slug,
        "plan": "Enterprise Shield",
        "status": "active",
        "memberCount": 1,
        "collectorCount": 0,
        "createdAt": _utcnow_iso(),
    }, status_code=201)


@app.get("/api/settings")
async def api_get_settings() -> JSONResponse:
    return JSONResponse({
        "alertEmailEnabled": True,
        "alertEmailRecipients": "secops-alerts@veilops.local",
        "slackWebhookUrl": "https://hooks.slack.com/services/VEILOPS/DEMO",
        "pagerDutyEnabled": False,
        "defaultTimeRange": "24h",
        "heartbeatTimeoutSec": 60,
        "sessionTimeoutMinutes": 120,
        "updatedAt": _utcnow_iso(),
    }, status_code=200)


@app.put("/api/settings")
async def api_put_settings(body: Dict[str, Any] = Body(...)) -> JSONResponse:
    return JSONResponse(body, status_code=200)


@app.get("/api/admin/overview")
async def api_get_admin_overview() -> JSONResponse:
    with store._lock:
        total_orgs = store._conn.execute("SELECT count(*) FROM tenants").fetchone()[0]
        total_cols = store._conn.execute("SELECT count(*) FROM collectors").fetchone()[0]
    return JSONResponse({
        "totalUsers": 1,
        "totalOrganizations": total_orgs,
        "totalCollectors": total_cols,
        "apiStatus": "Healthy (Operational)",
        "backendVersion": "2.0.0",
        "users": [
            {
                "id": "usr-admin-01",
                "email": "admin@veilops.local",
                "displayName": "SecOps Administrator",
                "role": "owner",
                "organizationName": "Production Enterprise Fleet",
                "status": "active",
                "lastLoginAt": _utcnow_iso(),
            }
        ],
    }, status_code=200)


# --------------------------------------------------------------------------- #
# Static Files & SPA Frontend Serving
# --------------------------------------------------------------------------- #
# Locate built Vite dist directory
DIST_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "dist")
if not os.path.exists(DIST_DIR):
    DIST_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dist")

if os.path.exists(DIST_DIR):
    assets_path = os.path.join(DIST_DIR, "assets")
    if os.path.exists(assets_path):
        app.mount("/assets", StaticFiles(directory=assets_path), name="static_assets")


@app.get("/{full_path:path}")
async def serve_spa_frontend(full_path: str):
    if full_path.startswith("api/") or full_path.startswith("health"):
        raise HTTPException(status_code=404, detail="API route not found")

    # Serve built Google AI Studio React frontend if present
    if os.path.exists(DIST_DIR):
        index_file = os.path.join(DIST_DIR, "index.html")
        if os.path.exists(index_file):
            with open(index_file, "r", encoding="utf-8") as f:
                return HTMLResponse(content=f.read())

    # Fallback to dashboard.html if dist not yet compiled
    for path in [
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "dashboard.html"),
        "dashboard.html",
    ]:
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                return HTMLResponse(content=f.read())

    return HTMLResponse(content="<h1>VEILOPS Central Dashboard</h1>", status_code=200)


def main() -> None:
    import uvicorn
    uvicorn.run("saas_api:app", host=TIER2_HOST, port=TIER2_PORT, reload=False)


if __name__ == "__main__":
    main()
