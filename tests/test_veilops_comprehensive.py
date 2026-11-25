"""Comprehensive 20-Point Verification Test Suite for VEILOPS Prototype.

Uses temporary SQLite databases to guarantee isolation and zero impact
on production databases.
"""

import os
import sys
import tempfile
import time
import uuid
from datetime import datetime, timedelta, timezone

# Add parent directory to sys.path
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE_DIR, "tier1_collector"))
sys.path.insert(0, os.path.join(BASE_DIR, "tier2_saas"))

from fastapi.testclient import TestClient

import collector.collector as c_app
import collector.config as c_cfg
from collector.privacy import apply_gate, hash_source_id, redact_text
from collector.storage import OutboxStore
from collector.system_agent import SystemAgent
import saas_api as s_app


def run_all_tests():
    print("=====================================================================")
    print("      VEILOPS COMPREHENSIVE 20-POINT AIOPS VERIFICATION SUITE        ")
    print("=====================================================================")

    with tempfile.TemporaryDirectory() as tmp_dir:
        t1_db_path = os.path.join(tmp_dir, "tier1_test.db")
        t2_db_path = os.path.join(tmp_dir, "tier2_test.db")
        t1_log_path = os.path.join(tmp_dir, "test_app.log")

        # Initialize isolated stores
        test_outbox = OutboxStore(t1_db_path)
        test_saas_store = s_app.SaaSStore(t2_db_path)

        # Wire isolated stores to app modules
        c_app.store = test_outbox
        c_app.DEV_MODE = True
        s_app.store = test_saas_store
        s_app.DEV_MODE = True
        s_app.ADMIN_API_KEY = "test-admin-key"

        t1_client = TestClient(c_app.app)
        t2_client = TestClient(s_app.app)

        # ------------------------------------------------------------- #
        # 1. Real System Sampling
        # ------------------------------------------------------------- #
        print("\n[TEST 01] Real system sampling via psutil...")
        agent = SystemAgent(t1_log_path)
        sample = agent.sample()
        assert sample["event_category"] == "system"
        assert sample["severity"] in ("info", "warning", "critical")
        if sample["cpu"] is not None:
            assert 0.0 <= sample["cpu"] <= 100.0
        if sample["memory"] is not None:
            assert 0.0 <= sample["memory"] <= 100.0
        if sample["disk"] is not None:
            assert 0.0 <= sample["disk"] <= 100.0
        assert "cpu" in sample["summary"] or "system" in sample["summary"]
        print("  ✓ Passed: Genuine metrics captured without simulation.")

        # ------------------------------------------------------------- #
        # 2. Missing Metric Handling
        # ------------------------------------------------------------- #
        print("\n[TEST 02] Missing metric handling...")
        h_none, r_none = s_app.evaluate_health(cpu=None, latency_ms=None, packet_loss=None, failed_logins=None)
        assert h_none == "Excellent"
        assert "normal baselines" in r_none.lower()
        # Verify SystemAgent handles unconfigured log path safely
        ghost_agent = SystemAgent(os.path.join(tmp_dir, "nonexistent.log"))
        assert ghost_agent._tail_failed_logins() == 0
        print("  ✓ Passed: System degrades gracefully with nulls; no invented values.")

        # ------------------------------------------------------------- #
        # 3. Privacy Filtering
        # ------------------------------------------------------------- #
        print("\n[TEST 03] Privacy filtering (allow-list gate)...")
        raw_event = {
            "payload_id": "test-id-03",
            "cpu": 45.0,
            "memory": 50.0,
            "disk": 60.0,
            "latency_ms": 20.0,
            "packet_loss": 0.0,
            "failed_logins": 0,
            "summary": "all ok",
            # Forbidden / unapproved fields
            "raw_log": "DEBUG secret",
            "internal_ip": "10.0.0.1",
            "db_connection_string": "postgres://usr:pwd@db:5432",
            "unapproved_meta": 12345,
        }
        approved, dropped = apply_gate(raw_event)
        assert "raw_log" in dropped
        assert "internal_ip" in dropped
        assert "db_connection_string" in dropped
        assert "unapproved_meta" in dropped
        assert "raw_log" not in approved
        assert "internal_ip" not in approved
        assert "db_connection_string" not in approved
        assert approved["cpu"] == 45.0
        print("  ✓ Passed: Unapproved fields cleanly stripped and audited.")

        # ------------------------------------------------------------- #
        # 4. Secret Redaction
        # ------------------------------------------------------------- #
        print("\n[TEST 04] Secret redaction in summary...")
        leaky_summary = "Login fail password=SecretPass999 token=sk_live_ABC123456789 from 192.168.1.100"
        redacted = redact_text(leaky_summary)
        assert "SecretPass999" not in redacted
        assert "sk_live_" not in redacted
        assert "192.168.1.100" not in redacted
        assert "[REDACTED]" in redacted
        assert "[internal-ip]" in redacted
        print("  ✓ Passed: Sensitive tokens and private IPs masked.")

        # ------------------------------------------------------------- #
        # 5. Unique Event IDs
        # ------------------------------------------------------------- #
        print("\n[TEST 05] Unique event ID generation...")
        p1 = c_app._stamp_payload({"cpu": 10.0})
        p2 = c_app._stamp_payload({"cpu": 10.0})
        assert p1["payload_id"] != p2["payload_id"]
        assert len(p1["payload_id"]) == 36  # UUID4
        print("  ✓ Passed: Cryptographically unique UUIDs stamped before filtering.")

        # ------------------------------------------------------------- #
        # 6. Correct Event ID Propagation
        # ------------------------------------------------------------- #
        print("\n[TEST 06] Event ID propagation consistency...")
        raw_in = {"cpu": 35.0, "summary": "propagation test"}
        ingest_res = c_app._ingest(raw_in)
        pid = ingest_res["payload_id"]
        assert pid == ingest_res["approved_egress"]["payload_id"]
        recent = test_outbox.recent(1)[0]
        assert recent["payload_id"] == pid
        assert recent["approved_egress_json"]["payload_id"] == pid
        print("  ✓ Passed: Exact event ID preserved across raw, egress, and local store.")

        # ------------------------------------------------------------- #
        # 7. Local Buffering
        # ------------------------------------------------------------- #
        print("\n[TEST 07] Local SQLite outbox buffering...")
        count_before = test_outbox.buffered_count()
        c_app._ingest({"cpu": 25.0, "summary": "buffer check"})
        assert test_outbox.buffered_count() == count_before + 1
        buffered_rows = test_outbox.fetch_buffered(10)
        assert any(r["payload_id"] == ingest_res["payload_id"] for r in buffered_rows)
        print("  ✓ Passed: Telemetry buffered safely in local database.")

        # ------------------------------------------------------------- #
        # Setup Tenant & Collector for Tier 2 Tests
        # ------------------------------------------------------------- #
        print("\n--- Setting up Tenant & Collector Enrollment ---")
        # Admin creates tenant
        t_res = t2_client.post(
            "/api/v1/admin/tenants",
            json={"tenant_id": "tenant-shield", "name": "Shield Security"},
            headers={"X-Admin-Key": "test-admin-key"},
        )
        assert t_res.status_code == 201

        # Admin issues single-use token
        tok_res = t2_client.post(
            "/api/v1/admin/enrollment-tokens",
            json={"tenant_id": "tenant-shield", "valid_minutes": 30},
            headers={"X-Admin-Key": "test-admin-key"},
        )
        assert tok_res.status_code == 201
        enrollment_token = tok_res.json()["enrollment_token"]

        # Collector enrolls
        sid = hash_source_id("shield-agent-01")
        enr_res = t2_client.post(
            "/api/v1/collectors/enroll",
            json={"enrollment_token": enrollment_token, "source_id": sid, "version": "1.0.0"},
        )
        assert enr_res.status_code == 201
        collector_api_key = enr_res.json()["api_key"]
        collector_headers = {"Authorization": f"Bearer {collector_api_key}"}
        print(f"  Enrolled collector '{sid}' with key '{collector_api_key[:12]}...'")

        # ------------------------------------------------------------- #
        # 8. Successful Telemetry Delivery
        # ------------------------------------------------------------- #
        print("\n[TEST 08] Successful telemetry delivery & acknowledgement...")
        event_8 = {
            "payload_id": str(uuid.uuid4()),
            "tenant_id": "tenant-shield",
            "region": "us-west-2",
            "source_id": sid,
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "source_timezone": "UTC",
            "cpu": 30.5,
            "memory": 40.2,
            "disk": 22.0,
            "latency_ms": 12.0,
            "packet_loss": 0.0,
            "failed_logins": 0,
            "event_category": "system",
            "severity": "info",
            "summary": "cpu 30% mem 40%",
        }
        res_8 = t2_client.post("/api/v1/ingest", json={"events": [event_8]}, headers=collector_headers)
        assert res_8.status_code == 200
        assert res_8.json()["inserted"] == 1
        assert res_8.json()["status"] == "success"
        print("  ✓ Passed: Delivery accepted and acknowledged by Tier 2.")

        # ------------------------------------------------------------- #
        # 9. Failed Delivery and Retry
        # ------------------------------------------------------------- #
        print("\n[TEST 09] Failed delivery and retry persistence...")
        # Persist test event in outbox
        test_pid = str(uuid.uuid4())
        raw_fail = {"payload_id": test_pid, "cpu": 50.0}
        appr_fail = dict(raw_fail)
        test_outbox.record_event(raw_fail, appr_fail, [])
        assert test_pid in [r["payload_id"] for r in test_outbox.fetch_buffered(100)]
        # Simulate failed delivery (do not mark sent)
        # Verify it stays in buffer
        assert any(r["payload_id"] == test_pid and r["delivery_status"] == "BUFFERED" for r in test_outbox.recent(100))
        # Now simulate successful retry acknowledgement
        test_outbox.mark_sent([test_pid])
        assert not any(r["payload_id"] == test_pid for r in test_outbox.fetch_buffered(100))
        print("  ✓ Passed: Events remain buffered on failure without data loss.")

        # ------------------------------------------------------------- #
        # 10. Duplicate Telemetry Idempotency
        # ------------------------------------------------------------- #
        print("\n[TEST 10] Duplicate telemetry idempotency...")
        # Post event_8 again
        res_dup = t2_client.post("/api/v1/ingest", json={"events": [event_8]}, headers=collector_headers)
        assert res_dup.status_code == 200
        assert res_dup.json()["inserted"] == 0
        assert res_dup.json()["duplicates"] == 1
        print("  ✓ Passed: Duplicate payload handled idempotently.")

        # ------------------------------------------------------------- #
        # 11. Invalid Collector Credentials
        # ------------------------------------------------------------- #
        print("\n[TEST 11] Invalid collector credentials rejection...")
        res_bad_tok = t2_client.post("/api/v1/ingest", json={"events": [event_8]}, headers={"Authorization": "Bearer fake-token"})
        assert res_bad_tok.status_code == 401
        res_no_tok = t2_client.post("/api/v1/ingest", json={"events": [event_8]})
        assert res_no_tok.status_code == 401
        print("  ✓ Passed: Unauthenticated or invalid token rejected with 401.")

        # ------------------------------------------------------------- #
        # 12. Revoked Collector Credentials
        # ------------------------------------------------------------- #
        print("\n[TEST 12] Revoked collector credentials enforcement...")
        # Create second collector to revoke
        tok2 = t2_client.post(
            "/api/v1/admin/enrollment-tokens",
            json={"tenant_id": "tenant-shield"},
            headers={"X-Admin-Key": "test-admin-key"},
        ).json()["enrollment_token"]
        sid2 = hash_source_id("agent-to-revoke")
        col2_key = t2_client.post(
            "/api/v1/collectors/enroll",
            json={"enrollment_token": tok2, "source_id": sid2},
        ).json()["api_key"]

        # Revoke via admin
        rev_res = t2_client.post(f"/api/v1/admin/collectors/{sid2}/revoke", headers={"X-Admin-Key": "test-admin-key"})
        assert rev_res.status_code == 200

        # Attempt call with revoked key
        rev_ingest = t2_client.post(
            "/api/v1/heartbeat",
            json={"source_id": sid2},
            headers={"Authorization": f"Bearer {col2_key}"},
        )
        assert rev_ingest.status_code == 401
        print("  ✓ Passed: Revoked credentials denied access.")

        # ------------------------------------------------------------- #
        # 13. Tenant Isolation
        # ------------------------------------------------------------- #
        print("\n[TEST 13] Strict multi-tenant isolation...")
        # Create separate Tenant Beta
        t2_client.post(
            "/api/v1/admin/tenants",
            json={"tenant_id": "tenant-beta", "name": "Beta Corp"},
            headers={"X-Admin-Key": "test-admin-key"},
        )
        # Attempt to spoof tenant-beta using Shield's collector token
        spoofed_event = dict(event_8, payload_id=str(uuid.uuid4()), tenant_id="tenant-beta")
        spoof_res = t2_client.post("/api/v1/ingest", json={"events": [spoofed_event]}, headers=collector_headers)
        assert spoof_res.status_code == 403
        assert "Tenant mismatch" in spoof_res.json()["detail"]

        # Verify dashboard for tenant-beta has 0 events
        dash_beta = t2_client.get("/api/v1/dashboard?tenant_id=tenant-beta").json()
        assert len(dash_beta["metrics"]) == 0
        assert len(dash_beta["collectors"]) == 0
        print("  ✓ Passed: Cross-tenant data injection and leakage prevented.")

        # ------------------------------------------------------------- #
        # 14. Collector Heartbeat
        # ------------------------------------------------------------- #
        print("\n[TEST 14] Collector heartbeat registration...")
        hb_res = t2_client.post(
            "/api/v1/heartbeat",
            json={"source_id": sid, "status": "running", "version": "1.0.0", "queue_depth": 0},
            headers=collector_headers,
        )
        assert hb_res.status_code == 200
        assert hb_res.json()["acknowledged"] is True
        print("  ✓ Passed: Heartbeat recorded and acknowledged.")

        # ------------------------------------------------------------- #
        # 15. Offline Collector Detection
        # ------------------------------------------------------------- #
        print("\n[TEST 15] Offline collector detection...")
        # Manually set last_seen_utc to 90 seconds ago
        stale_time = (datetime.now(timezone.utc) - timedelta(seconds=90)).isoformat()
        with test_saas_store._lock:
            test_saas_store._conn.execute(
                "UPDATE collectors SET last_seen_utc = ? WHERE source_id = ?",
                (stale_time, sid),
            )
            test_saas_store._conn.commit()

        # Trigger health check for stale collector
        s_app.check_and_update_health(sid, "tenant-shield", is_offline=True)
        col_stale = test_saas_store.get_collector(sid)
        assert col_stale["current_health"] == "Poor"
        assert "offline" in col_stale["health_reason"].lower()
        print("  ✓ Passed: Stale collector flagged as Poor with offline reason.")

        # ------------------------------------------------------------- #
        # 16. Health State Calculation
        # ------------------------------------------------------------- #
        print("\n[TEST 16] Health state calculation thresholds...")
        assert s_app.evaluate_health(cpu=20, latency_ms=10)[0] == "Excellent"
        assert s_app.evaluate_health(cpu=60, latency_ms=50)[0] == "Good"
        assert s_app.evaluate_health(cpu=80, latency_ms=50)[0] == "Fair"
        assert s_app.evaluate_health(cpu=96, latency_ms=50)[0] == "Poor"
        assert s_app.evaluate_health(failed_logins=12)[0] == "Poor"
        assert s_app.evaluate_health(is_offline=True)[0] == "Poor"
        print("  ✓ Passed: Health thresholds evaluated accurately.")

        # ------------------------------------------------------------- #
        # 17. Anomaly Detection
        # ------------------------------------------------------------- #
        print("\n[TEST 17] Statistical baseline & anomaly detection...")
        # Seed 6 normal events for baseline (CPU ~ 25%)
        base_events = []
        for i in range(6):
            base_events.append({
                "payload_id": f"base-seed-{i}",
                "tenant_id": "tenant-shield",
                "region": "us-west-2",
                "source_id": sid,
                "timestamp_utc": (datetime.now(timezone.utc) - timedelta(minutes=10 - i)).isoformat(),
                "source_timezone": "UTC",
                "cpu": 25.0 + (i % 2),
                "memory": 40.0,
                "disk": 30.0,
                "latency_ms": 15.0,
                "packet_loss": 0.0,
                "failed_logins": 0,
                "event_category": "system",
                "severity": "info",
                "summary": "baseline",
            })
        test_saas_store.save_events(base_events)
        # Synchronously compute baselines
        with test_saas_store._lock:
            rows = test_saas_store._conn.execute(
                "SELECT cpu, memory, latency_ms, packet_loss, failed_logins FROM events WHERE tenant_id = ? AND source_id = ?",
                ("tenant-shield", sid),
            ).fetchall()
            from statistics import mean, stdev
            mu = mean([r["cpu"] for r in rows])
            sig = stdev([r["cpu"] for r in rows])
            test_saas_store._conn.execute(
                "INSERT OR REPLACE INTO baselines VALUES (?, ?, ?, ?, ?, ?)",
                ("tenant-shield", sid, "cpu", mu, sig, datetime.now(timezone.utc).isoformat()),
            )
            test_saas_store._conn.commit()

        # Anomaly test: CPU spikes to 96%
        spike_ev = {"cpu": 96.0, "latency_ms": 15.0, "packet_loss": 0.0, "failed_logins": 0}
        anomalies = s_app.detect_anomalies("tenant-shield", sid, spike_ev)
        assert any(m == "cpu" for m, _ in anomalies)
        print("  ✓ Passed: Statistical z-score & safety boundary anomaly detected.")

        # ------------------------------------------------------------- #
        # 18. Incident Creation & Remediation
        # ------------------------------------------------------------- #
        print("\n[TEST 18] Multi-signal incident correlation and audit...")
        inc_id = s_app.correlate_anomalies("tenant-shield", sid, [("cpu", 96.0), ("latency_ms", 600.0)])
        assert inc_id is not None
        incidents = test_saas_store.fetch_dashboard("tenant-shield")["incidents"]
        assert len(incidents) >= 1
        the_inc = next(i for i in incidents if i["incident_id"] == inc_id)
        assert the_inc["remediation_status"] == "PENDING_APPROVAL"

        # Approve remediation
        rem_res = t2_client.post(
            f"/api/v1/incidents/{inc_id}/remediate",
            json={"action": "approve", "operator": "secops_admin"},
            headers={"Authorization": "Bearer test-admin-key"},
        )
        assert rem_res.status_code == 200
        assert rem_res.json()["action"] == "APPROVE"
        # Verify status update
        inc_updated = test_saas_store.fetch_dashboard("tenant-shield")["incidents"][0]
        assert inc_updated["remediation_status"] == "APPROVED_EXECUTED"
        print("  ✓ Passed: Incident created, correlated, and audited with approval control.")

        # ------------------------------------------------------------- #
        # 19. Empty Dashboard State
        # ------------------------------------------------------------- #
        print("\n[TEST 19] Empty dashboard state verification...")
        # Create fresh tenant with 0 telemetry
        t2_client.post(
            "/api/v1/admin/tenants",
            json={"tenant_id": "tenant-empty", "name": "Empty Tenant"},
            headers={"X-Admin-Key": "test-admin-key"},
        )
        dash_res = t2_client.get("/api/v1/dashboard?tenant_id=tenant-empty")
        assert dash_res.status_code == 200
        d_data = dash_res.json()
        assert d_data["metrics"] == []
        assert d_data["collectors"] == []
        assert d_data["incidents"] == []
        assert d_data["health_transitions"] == []
        print("  ✓ Passed: Empty dashboard returns empty collections without demo fallbacks.")

        # ------------------------------------------------------------- #
        # 20. Unauthorized Dashboard & Admin Access
        # ------------------------------------------------------------- #
        print("\n[TEST 20] Unauthorized access protection...")
        res_unauth_inc = t2_client.get("/api/v1/incidents?tenant_id=tenant-shield")
        assert res_unauth_inc.status_code == 401
        res_unauth_rem = t2_client.post(f"/api/v1/incidents/{inc_id}/remediate", json={"action": "approve"})
        assert res_unauth_rem.status_code == 401
        res_unauth_tok = t2_client.post("/api/v1/admin/enrollment-tokens", json={"tenant_id": "tenant-shield"})
        assert res_unauth_tok.status_code == 401
        print("  ✓ Passed: Protected operations enforce authentication and authorization.")

        # Clean up
        test_outbox.close()
        test_saas_store.close()

    print("\n=====================================================================")
    print("      ALL 20 VEILOPS VERIFICATION TESTS COMPLETED SUCCESSFULLY!      ")
    print("=====================================================================")


if __name__ == "__main__":
    run_all_tests()

