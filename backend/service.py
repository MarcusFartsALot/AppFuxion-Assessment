"""Campaign management and durable delivery queue. Times are UTC epoch seconds."""

import csv
import json
import os
import random
import re
import sqlite3
import time
import uuid
from contextlib import closing, contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

DB = os.getenv("DISPATCH_DB", "dispatch.sqlite")
CHANNELS = ("EMAIL", "SMS", "PUSH")
MAX_TRIES = 4


@contextmanager
def connection(write=False):
    with closing(sqlite3.connect(DB, timeout=15)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        with db:
            if write:
                db.execute("BEGIN IMMEDIATE")
            yield db


def initialize():
    with connection() as db:
        db.execute("PRAGMA journal_mode=WAL")
        if db.execute("PRAGMA user_version").fetchone()[0] == 0:
            db.executescript(Path(__file__).with_name("001_initial.sql").read_text())


def allowed_at(channel, transactional, zone, now):
    if channel == "EMAIL" or transactional:
        return now
    local = datetime.fromtimestamp(now, ZoneInfo(zone))
    if 8 <= local.hour < 22:
        return now
    morning = local.replace(hour=8, minute=0, second=0, microsecond=0)
    if local.hour >= 22:
        morning += timedelta(days=1)
    return morning.timestamp()


def csv_lines(stream):
    while True:
        line = stream.readline(65537)
        if not line:
            return
        if len(line) > 65536:
            raise ValueError("A CSV line exceeds the 64 KiB character limit.")
        yield line


def create(tenant, meta, stream):
    name = meta.get("name", "").strip()
    body = meta.get("template", "").strip()
    channel = meta.get("channel", "")
    if not (0 < len(name) <= 100 and 0 < len(body) <= 2000 and channel in CHANNELS):
        raise ValueError("Enter a name, message and valid channel.")
    now = time.time()
    scheduled = float(meta.get("scheduled") or now)
    if not 0 <= scheduled <= 253402214400:
        raise ValueError("Invalid schedule.")
    campaign = uuid.uuid4().hex
    rows = csv.DictReader(csv_lines(stream), strict=True)
    required = ["recipientId", "email", "phone"]
    if rows.fieldnames not in (required, required + ["timezone"]):
        raise ValueError("Expected recipientId,email,phone and optional timezone.")
    with connection(True) as db:
        db.execute(
            "INSERT INTO campaign VALUES(?,?,?,?,?,?,?,?)",
            (
                campaign,
                tenant,
                name,
                channel,
                body,
                scheduled,
                now,
                meta.get("transactional") == "true",
            ),
        )
        count = 0
        for row in rows:
            count += 1
            rid, email, phone = [(row.get(k) or "").strip() for k in required]
            zone = (row.get("timezone") or "UTC").strip()
            try:
                ZoneInfo(zone)
            except (ValueError, ZoneInfoNotFoundError):
                raise ValueError(f"Row {rows.line_num}: unknown timezone.")
            if (
                None in row
                or any(v is None for v in row.values())
                or not 0 < len(rid) <= 128
                or (
                    channel == "EMAIL"
                    and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email)
                )
                or (channel == "SMS" and not re.fullmatch(r"\+[1-9]\d{6,14}", phone))
            ):
                raise ValueError(
                    f"Row {rows.line_num}: check recipient ID and channel address."
                )
            try:
                db.execute(
                    "INSERT INTO recipient VALUES(?,?,?,?,?)",
                    (campaign, rid, email, phone, zone),
                )
            except sqlite3.IntegrityError:
                raise ValueError(f"Row {rows.line_num}: duplicate recipient ID.")
            suppressed = db.execute(
                "SELECT 1 FROM suppression WHERE recipient=? AND channel=?",
                (rid, channel),
            ).fetchone()
            db.execute(
                "INSERT INTO job(campaign,recipient,state,due) VALUES(?,?,?,?)",
                (campaign, rid, "SKIPPED" if suppressed else "PENDING", scheduled),
            )
        if not count:
            raise ValueError("Add at least one recipient.")
    return campaign


SUMMARY = """SELECT c.id,c.tenant,c.name,c.channel,c.created,c.scheduled,c.template,
 count(j.id) total,sum(j.state='SENT') sent,sum(j.state='FAILED') failed,
 sum(j.state='SKIPPED') skipped,sum(j.state IN ('PENDING','PROCESSING')) pending,
 CASE WHEN sum(j.state IN ('PENDING','PROCESSING'))=0 THEN
 CASE WHEN sum(j.state='FAILED')>0 THEN 'FAILED' ELSE 'COMPLETED' END
 WHEN c.scheduled>((julianday('now')-2440587.5)*86400) THEN 'SCHEDULED' ELSE 'RUNNING' END status
 FROM campaign c JOIN job j ON j.campaign=c.id """


def list_campaigns(tenant, q, status, page):
    query = (
        "SELECT * FROM ("
        + SUMMARY
        + " WHERE c.tenant=? AND (instr(lower(c.name),lower(?)) OR instr(c.id,?)) GROUP BY c.id) WHERE (?='' OR status=?)"
    )
    args = (tenant, q, q, status, status)
    with connection() as db:
        rows = db.execute(
            query + " ORDER BY created DESC LIMIT 21 OFFSET ?", (*args, 20 * (page - 1))
        ).fetchall()
        return {"items": [dict(r) for r in rows[:20]], "hasMore": len(rows) > 20}


def detail(db, tenant, campaign):
    row = db.execute(
        SUMMARY + " WHERE c.tenant=? AND c.id=? GROUP BY c.id", (tenant, campaign)
    ).fetchone()
    if not row:
        raise KeyError()
    data = dict(row)
    base = " FROM attempt a JOIN job j ON j.id=a.job WHERE j.campaign=?"
    data["minutes"] = [
        dict(r)
        for r in db.execute(
            "SELECT cast(at/60 as integer)*60 minute,count(*) attempts,sum(result='SENT') sent"
            + base
            + " AND at>=? GROUP BY minute ORDER BY minute",
            (campaign, (int(time.time()) // 60 - 59) * 60),
        )
    ]
    data["errors"] = dict(
        db.execute(
            "SELECT result,count(*)" + base + " AND result!='SENT' GROUP BY result",
            (campaign,),
        )
    )
    data["retryQueue"] = db.execute(
        "SELECT count(*) FROM job WHERE campaign=? AND tries>0 AND state IN ('PENDING','PROCESSING')",
        (campaign,),
    ).fetchone()[0]
    return data


def claim(limit=8):
    now = time.time()
    with connection(True) as db:
        rows = db.execute(
            """SELECT j.id,c.channel,r.zone,c.transactional FROM job j
          JOIN campaign c ON c.id=j.campaign JOIN recipient r ON (r.campaign,r.id)=(j.campaign,j.recipient)
          WHERE j.state IN ('PENDING','PROCESSING') AND j.due<=? ORDER BY j.due,j.id LIMIT ?""",
            (now, limit),
        ).fetchall()
        result = []
        for row in rows:
            due = allowed_at(row["channel"], row["transactional"], row["zone"], now)
            if due > now:
                db.execute(
                    "UPDATE job SET state='PENDING',due=? WHERE id=?", (due, row["id"])
                )
            else:
                db.execute(
                    "UPDATE job SET state='PROCESSING',due=? WHERE id=?",
                    (now + 30, row["id"]),
                )
                result.append((row["id"], row["channel"]))
        return result


def retry_delay(attempt):
    return 2**attempt


def deliver(job_id, channel, *, random_value=random.random):
    time.sleep(random.uniform(0.05, 0.2))
    with connection(True) as db:
        now = time.time()
        job = db.execute(
            """SELECT j.*,c.tenant,c.channel,c.template,c.transactional,r.zone FROM job j
          JOIN campaign c ON j.campaign=c.id JOIN recipient r ON (r.campaign,r.id)=(j.campaign,j.recipient)
          WHERE j.id=? AND c.channel=?""",
            (job_id, channel),
        ).fetchone()
        if not job:
            raise KeyError()
        if job["state"] != "PROCESSING":
            return job["state"]
        due = allowed_at(channel, job["transactional"], job["zone"], now)
        used, oldest = db.execute(
            "SELECT count(*),min(at) FROM attempt WHERE channel=? AND at>?",
            (channel, now - 60),
        ).fetchone()
        if used >= 100:
            due = max(due, oldest + 60.01)
        recent = db.execute(
            "SELECT at,result FROM attempt WHERE channel=? ORDER BY at DESC LIMIT 5",
            (channel,),
        ).fetchall()
        if len(recent) == 5 and all(
            row["result"] == "PROVIDER_ERROR" for row in recent
        ):
            due = max(due, recent[0]["at"] + 30)
        if due > now:
            db.execute("UPDATE job SET state='PENDING',due=? WHERE id=?", (due, job_id))
            return "DELAYED"
        tries = job["tries"] + 1
        failed = random_value() < 0.2
        state = ("FAILED" if tries >= MAX_TRIES else "PENDING") if failed else "SENT"
        db.execute(
            "INSERT INTO attempt(job,channel,at,result) VALUES(?,?,?,?)",
            (job_id, channel, now, "PROVIDER_ERROR" if failed else "SENT"),
        )
        if not failed:
            db.execute(
                "INSERT INTO output VALUES(?,?,?)", (job_id, job["template"], now)
            )
        db.execute(
            "UPDATE job SET state=?,tries=?,due=? WHERE id=?",
            (state, tries, now + retry_delay(tries), job_id),
        )
    print(
        json.dumps(
            {
                "tenantId": job["tenant"],
                "campaignId": job["campaign"],
                "correlationId": job["campaign"],
                "notificationId": job_id,
                "retryCount": tries - 1,
                "status": state,
            }
        ),
        flush=True,
    )
    return state
