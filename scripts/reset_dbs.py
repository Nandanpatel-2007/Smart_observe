"""Database Reset Utility for VEILOPS Development.

Performs a deliberate reset of Tier 1 and Tier 2 SQLite databases.
Safely creates a timestamped backup before wiping.
"""

import os
import shutil
import sqlite3
from datetime import datetime, timezone

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TIER1_DB = os.path.join(ROOT_DIR, "tier1_collector", "local_buffer.db")
TIER2_DB = os.path.join(ROOT_DIR, "tier2_saas", "saas_central.db")


def reset_db(db_path: str, name: str) -> None:
    if not os.path.exists(db_path):
        print(f"[{name}] Database does not exist at {db_path}. Nothing to reset.")
        return

    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    backup_path = f"{db_path}.{ts}.bak"
    shutil.copy2(db_path, backup_path)
    print(f"[{name}] Backed up to {backup_path}")

    # Remove existing db and auxiliary WAL/SHM files
    for ext in ["", "-wal", "-shm"]:
        p = db_path + ext
        if os.path.exists(p):
            try:
                os.remove(p)
            except Exception as e:
                print(f"[{name}] Warning removing {p}: {e}")

    print(f"[{name}] Database reset complete. Fresh DB will initialize on startup.")


def main() -> None:
    print("=== VEILOPS Development Database Reset Utility ===")
    reset_db(TIER1_DB, "Tier 1 Collector")
    reset_db(TIER2_DB, "Tier 2 Central SaaS")
    print("=== Reset finished successfully ===")


if __name__ == "__main__":
    main()

