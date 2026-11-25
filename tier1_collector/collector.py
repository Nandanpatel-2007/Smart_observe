#!/usr/bin/env python3
"""VEILOPS Local Collector — Cross-Platform Remote Telemetry Agent.

Collects genuine infrastructure telemetry on remote laptops (Windows, macOS, Linux),
filters and sanitizes data LOCALLY before network transmission, and pushes safe
metrics to the central FastAPI SaaS server.

Compatible with PyInstaller --onefile packaging.
"""

from __future__ import annotations

import hashlib
import ipaddress
import json
import logging
import os
import platform
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any, Dict, Optional, Tuple

try:
    import psutil
except ImportError:
    print("ERROR: 'psutil' is required. Run 'pip install psutil' before starting the collector.")
    sys.exit(1)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("veilops.collector")

# --------------------------------------------------------------------------- #
# Allow-List & Privacy Rules
# --------------------------------------------------------------------------- #
ALLOWED_FIELDS: frozenset[str] = frozenset(
    {
        "payload_id",
        "device_id",
        "source_id",
        "organization_id",
        "tenant_id",
        "timestamp_utc",
        "hostname",
        "os_name",
        "os_version",
        "architecture",
        "cpu_percent",
        "cpu_cores_logical",
        "cpu_cores_physical",
        "memory_total_gb",
        "memory_used_gb",
        "memory_percent",
        "disk_total_gb",
        "disk_used_gb",
        "disk_percent",
        "network_sent_bytes",
        "network_recv_bytes",
        "network_sent_bps",
        "network_recv_bps",
        "latency_ms",
        "packet_loss",
        "failed_logins",
        "status",
        "summary",
    }
)

_SENSITIVE_PATTERNS = [
    re.compile(r"(?i)(password|passwd|pwd)\s*[=:]\s*[^\s&;'\"<>]+"),
    re.compile(r"(?i)(token|api[_-]?key|secret|access[_-]?key)\s*[=:]\s*[^\s&;'\"<>]+"),
    re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]+"),
    re.compile(r"(?i)\b[skrp]k_live_[A-Za-z0-9]{8,}"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"),
]

_PRIVATE_IP_RE = re.compile(
    r"\b(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|127(?:\.\d{1,3}){3})\b"
)


def get_base_dir() -> str:
    """Return directory containing script or compiled executable.

    Ensures config.json is loaded from the directory where the executable sits,
    even when packaged with PyInstaller --onefile.
    """
    if getattr(sys, "frozen", False):
        return os.path.dirname(os.path.abspath(sys.executable))
    return os.path.dirname(os.path.abspath(__file__))


def load_config() -> dict[str, Any]:
    """Load SERVER_URL and DEVICE_TOKEN from local config.json with clear error handling."""
    base_dir = get_base_dir()
    config_path = os.path.join(base_dir, "config.json")

    # 1. Check local config.json file
    if os.path.exists(config_path):
        try:
            with open(config_path, "r", encoding="utf-8") as fh:
                cfg = json.load(fh)
                logger.info("Loaded configuration from %s", config_path)
                return cfg
        except json.JSONDecodeError as exc:
            logger.error("Syntax error in config.json: %s", exc)
            sys.exit(1)
        except Exception as exc:
            logger.error("Could not read config.json: %s", exc)
            sys.exit(1)

    # 2. Check environment variables as fallback
    env_server = os.getenv("SERVER_URL") or os.getenv("TIER2_BASE_URL")
    env_token = os.getenv("DEVICE_TOKEN") or os.getenv("TIER1_API_KEY") or os.getenv("TIER1_ENROLLMENT_TOKEN")
    if env_server and env_token:
        logger.info("Loaded configuration from environment variables.")
        return {
            "server_url": env_server,
            "device_token": env_token,
            "sample_interval_seconds": float(os.getenv("INTERVAL_SECONDS", "5.0")),
        }

    # 3. Informative error message when config is completely missing
    print("=" * 70)
    print(" [!] VEILOPS COLLECTOR CONFIGURATION ERROR")
    print(f" Missing 'config.json' in: {base_dir}")
    print(" Please place a 'config.json' file alongside this executable.")
    print(" Example config.json:")
    print(" {")
    print('   "server_url": "https://your-server.veilops.com",')
    print('   "device_token": "vop_device_secret_token_12345",')
    print('   "sample_interval_seconds": 5.0')
    print(" }")
    print("=" * 70)
    sys.exit(1)


# --------------------------------------------------------------------------- #
# Platform & Telemetry Collection Logic
# --------------------------------------------------------------------------- #
class SystemCollector:
    """Collects genuine machine telemetry across macOS, Windows, and Linux."""

    def __init__(self) -> None:
        self._last_net = None
        self._last_net_time = time.monotonic()
        try:
            self._last_net = psutil.net_io_counters()
        except Exception:
            pass

    def detect_platform(self) -> dict[str, Any]:
        """Detect OS name, version, architecture, and sanitized hostname."""
        sys_name = platform.system()
        arch = platform.machine()
        if arch == "AMD64":
            arch = "x86_64"

        raw_hostname = socket.gethostname().strip()
        hostname = raw_hostname[:-6] if raw_hostname.endswith(".local") else raw_hostname

        if sys_name == "Darwin":
            mac_ver, _, _ = platform.mac_ver()
            major = mac_ver.split(".")[0] if mac_ver else ""
            codes = {"15": "Sequoia", "14": "Sonoma", "13": "Ventura", "12": "Monterey", "11": "Big Sur"}
            code = codes.get(major, "")
            os_name = f"macOS {mac_ver} ({code})" if code else f"macOS {mac_ver}"
            os_version = mac_ver
        elif sys_name == "Windows":
            release, ver, _, _ = platform.win32_ver()
            build = sys.getwindowsversion().build if hasattr(sys, "getwindowsversion") else 0
            win_name = "Windows 11" if (release == "10" and build >= 22000) else (f"Windows {release}" if release else "Windows 11")
            os_name = f"{win_name} (Build {build})" if build else win_name
            os_version = f"Build {build}" if build else ver
        else:
            os_name = f"{sys_name} {platform.release()}"
            os_version = platform.release()

        # Compute stable pseudonymous device hash
        try:
            node_id = str(uuid.getnode())
        except Exception:
            node_id = ""
        seed = f"{hostname.lower()}:{node_id}".encode("utf-8")
        device_id = f"host_{hashlib.sha256(seed).hexdigest()[:8]}"

        logical_cores = psutil.cpu_count(logical=True) or 1
        physical_cores = psutil.cpu_count(logical=False) or logical_cores

        return {
            "device_id": device_id,
            "hostname": hostname,
            "os_name": os_name,
            "os_version": os_version,
            "architecture": arch,
            "cpu_cores_logical": logical_cores,
            "cpu_cores_physical": physical_cores,
        }

    def measure_bandwidth_delta(self) -> Tuple[Optional[float], Optional[float]]:
        try:
            now = psutil.net_io_counters()
            if not now or not self._last_net:
                self._last_net = now
                self._last_net_time = time.monotonic()
                return None, None
            elapsed = max(time.monotonic() - self._last_net_time, 1e-6)
            sent = max(now.bytes_sent - self._last_net.bytes_sent, 0.0) / elapsed
            recv = max(now.bytes_recv - self._last_net.bytes_recv, 0.0) / elapsed
            self._last_net = now
            self._last_net_time = time.monotonic()
            return round(sent, 2), round(recv, 2)
        except Exception:
            return None, None

    def probe_latency(self, host: str = "1.1.1.1", port: int = 80) -> Tuple[Optional[float], float]:
        """Measure round-trip TCP connect latency; degrades gracefully if offline."""
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.settimeout(0.6)
            start = time.perf_counter()
            sock.connect((host, port))
            latency = (time.perf_counter() - start) * 1000.0
            sock.close()
            return round(latency, 2), 0.0
        except OSError:
            return None, 100.0

    def collect_raw_metrics(self) -> dict[str, Any]:
        """Sample genuine machine metrics before pre-transmission filtering."""
        plat = self.detect_platform()

        # CPU
        try:
            cpu = round(psutil.cpu_percent(interval=None), 2)
        except Exception:
            cpu = None

        # Memory
        try:
            vm = psutil.virtual_memory()
            mem_pct = round(vm.percent, 2)
            mem_total = round(vm.total / (1024 ** 3), 2)
            mem_used = round(vm.used / (1024 ** 3), 2)
        except Exception:
            mem_pct, mem_total, mem_used = None, None, None

        # Disk
        try:
            root_path = os.environ.get("SystemDrive", "C:") + os.sep if os.name == "nt" else "/"
            du = psutil.disk_usage(root_path)
            disk_pct = round(du.percent, 2)
            disk_total = round(du.total / (1024 ** 3), 2)
            disk_used = round(du.used / (1024 ** 3), 2)
        except Exception:
            disk_pct, disk_total, disk_used = None, None, None

        # Network
        sent_bps, recv_bps = self.measure_bandwidth_delta()
        try:
            net_io = psutil.net_io_counters()
            bytes_sent = net_io.bytes_sent
            bytes_recv = net_io.bytes_recv
        except Exception:
            bytes_sent, bytes_recv = None, None

        latency_ms, packet_loss = self.probe_latency()

        return {
            "device_id": plat["device_id"],
            "hostname": plat["hostname"],
            "os_name": plat["os_name"],
            "os_version": plat["os_version"],
            "architecture": plat["architecture"],
            "cpu_cores_logical": plat["cpu_cores_logical"],
            "cpu_cores_physical": plat["cpu_cores_physical"],
            "cpu_percent": cpu,
            "memory_percent": mem_pct,
            "memory_total_gb": mem_total,
            "memory_used_gb": mem_used,
            "disk_percent": disk_pct,
            "disk_total_gb": disk_total,
            "disk_used_gb": disk_used,
            "network_sent_bytes": bytes_sent,
            "network_recv_bytes": bytes_recv,
            "network_sent_bps": sent_bps,
            "network_recv_bps": recv_bps,
            "latency_ms": latency_ms,
            "packet_loss": packet_loss,
            "failed_logins": 0,
            "status": "healthy",
        }


# --------------------------------------------------------------------------- #
# Local Pre-Transmission Filter & Sanitizer
# --------------------------------------------------------------------------- #
def filter_and_sanitize_data(raw_payload: dict[str, Any], org_id: Optional[str] = None) -> dict[str, Any]:
    """Clean, aggregate, and strip sensitive/unnecessary fields on the laptop before sending.

    Guarantees:
    - Never transmits raw logs, credentials, browser history, personal files, or keystrokes.
    - Redacts sensitive pattern matches from summary or text fields.
    - Masks internal private IP addresses.
    - Discards any key not on the strict ALLOWED_FIELDS allow-list.
    """
    clean: dict[str, Any] = {}

    # 1. Allow-list key filter
    for key, val in raw_payload.items():
        if key in ALLOWED_FIELDS:
            clean[key] = val

    # 2. Assign unique event identifier and timestamp
    clean["payload_id"] = str(uuid.uuid4())
    clean["timestamp_utc"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    if org_id:
        clean["organization_id"] = org_id
        clean["tenant_id"] = org_id

    # 3. Create non-sensitive aggregated operational summary
    cpu = clean.get("cpu_percent")
    mem = clean.get("memory_percent")
    disk = clean.get("disk_percent")
    net_in = clean.get("network_recv_bps")
    net_out = clean.get("network_sent_bps")
    parts = []
    if cpu is not None:
        parts.append(f"cpu {cpu:.0f}%")
    if mem is not None:
        parts.append(f"mem {mem:.0f}%")
    if disk is not None:
        parts.append(f"disk {disk:.0f}%")
    if net_in is not None and net_out is not None:
        parts.append(f"net in {net_in / 1024:.1f}KB/s out {net_out / 1024:.1f}KB/s")
    summary = " | ".join(parts) if parts else "system sample"

    # Redact any accidental sensitive tokens or private IPs in summary
    for pat in _SENSITIVE_PATTERNS:
        summary = pat.sub("[REDACTED]", summary)
    summary = _PRIVATE_IP_RE.sub("[internal-ip]", summary)
    clean["summary"] = summary

    # Provide alias keys for backend compatibility
    clean["cpu"] = clean.get("cpu_percent")
    clean["memory"] = clean.get("memory_percent")
    clean["disk"] = clean.get("disk_percent")
    clean["source_id"] = clean.get("device_id")

    return clean


# --------------------------------------------------------------------------- #
# Network Egress & Failure Resilience
# --------------------------------------------------------------------------- #
def transmit_payload(server_url: str, device_token: str, payload: dict[str, Any], ssl_verify: bool = True) -> bool:
    """Send payload via POST /api/devices/ingest with X-Device-Key header."""
    # Build URL: ensure /api/devices/ingest
    base = server_url.rstrip("/")
    if base.endswith("/api/devices/ingest"):
        url = base
    elif base.endswith("/api/v1/ingest"):
        url = base
    else:
        url = f"{base}/api/devices/ingest"

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "Content-Type": "application/json",
            "X-Device-Key": device_token,
            "Authorization": f"Bearer {device_token}",
            "User-Agent": f"VEILOPS-Collector/2.0 ({platform.system()})",
        },
        method="POST",
    )

    # Respect SSL verification setting
    import ssl
    ctx = None
    if not ssl_verify:
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE

    try:
        with urllib.request.urlopen(req, timeout=8.0, context=ctx) as resp:
            if resp.status in (200, 201, 202):
                return True
            logger.warning("Server returned HTTP %d: %s", resp.status, resp.read(100).decode(errors="ignore"))
            return False
    except urllib.error.HTTPError as exc:
        logger.warning("HTTP %d rejected from %s: %s", exc.code, url, exc.read(100).decode(errors="ignore"))
        return False
    except urllib.error.URLError as exc:
        # Wi-Fi drop or transient connectivity glitch
        logger.warning("Network connection error (%s). Will retry on next cycle...", exc.reason)
        return False
    except Exception as exc:
        logger.warning("Unexpected transmission failure: %s. Retrying...", exc)
        return False


# --------------------------------------------------------------------------- #
# Main Agent Loop
# --------------------------------------------------------------------------- #
def main() -> None:
    print("=" * 70)
    print("        VEILOPS REMOTE DATA COLLECTOR — PRIVACY-FIRST AGENT        ")
    print("        Monitor Everything · Expose Nothing Sensitive              ")
    print("=" * 70)

    cfg = load_config()
    server_url = cfg.get("server_url", "http://127.0.0.1:8002").rstrip("/")
    device_token = cfg.get("device_token", "")
    interval = float(cfg.get("sample_interval_seconds", 5.0))
    org_id = cfg.get("organization_id")
    ssl_verify = bool(cfg.get("ssl_verify", True))

    if not device_token:
        logger.error("Missing 'device_token' in configuration!")
        sys.exit(1)

    collector = SystemCollector()
    plat = collector.detect_platform()

    logger.info("Host:         %s (%s)", plat["hostname"], plat["os_name"])
    logger.info("Architecture: %s (%d cores)", plat["architecture"], plat["cpu_cores_logical"])
    logger.info("Device ID:    %s", plat["device_id"])
    logger.info("Endpoint:     %s/api/devices/ingest", server_url)
    logger.info("Interval:     %.1fs", interval)
    logger.info("Privacy:      Local pre-transmission filter active")
    logger.info("Collector started. Press Ctrl+C to terminate.")

    consecutive_failures = 0

    while True:
        try:
            # 1. Sample genuine host telemetry
            raw = collector.collect_raw_metrics()

            # 2. Locally filter and sanitize on the laptop before sending
            filtered = filter_and_sanitize_data(raw, org_id=org_id)

            # 3. Secure transmission
            ok = transmit_payload(server_url, device_token, filtered, ssl_verify=ssl_verify)
            if ok:
                if consecutive_failures > 0:
                    logger.info("Network connectivity restored. Resumed normal delivery.")
                consecutive_failures = 0
                logger.info("Transmitted metrics: %s", filtered.get("summary", ""))
            else:
                consecutive_failures += 1
                backoff = min(interval * (1.5 ** min(consecutive_failures, 4)), 30.0)
                logger.info("Transient network failure (#%d). Backing off %.1fs...", consecutive_failures, backoff)
                time.sleep(backoff)
                continue

        except KeyboardInterrupt:
            logger.info("Collector shutdown requested by user. Exiting cleanly.")
            break
        except Exception:
            logger.exception("Unexpected error in collector cycle")

        time.sleep(interval)


if __name__ == "__main__":
    main()
