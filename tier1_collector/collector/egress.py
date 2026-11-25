"""Asynchronous egress delivery and heartbeat worker for Tier 1."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Callable, Optional

import httpx

from . import __version__
from .config import (
    EGRESS_AUTH_TOKEN,
    EGRESS_BATCH_SIZE,
    EGRESS_INTERVAL_SECONDS,
    HEARTBEAT_INTERVAL_SECONDS,
    HTTP_TIMEOUT_SECONDS,
    TIER2_BASE_URL,
    TIER2_HEARTBEAT_PATH,
    TIER2_INGEST_PATH,
)
from .storage import OutboxStore

logger = logging.getLogger("tier1.egress")


class EgressWorker:
    """Delivers buffered events to Tier 2 SaaS and sends periodic heartbeats."""

    def __init__(self, store: OutboxStore, status_provider: Callable[[], dict[str, Any]], auth_token: Optional[str] = None) -> None:
        self.store = store
        self.status_provider = status_provider
        self.auth_token = auth_token or EGRESS_AUTH_TOKEN
        self._stop = asyncio.Event()
        self._delivery_task: Optional[asyncio.Task] = None
        self._heartbeat_task: Optional[asyncio.Task] = None
        self._client: Optional[httpx.AsyncClient] = None

    def set_auth_token(self, token: str) -> None:
        self.auth_token = token
        if self._client:
            self._client.headers["Authorization"] = f"Bearer {token}"

    def _get_headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self.auth_token:
            headers["Authorization"] = f"Bearer {self.auth_token}"
        return headers

    async def start(self) -> None:
        self._client = httpx.AsyncClient(
            timeout=HTTP_TIMEOUT_SECONDS,
            headers=self._get_headers(),
        )
        self._delivery_task = asyncio.create_task(self._delivery_loop())
        self._heartbeat_task = asyncio.create_task(self._heartbeat_loop())
        logger.info("Tier 1 Egress worker started")

    async def stop(self) -> None:
        self._stop.set()
        for task in (self._delivery_task, self._heartbeat_task):
            if task:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
        if self._client:
            await self._client.aclose()

    async def flush_once(self) -> int:
        """Deliver one batch synchronously; returns number of records acknowledged."""
        return await self._deliver_batch()

    async def _delivery_loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self._deliver_batch()
            except Exception:
                logger.exception("Outbox delivery error")
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=EGRESS_INTERVAL_SECONDS)
            except asyncio.TimeoutError:
                continue

    async def _deliver_batch(self) -> int:
        if not self._client:
            return 0
        rows = self.store.fetch_buffered(EGRESS_BATCH_SIZE)
        if not rows:
            return 0

        payloads = [json.loads(r["approved_egress_json"]) for r in rows]
        url = f"{TIER2_BASE_URL}{TIER2_INGEST_PATH}"

        try:
            resp = await self._client.post(url, json={"events": payloads})
            if resp.status_code == 200:
                body = resp.json()
                if body.get("status") == "success":
                    ids = [r["payload_id"] for r in rows]
                    self.store.mark_sent(ids)
                    logger.info("Delivered & acknowledged %d event(s) to Tier 2", len(ids))
                    return len(ids)
            logger.warning(
                "Tier 2 rejected batch (HTTP %d: %s); keeping %d event(s) buffered",
                resp.status_code,
                resp.text[:120],
                len(rows),
            )
        except httpx.HTTPError as exc:
            logger.warning("Tier 2 unreachable (%s); %d event(s) stay safely buffered", exc, len(rows))
        return 0

    async def _heartbeat_loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self._send_heartbeat()
            except Exception:
                logger.exception("Heartbeat transmission error")
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=HEARTBEAT_INTERVAL_SECONDS)
            except asyncio.TimeoutError:
                continue

    async def _send_heartbeat(self) -> None:
        if not self._client:
            return
        status = self.status_provider()
        body = {
            "source_id": status.get("source_id", ""),
            "status": status.get("status", "running"),
            "version": status.get("version", __version__),
            "queue_depth": self.store.buffered_count(),
            "mode": status.get("mode", "LIVE_SYSTEM"),
            "timestamp_utc": status.get("timestamp_utc", ""),
        }
        url = f"{TIER2_BASE_URL}{TIER2_HEARTBEAT_PATH}"
        try:
            resp = await self._client.post(url, json=body)
            if resp.status_code == 200:
                logger.debug("Heartbeat acknowledged by Tier 2")
            else:
                logger.warning("Heartbeat rejected by Tier 2 (HTTP %d)", resp.status_code)
        except httpx.HTTPError:
            logger.debug("Heartbeat failed (Tier 2 unreachable) — will retry automatically")
