import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import quote

import server
import service


class CampaignHTTPTest(unittest.TestCase):
    def test_upload_list_detail_retry_and_isolation(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(service, "DB", str(Path(tmp) / "db")),
        ):
            service.initialize()
            with server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as app:
                thread = threading.Thread(target=app.serve_forever, daemon=True)
                thread.start()

                def request(method, path, token="atlas-demo", body=None, headers=None):
                    client = http.client.HTTPConnection(*app.server_address, timeout=5)
                    client.request(
                        method,
                        path,
                        body,
                        {"Authorization": "Bearer " + token, **(headers or {})},
                    )
                    res = client.getresponse()
                    result = res.status, json.load(res)
                    client.close()
                    return result

                try:
                    meta = {
                        "name": "Launch",
                        "channel": "PUSH",
                        "template": "Welcome",
                        "tenantId": "atlas",
                        "transactional": "true",
                    }
                    status, data = request(
                        "POST",
                        "/campaigns",
                        body=b"recipientId,email,phone\na,,\n",
                        headers={"X-Campaign": quote(json.dumps(meta))},
                    )
                    self.assertEqual(status, 202)
                    path = "/campaigns/" + data["id"]
                    self.assertEqual(
                        request("GET", "/campaigns?status=RUNNING")[1]["items"][0][
                            "pending"
                        ],
                        1,
                    )
                    self.assertEqual(request("GET", path, "orbit-demo")[0], 404)
                    self.assertEqual(
                        request("POST", path + "/retry-failures", "orbit-demo")[0], 404
                    )
                    for _ in range(4):
                        with service.connection(True) as db:
                            db.execute("UPDATE job SET due=0")
                        job = service.claim()[0]
                        service.deliver(*job, random_value=lambda: 0)
                    self.assertEqual(
                        request("POST", path + "/retry-failures")[1]["queued"], 1
                    )
                    self.assertEqual(
                        request("POST", path + "/retry-failures")[1]["queued"], 0
                    )
                    job = service.claim()[0]
                    service.deliver(*job, random_value=lambda: 1)
                    self.assertEqual(
                        request(
                            "POST",
                            "/provider/push/send",
                            "provider-demo",
                            json.dumps({"notificationId": job[0]}),
                        )[1]["status"],
                        "SENT",
                    )
                    self.assertEqual(request("GET", path)[1]["status"], "COMPLETED")
                finally:
                    app.shutdown()
                    thread.join()
