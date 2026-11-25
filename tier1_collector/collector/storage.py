"""Persistent SQLite outbox for Tier 1."""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, List

from .config import DB_PATH

_SCHEMA = """
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS egress_audit (
    payload_id           TEXT PRIMARY KEY,
    raw_local_json       TEXT NOT NULL,
    approved_egress_json TEXT NOT NULL,
    dropped_fields       TEXT NOT NULL,
    delivery_status      TEXT NOT NULL DEFAULT 'BUFFERED',
    created_at_utc       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_egress_status ON egress_audit (delivery_status);
"""


def _utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


class OutboxStore:
    """Thread-safe wrapper around the local SQLite outbox."""

    def __init__(self, db_path: str = DB_PATH) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.executescript(_SCHEMA)
            self._conn.commit()

    def record_event(
        self,
        raw_payload: dict[str, Any],
        approved_egress: dict[str, Any],
        dropped_fields: list[str],
    ) -> str:
        """Persist one event; returns its payload_id."""
        payload_id = str(raw_payload.get("payload_id") or uuid.uuid4())
        raw_payload["payload_id"] = payload_id
        approved_egress["payload_id"] = payload_id

        with self._lock:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO egress_audit
                (payload_id, raw_local_json, approved_egress_json,
                 dropped_fields, delivery_status, created_at_utc)
                VALUES (?, ?, ?, ?, 'BUFFERED', ?)
                """,
                (
                    payload_id,
                    json.dumps(raw_payload, default=str),
                    json.dumps(approved_egress, default=str),
                    json.dumps(dropped_fields),
                    _utcnow(),
                ),
            )
            self._conn.commit()
        return payload_id

    def mark_sent(self, payload_ids: list[str]) -> None:
        if not payload_ids:
            return
        placeholders = ",".join("?" for _ in payload_ids)
        with self._lock:
            self._conn.execute(
                f"UPDATE egress_audit SET delivery_status = 'SENT' "
                f"WHERE payload_id IN ({placeholders})",
                payload_ids,
            )
            self._conn.commit()

    def fetch_buffered(self, limit: int) -> list[sqlite3.Row]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM egress_audit "
                "WHERE delivery_status = 'BUFFERED' "
                "ORDER BY created_at_utc ASC LIMIT ?",
                (limit,),
            ).fetchall()
        return list(rows)

    def buffered_count(self) -> int:
        with self._lock:
            row = self._conn.execute(
                "SELECT COUNT(*) AS n FROM egress_audit "
                "WHERE delivery_status = 'BUFFERED'"
            ).fetchone()
        return int(row["n"]) if row else 0

    def sent_count(self) -> int:
        with self._lock:
            row = self._conn.execute(
                "SELECT COUNT(*) AS n FROM egress_audit "
                "WHERE delivery_status = 'SENT'"
            ).fetchone()
        return int(row["n"]) if row else 0

    def recent(self, limit: int = 30) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM egress_audit "
                "ORDER BY created_at_utc DESC LIMIT ?",
                (limit,),
            ).fetchall()
        out = []
        for r in rows:
            out.append(
                {
                    "payload_id": r["payload_id"],
                    "raw_local_payload": json.loads(r["raw_local_json"]),
                    "approved_egress_json": json.loads(r["approved_egress_json"]),
                    "dropped_fields": json.loads(r["dropped_fields"]),
                    "delivery_status": r["delivery_status"],
                    "created_at_utc": r["created_at_utc"],
                }
            )
        return out

    def close(self) -> None:
        with self._lock:
            try:
                self._conn.close()
            except Exception:
                pass
