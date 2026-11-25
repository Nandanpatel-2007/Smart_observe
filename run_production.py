"""VEILOPS Production Prototype Orchestrator.

Starts both Tier 2 (Central SaaS Backend & Dashboard on port 8002)
and Tier 1 (Privacy Edge Collector on port 8001) with genuine live host metrics.
"""

import json
import os
import secrets
import sys
import threading
import time

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT_DIR, "tier2_saas"))
sys.path.insert(0, os.path.join(ROOT_DIR, "tier1_collector"))

os.environ["DEV_MODE"] = "true"
os.environ["ADMIN_API_KEY"] = "veilops-admin-secret-key"
os.environ["TIER2_HOST"] = "127.0.0.1"
os.environ["TIER2_PORT"] = "8002"
os.environ["TIER1_HOST"] = "127.0.0.1"
os.environ["TIER1_PORT"] = "8001"
os.environ["TIER2_BASE_URL"] = "http://127.0.0.1:8002"

import saas_api
from collector.privacy import hash_source_id

TENANT_ID = "tenant-prod-01"
SOURCE_ID = hash_source_id()
CREDENTIALS_FILE = os.path.join(ROOT_DIR, "tier1_collector", "collector_credentials.json")


def setup_identity():
    # 1. Initialize tenant in Tier 2
    tenant = saas_api.store.get_tenant(TENANT_ID)
    if not tenant:
        saas_api.store.create_tenant(TENANT_ID, "Production Enterprise Fleet")
        print(f"[Setup] Registered tenant: 'Production Enterprise Fleet' ({TENANT_ID})")

    # 2. Issue single-use enrollment token
    enrollment_token = saas_api.store.create_enrollment_token(TENANT_ID, valid_minutes=120)
    print(f"[Setup] Generated enrollment token: {enrollment_token[:16]}...")

    # 3. Create cryptographically secure collector credential
    raw_secret = secrets.token_urlsafe(32)
    api_key = f"vop_{SOURCE_ID}_{raw_secret}"
    api_key_hash = saas_api.hash_credential(api_key)

    # 4. Register collector in Tier 2 SaaS store
    saas_api.store.register_collector(
        source_id=SOURCE_ID,
        tenant_id=TENANT_ID,
        api_key_hash=api_key_hash,
        version="1.0.0",
        mode="LIVE_SYSTEM",
    )
    # Mark token used
    saas_api.store.consume_enrollment_token(enrollment_token)

    # 5. Save credentials for Tier 1 to load
    with open(CREDENTIALS_FILE, "w", encoding="utf-8") as f:
        json.dump(
            {
                "source_id": SOURCE_ID,
                "tenant_id": TENANT_ID,
                "api_key": api_key,
            },
            f,
            indent=2,
        )
    os.environ["TIER1_API_KEY"] = api_key
    os.environ["TIER1_TENANT_ID"] = TENANT_ID
    print(f"[Setup] Enrolled Collector: {SOURCE_ID} -> {TENANT_ID}")


def start_tier2():
    import uvicorn
    print("[Tier 2 SaaS] Starting server on http://127.0.0.1:8002 ...")
    config = uvicorn.Config(saas_api.app, host="127.0.0.1", port=8002, log_level="warning")
    server = uvicorn.Server(config)
    server.run()


def start_tier1():
    import uvicorn
    import collector.collector as c_app
    print("[Tier 1 Collector] Starting server on http://127.0.0.1:8001 ...")
    config = uvicorn.Config(c_app.app, host="127.0.0.1", port=8001, log_level="warning")
    server = uvicorn.Server(config)
    server.run()


def main():
    print("=" * 65)
    print("        VEILOPS LIVE AIOPS MONITORING PLATFORM STARTING      ")
    print("=" * 65)
    setup_identity()

    # Start Tier 2 in daemon thread
    t2 = threading.Thread(target=start_tier2, daemon=True)
    t2.start()
    time.sleep(1.5)

    # Start Tier 1 in main thread
    start_tier1()


if __name__ == "__main__":
    main()
