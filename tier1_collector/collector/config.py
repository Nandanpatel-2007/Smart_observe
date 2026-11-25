"""Central configuration for the Tier 1 Local Collector."""

from __future__ import annotations

import json
import os
from enum import Enum

# --------------------------------------------------------------------------- #
# Runtime Mode & Flags
# --------------------------------------------------------------------------- #
DEV_MODE: bool = os.getenv("DEV_MODE", "false").lower() in ("true", "1", "yes")

class CollectorMode(str, Enum):
    LIVE_SYSTEM = "LIVE_SYSTEM"
    ORGANIZER_STREAM = "ORGANIZER_STREAM"

# --------------------------------------------------------------------------- #
# Server / transport
# --------------------------------------------------------------------------- #
LOCAL_HOST: str = os.getenv("TIER1_HOST", "127.0.0.1")
LOCAL_PORT: int = int(os.getenv("TIER1_PORT", "8001"))

TIER2_BASE_URL: str = os.getenv("TIER2_BASE_URL", "http://127.0.0.1:8002")
TIER2_INGEST_PATH: str = "/api/v1/ingest"
TIER2_HEARTBEAT_PATH: str = "/api/v1/heartbeat"
TIER2_ENROLL_PATH: str = "/api/v1/collectors/enroll"

# --------------------------------------------------------------------------- #
# Paths & Credentials
# --------------------------------------------------------------------------- #
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH: str = os.getenv("TIER1_DB_PATH", os.path.join(BASE_DIR, "local_buffer.db"))
LOG_PATH: str = os.getenv("TIER1_LOG_PATH", os.path.join(BASE_DIR, "app.log"))
CREDENTIALS_FILE: str = os.getenv("TIER1_CREDENTIALS_FILE", os.path.join(BASE_DIR, "collector_credentials.json"))

def load_stored_api_key() -> str:
    # 1. Environment variable
    env_token = os.getenv("TIER1_API_KEY") or os.getenv("TIER1_EGRESS_TOKEN")
    if env_token:
        return env_token
    # 2. Local credentials file
    if os.path.exists(CREDENTIALS_FILE):
        try:
            with open(CREDENTIALS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data.get("api_key", "")
        except Exception:
            pass
    # 3. Development fallback token
    if DEV_MODE:
        return "collector-secret-token"
    return ""

EGRESS_AUTH_TOKEN: str = load_stored_api_key()
ENROLLMENT_TOKEN: str = os.getenv("TIER1_ENROLLMENT_TOKEN", "")

# --------------------------------------------------------------------------- #
# Runtime Tuning
# --------------------------------------------------------------------------- #
SAMPLE_INTERVAL_SECONDS: float = float(os.getenv("TIER1_SAMPLE_INTERVAL_SECONDS", "2.0"))
EGRESS_BATCH_SIZE: int = int(os.getenv("TIER1_BATCH_SIZE", "20"))
EGRESS_INTERVAL_SECONDS: float = float(os.getenv("TIER1_EGRESS_INTERVAL_SECONDS", "2.0"))
HEARTBEAT_INTERVAL_SECONDS: float = float(os.getenv("TIER1_HEARTBEAT_INTERVAL_SECONDS", "10.0"))
HTTP_TIMEOUT_SECONDS: float = float(os.getenv("TIER1_HTTP_TIMEOUT_SECONDS", "5.0"))

# --------------------------------------------------------------------------- #
# Provenance Metadata
# --------------------------------------------------------------------------- #
TENANT_ID: str = os.getenv("TIER1_TENANT_ID", "tenant-default")
REGION: str = os.getenv("TIER1_REGION", "local-region")
SOURCE_TIMEZONE: str = os.getenv("TIER1_SOURCE_TZ", "UTC")

# --------------------------------------------------------------------------- #
# Allow-list: the ONLY fields permitted to leave Tier 1.
# --------------------------------------------------------------------------- #
ALLOWED_EGRESS_FIELDS: frozenset[str] = frozenset(
    {
        "payload_id",          # UUID4 — unique event id generated before gate
        "tenant_id",           # logical tenant
        "region",              # deployment region
        "source_id",           # pseudonymous host id (SHA-256 of hostname)
        "timestamp_utc",       # ISO-8601 UTC
        "source_timezone",     # collector's timezone
        "cpu",                 # CPU %
        "memory",              # memory %
        "disk",                # disk %
        "network_sent_bps",    # outbound network bytes/sec
        "network_recv_bps",    # inbound network bytes/sec
        "latency_ms",          # TCP probe latency (ms)
        "packet_loss",         # packet loss %
        "failed_logins",       # failed login count
        "event_category",      # e.g. system | security | network
        "severity",            # info | warning | critical
        "summary",             # short, non-sensitive summary text
    }
)
