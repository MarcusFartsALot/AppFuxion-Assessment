import io
import tempfile
import time
import unittest
from datetime import UTC, datetime, timezone
from pathlib import Path
from unittest.mock import patch

import service

CSV = "recipientId,email,phone\na,a@example.test,+12025550101\n"


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        override = patch.object(service, "DB", str(Path(temp.name) / "test.sqlite"))
        override.start()
        self.addCleanup(override.stop)
        service.initialize()
        self.meta = {"name": "Test", "template": "Hello", "channel": "EMAIL"}

    def create(self, csv=CSV):
        return service.create("atlas", self.meta, io.StringIO(csv))

    def test_atomic_import(self):
        with self.assertRaises(ValueError):
            self.create(CSV + "a,x@example.test,+12025550101\n")
        self.assertEqual([], service.list_campaigns("atlas", "", "", 1)["items"])

    def test_success_is_idempotent_and_tenant_scoped(self):
        c = self.create()
        job = service.claim()[0]
        for _ in range(2):
            self.assertEqual("SENT", service.deliver(*job, random_value=lambda: 1))
        with service.connection() as db:
            self.assertEqual(1, db.execute("SELECT count(*) FROM output").fetchone()[0])
            with self.assertRaises(KeyError):
                service.detail(db, "orbit", c)
            self.assertEqual("COMPLETED", service.detail(db, "atlas", c)["status"])

    def test_backoff_and_exhaustion(self):
        self.create()
        for n in range(1, 5):
            job = service.claim()[0]
            before = time.time()
            state = service.deliver(*job, random_value=lambda: 0)
            self.assertEqual("FAILED" if n == 4 else "PENDING", state)
            with service.connection(True) as db:
                due = db.execute("SELECT due FROM job").fetchone()[0]
                self.assertGreaterEqual(due, before + 2**n)
                db.execute("UPDATE job SET due=0")
        self.assertFalse(service.claim())

    def test_rate_window_and_crash_recovery(self):
        self.create()
        job = service.claim()[0]
        with service.connection(True) as db:
            db.execute("UPDATE job SET due=0")
            db.executemany(
                "INSERT INTO attempt(job,channel,at,result) VALUES(?,?,?,?)",
                [(job[0], "EMAIL", time.time(), "SENT")] * 100,
            )
        self.assertEqual([job], service.claim())
        self.assertEqual("DELAYED", service.deliver(*job))
        self.assertFalse(service.claim())

    def test_channel_circuit_pauses_without_spending_attempts(self):
        self.create()
        job = service.claim()[0]
        with service.connection(True) as db:
            db.executemany(
                "INSERT INTO attempt(job,channel,at,result) VALUES(?,?,?,?)",
                [(job[0], "EMAIL", time.time(), "PROVIDER_ERROR")] * 5,
            )
        self.assertEqual("DELAYED", service.deliver(*job))
        with service.connection() as db:
            self.assertEqual(0, db.execute("SELECT tries FROM job").fetchone()[0])
            self.assertEqual(
                5, db.execute("SELECT count(*) FROM attempt").fetchone()[0]
            )

    def test_suppression_and_quiet_hours(self):
        self.meta["channel"] = "SMS"
        c = self.create(CSV.replace("a,a@", "opted-out,a@"))
        with service.connection() as db:
            self.assertEqual(1, service.detail(db, "atlas", c)["skipped"])
        now = datetime(2026, 1, 1, 23, tzinfo=UTC).timestamp()
        self.assertEqual(now + 9 * 3600, service.allowed_at("SMS", False, "UTC", now))
        self.assertEqual(now, service.allowed_at("PUSH", True, "UTC", now))
