"""Stream a generated CSV through the real intake endpoint. Uses only synthetic data."""

import argparse
import http.client
import json
import tempfile
import time
from urllib.parse import quote, urlsplit

parser = argparse.ArgumentParser()
parser.add_argument("--rows", type=int, default=10000)
parser.add_argument("--api", default="http://127.0.0.1:8000")
args = parser.parse_args()
if args.rows < 1:
    parser.error("rows must be positive")
target = urlsplit(args.api)
meta = {
    "tenantId": "atlas",
    "name": f"Import benchmark ({args.rows})",
    "channel": "EMAIL",
    "template": "Hello",
    "scheduled": str(time.time() + 86400),
}
with tempfile.TemporaryFile() as file:
    file.write(b"recipientId,email,phone\n")
    for i in range(args.rows):
        file.write(f"r{i},r{i}@example.test,\n".encode())
    size = file.tell()
    file.seek(0)
    http = http.client.HTTPConnection(target.hostname, target.port, timeout=1800)
    started = time.perf_counter()
    http.request(
        "POST",
        "/campaigns",
        body=file,
        headers={
            "Content-Length": str(size),
            "Content-Type": "text/csv",
            "X-Campaign": quote(json.dumps(meta)),
            "Authorization": "Bearer atlas-demo",
        },
    )
    response = http.getresponse()
    body = json.load(response)
    elapsed = time.perf_counter() - started
    http.close()
    if response.status != 202:
        raise SystemExit(f"HTTP {response.status}: {body}")
    print(
        json.dumps(
            {
                "campaign": body["id"],
                "rows": args.rows,
                "seconds": round(elapsed, 3),
                "rows_per_second": round(args.rows / elapsed),
            }
        )
    )
