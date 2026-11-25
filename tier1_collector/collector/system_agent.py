"""Live system telemetry agent for Tier 1.

Samples genuine machine metrics via psutil, network counters, TCP socket probe,
and local authentication log tailing.
"""

from __future__ import annotations

import json
import logging
import os
import socket
import time
from dataclasses import dataclass
from typing import Any, Optional, Tuple

import psutil

from .config import DEV_MODE

logger = logging.getLogger("tier1.agent")


@dataclass
class NetCounters:
    """Snapshot of network traffic counters."""
    sent_bytes: float = 0.0
    recv_bytes: float = 0.0


def _read_net_counters() -> Optional[NetCounters]:
    try:
        io = psutil.net_io_counters()
        return NetCounters(
            sent_bytes=float(io.bytes_sent),
            recv_bytes=float(io.bytes_recv),
        )
    except Exception:
        return None


@dataclass
class ProbeResult:
    """Result of the TCP latency probe."""
    latency_ms: Optional[float] = None
    packet_loss: float = 0.0
    ok: bool = False


def _tcp_latency_probe(host: str = "1.1.1.1", port: int = 80, attempts: int = 2) -> ProbeResult:
    """Measure round-trip latency to probe host over TCP. Degrades gracefully if offline."""
    latencies: list[float] = []
    for _ in range(attempts):
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(0.5)
        start = time.perf_counter()
        try:
            sock.connect((host, port))
            latencies.append((time.perf_counter() - start) * 1000.0)
        except OSError:
            pass  # failed probe
        finally:
            sock.close()

    if not latencies:
        return ProbeResult(latency_ms=None, packet_loss=100.0, ok=False)

    loss = ((attempts - len(latencies)) / attempts) * 100.0
    avg_latency = round(sum(latencies) / len(latencies), 2)
    return ProbeResult(latency_ms=avg_latency, packet_loss=loss, ok=True)


class SystemAgent:
    """Samples genuine machine telemetry on demand."""

    def __init__(self, log_path: str) -> None:
        self.log_path = log_path
        self._last_net = _read_net_counters()
        self._last_net_time = time.monotonic()
        self._last_log_offset = 0
        self._log_seen = 0

    def _bandwidth_delta(self) -> Tuple[Optional[float], Optional[float]]:
        now = _read_net_counters()
        if not now or not self._last_net:
            self._last_net = now
            self._last_net_time = time.monotonic()
            return None, None
        elapsed = max(time.monotonic() - self._last_net_time, 1e-6)
        sent = max(now.sent_bytes - self._last_net.sent_bytes, 0.0) / elapsed
        recv = max(now.recv_bytes - self._last_net.recv_bytes, 0.0) / elapsed
        self._last_net = now
        self._last_net_time = time.monotonic()
        return round(sent, 2), round(recv, 2)

    def _tail_failed_logins(self) -> Optional[int]:
        """Return count of new failed-login lines since last tick."""
        if not self.log_path or not os.path.exists(self.log_path):
            return 0

        try:
            size = os.path.getsize(self.log_path)
            if size < self._last_log_offset:
                self._last_log_offset = 0  # rotated/truncated

            new_count = 0
            with open(self.log_path, "r", encoding="utf-8", errors="ignore") as fh:
                fh.seek(self._last_log_offset)
                for line in fh:
                    lowered = line.lower()
                    if ("failed" in lowered and "login" in lowered) or "auth failure" in lowered:
                        new_count += 1
                self._last_log_offset = fh.tell()

            self._log_seen += new_count
            return new_count
        except OSError:
            return None

    def sample(self) -> dict[str, Any]:
        """Return a raw telemetry snapshot before the privacy filter."""
        # 1. CPU
        try:
            cpu = round(psutil.cpu_percent(interval=None), 2)
        except Exception:
            cpu = None

        # 2. Memory
        try:
            memory = round(psutil.virtual_memory().percent, 2)
        except Exception:
            memory = None

        # 3. Disk (cross-platform safe)
        try:
            root_drive = os.environ.get("SystemDrive", "C:") + os.sep if os.name == "nt" else "/"
            disk = round(psutil.disk_usage(root_drive).percent, 2)
        except Exception:
            disk = None

        # 4. Network delta
        sent_bps, recv_bps = self._bandwidth_delta()

        # 5. Network latency probe
        probe = _tcp_latency_probe()

        # 6. Failed logins
        failed = self._tail_failed_logins()

        # Generate honest, non-sensitive summary text
        summary_parts = []
        if cpu is not None:
            summary_parts.append(f"cpu {cpu:.0f}%")
        if memory is not None:
            summary_parts.append(f"mem {memory:.0f}%")
        if disk is not None:
            summary_parts.append(f"disk {disk:.0f}%")
        if recv_bps is not None and sent_bps is not None:
            summary_parts.append(f"net in {recv_bps / 1024:.1f}KB/s out {sent_bps / 1024:.1f}KB/s")
        if failed:
            summary_parts.append(f"{failed} failed login(s)")

        summary = " | ".join(summary_parts) if summary_parts else "system sample"
        severity = "critical" if (failed and failed > 0) else ("warning" if (cpu and cpu > 90) else "info")

        return {
            "event_category": "system",
            "severity": severity,
            "cpu": cpu,
            "memory": memory,
            "disk": disk,
            "network_sent_bps": sent_bps,
            "network_recv_bps": recv_bps,
            "latency_ms": probe.latency_ms,
            "packet_loss": probe.packet_loss,
            "failed_logins": failed if failed is not None else 0,
            "summary": summary,
        }

    # ------------------------------------------------------------------ #
    # Development / Test Injection
    # ------------------------------------------------------------------ #
    def inject_failed_login(self, secret_value: str = "sk_live_testkey1234567890") -> str:
        """Inject test auth failure with secret pattern. Strictly for testing privacy gate."""
        if not DEV_MODE:
            raise PermissionError("Simulation and injection are disabled in production.")

        line = (
            f"{time.strftime('%Y-%m-%d %H:%M:%S')} "
            f"WARN auth failure user=admin ip=10.0.0.7 "
            f"token={secret_value} reason='invalid credentials'\n"
        )
        with open(self.log_path, "a", encoding="utf-8") as fh:
            fh.write(line)
        return line.strip()


def parse_organizer_stream(raw: dict[str, Any]) -> dict[str, Any]:
    """Parse simulated stream for development testing only."""
    if not DEV_MODE:
        raise PermissionError("Organizer simulation stream is disabled in production.")

    data = dict(raw)
    if "payload" in data and isinstance(data["payload"], dict):
        data.update(data.pop("payload"))

    aliases = {
        "cpu_usage": "cpu",
        "cpu_percent": "cpu",
        "mem_usage": "memory",
        "memory_percent": "memory",
        "disk_usage": "disk",
        "disk_percent": "disk",
        "response_time_ms": "latency_ms",
        "latency": "latency_ms",
        "loss_pct": "packet_loss",
        "packet_loss_pct": "packet_loss",
        "failed_login_count": "failed_logins",
        "logins_failed": "failed_logins",
    }
    for src, dst in aliases.items():
        if src in data and dst not in data:
            data[dst] = data[src]

    data.setdefault("event_category", "system")
    data.setdefault("severity", "info")
    data.setdefault("summary", "simulated dev event")
    return data
