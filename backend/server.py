import csv
import hmac
import io
import json
import os
import sqlite3
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit

import service

KEYS = {k: os.getenv(k.upper() + "_KEY", k + "-demo") for k in ("atlas", "orbit")}
IMPORTS = threading.BoundedSemaphore(2)
MAX_UPLOAD = 256 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def log_message(self, *args):
        pass  # Request metadata and CSV contents may contain personal data.

    def reply(self, code, data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_api(self):
        path = urlsplit(self.path)
        parts = path.path.strip("/").split("/")
        params = {k: v[-1] for k, v in parse_qs(path.query).items()}
        token = self.headers.get("Authorization", "")
        if (
            self.command == "POST"
            and len(parts) == 3
            and parts[0] == "provider"
            and parts[2] == "send"
        ):
            if not hmac.compare_digest(
                token, "Bearer " + os.getenv("PROVIDER_KEY", "provider-demo")
            ):
                return self.reply(403, {"error": "Provider credential required."})
            if not 0 < int(self.headers.get("Content-Length", 0)) <= 1024:
                raise ValueError("Expected a small JSON object.")
            payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            return self.reply(
                200,
                {
                    "status": service.deliver(
                        int(payload["notificationId"]), parts[1].upper()
                    )
                },
            )
        tenant = next(
            (k for k, v in KEYS.items() if hmac.compare_digest(token, "Bearer " + v)),
            None,
        )
        if not tenant:
            return self.reply(401, {"error": "Invalid workspace key."})
        if parts == ["campaigns"] and self.command == "GET":
            page = int(params.get("page", 1))
            if not 1 <= page <= 1000000:
                raise ValueError("Invalid page.")
            return self.reply(
                200,
                service.list_campaigns(
                    tenant, params.get("q", ""), params.get("status", ""), page
                ),
            )
        if parts == ["campaigns"] and self.command == "POST":
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= MAX_UPLOAD:
                return self.reply(413, {"error": "CSV must contain 1 byte to 256 MiB."})
            if not IMPORTS.acquire(blocking=False):
                return self.reply(
                    429, {"error": "Two imports are active. Try again shortly."}
                )
            try:
                meta = json.loads(unquote(self.headers.get("X-Campaign", "{}")))
                if not isinstance(meta, dict) or not all(
                    isinstance(v, str) for v in meta.values()
                ):
                    raise ValueError("Invalid campaign metadata.")
                if meta.get("tenantId") != tenant:
                    return self.reply(
                        403, {"error": "Workspace key and tenant do not match."}
                    )
                with tempfile.TemporaryFile() as f:
                    remaining = length
                    while remaining:
                        block = self.rfile.read(min(65536, remaining))
                        if not block:
                            raise ValueError("Incomplete upload.")
                        f.write(block)
                        remaining -= len(block)
                    f.seek(0)
                    with io.TextIOWrapper(
                        f, encoding="utf-8-sig", newline=""
                    ) as stream:
                        campaign = service.create(tenant, meta, stream)
                return self.reply(202, {"id": campaign})
            finally:
                IMPORTS.release()
        if len(parts) in (2, 3) and parts[0] == "campaigns":
            if len(parts) == 2 and self.command == "GET":
                with service.connection() as db:
                    return self.reply(200, service.detail(db, tenant, parts[1]))
            if parts[2:] == ["retry-failures"] and self.command == "POST":
                with service.connection(True) as db:
                    if not db.execute(
                        "SELECT 1 FROM campaign WHERE tenant=? AND id=?",
                        (tenant, parts[1]),
                    ).fetchone():
                        raise KeyError()
                    n = db.execute(
                        "UPDATE job SET state='PENDING',tries=0,due=? WHERE campaign=? AND state='FAILED'",
                        (time.time(), parts[1]),
                    ).rowcount
                return self.reply(202, {"queued": n})
        raise KeyError()

    def dispatch(self):
        try:
            self.handle_api()
        except KeyError:
            self.reply(404, {"error": "Resource not found."})
        except (UnicodeError, csv.Error, ValueError, TypeError) as exc:
            self.reply(
                400,
                {
                    "error": str(exc)
                    if type(exc) is ValueError
                    else "Invalid request encoding or format."
                },
            )
        except sqlite3.OperationalError:
            self.reply(
                503, {"error": "Database is busy or unavailable. Try again shortly."}
            )

    do_GET = do_POST = dispatch


def worker():
    with ThreadPoolExecutor(max_workers=8) as pool:
        while True:
            try:
                jobs = service.claim()
                futures = [pool.submit(service.deliver, *job) for job in jobs]
                for future in futures:
                    future.result()
                if not jobs:
                    time.sleep(0.4)
            except Exception as exc:
                print(
                    json.dumps({"status": "WORKER_ERROR", "type": type(exc).__name__}),
                    flush=True,
                )
                time.sleep(1)


if __name__ == "__main__":
    service.initialize()
    threading.Thread(target=worker, daemon=True).start()
    ThreadingHTTPServer((os.getenv("HOST", "127.0.0.1"), 8000), Handler).serve_forever()
