# Dispatch | Campaign operations

Dispatch is a junior full-stack implementation of the AppFuxion notification assessment. Create a campaign in the React dashboard, follow deliveries in the React Native monitor, and inspect the result of each simulated send in SQLite. The provider writes messages to a local database. All sample recipients are fictional.

| Assessment part | Entry point |
| --- | --- |
| 0 · Engineering decisions and AI disclosure | [Engineering notes](ENGINEERING_NOTES.md) |
| 1 · React and TypeScript operations dashboard | [Web client](web/src/main.tsx) |
| 2 · React Native health monitor and push preview | [Mobile client](mobile/App.tsx) |
| 3 · Tenant-scoped API, business rules and simulated providers | [Backend](backend/server.py) |
| 4 · Durable batch workers and load test | [Worker implementation](backend/service.py) and [benchmark](scripts/benchmark.py) |
| 5 · Architecture diagram and production design | [Word document](SYSTEM_DESIGN.docx) |

## Run the API and dashboard

Use Python 3.11+ and Node.js 22.12+ with npm. From the repository root, use two terminals. On Windows, substitute `py` for `python` if needed.

**Terminal 1 · API and background worker**

```sh
python -m venv .venv
```

Activate with `.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` in bash. Then run:

```sh
python -m pip install -r backend/requirements.txt
python backend/server.py
```

The API listens on port 8000 and creates `dispatch.sqlite` in the working directory. The schema and demo workspaces are set up automatically. Use `DISPATCH_DB` to select a different database file.

**Terminal 2 · Dashboard**

```sh
cd web
npm ci
npm run dev
```

Open [the local dashboard](http://localhost:5173). Vite proxies API requests to port 8000.

## Try a campaign

1. Open the Atlas workspace and choose **Create campaign**. Enter a name and message. Choose **EMAIL**, **Send now**, and upload [the sample CSV](examples/recipients.csv).
2. Check the preview and submit. The detail view polls every three seconds. A failed provider attempt can put a job back in the retry queue before it succeeds. **Retry failed deliveries** requeues only exhausted jobs.
3. Return to the campaign list and switch to Orbit. Atlas campaigns are visible only through Atlas credentials.
4. To demonstrate suppression, upload the same file as **SMS**. The recipient named `opted-out` is skipped. Quiet hours defer ordinary SMS and push notifications until 08:00 local time. Transactional messages bypass quiet hours.
5. To explore mobile previews or scheduling, create another campaign with a future delivery time so it stays in the active list.

CSV files use UTF-8 and the header `recipientId,email,phone`. Add an optional fourth column, `timezone`, for an IANA timezone such as `Asia/Kuala_Lumpur`. The default is UTC. EMAIL requires an email address and SMS requires an international number beginning with +. PUSH uses the recipient ID. Duplicate IDs within a file reject the entire import.

## Run the mobile monitor

The React Native app uses Expo SDK 54. Open an Android emulator with a compatible Expo Go client. From the repository root:

```sh
cd mobile
npm ci
npm start
```

Press **a** for Android. The emulator uses `http://10.0.2.2:8000` to reach the host API. For an iOS simulator on macOS, set `EXPO_PUBLIC_API_URL=http://127.0.0.1:8000` before starting Expo. For a physical device on a trusted LAN, bind the API to `0.0.0.0` using the `HOST` environment variable and set the Expo URL to the computer’s LAN IP.

Pull down to refresh or wait five seconds. Tap **Preview notification** to compare expanded and collapsed layouts at two widths. After a successful sync, disconnect the device and reopen the app to see the tenant’s cached SQLite snapshot. **HIGH_FAILURE** means failed jobs exceed 20% of terminal sent and failed jobs. Biometric lock and local OS alerts are optional junior features outside this implementation.

## API contract

Demo operator credentials are `Authorization: Bearer atlas-demo` and `Bearer orbit-demo`. The clients intentionally expose both demo workspaces. A tenant credential determines which data the server can return. Use synthetic data in this local demo.

| Method and path | Behavior |
| --- | --- |
| POST /campaigns | Raw CSV body with Content-Length. Send percent-encoded JSON in the X-Campaign header. Returns 202 and a campaign ID after the import commits. |
| GET /campaigns | Search name or ID with q, filter by status, paginate with page starting at 1. Returns items and hasMore, 20 per page. |
| GET /campaigns/{id} | Counts, retry backlog, minute buckets and error breakdown. |
| POST /campaigns/{id}/retry-failures | Resets exhausted jobs to pending and returns 202 with the number queued. |
| POST /provider/{email,sms,push}/send | Internal simulator. Use Bearer provider-demo and JSON containing notificationId for an already claimed job. |

Campaign metadata fields are strings. Required fields are `tenantId`, `name`, `channel` and `template`. Optional `scheduled` is Unix epoch seconds. Set `transactional` to `"true"` to bypass quiet hours. [The benchmark](scripts/benchmark.py) contains a complete HTTP upload example.

## Verify

Run from the repository root after dependency installation:

```sh
python -m unittest discover -s backend -v
npm --prefix web run build
npm --prefix mobile run check
```

With the API running, execute `python scripts/benchmark.py --rows 10000`. For the Part 4 scenario, use `--rows 2000000` against a dedicated test database. The benchmark creates a campaign scheduled one day ahead and reports upload and durable import time. See the engineering notes for the measured sample and delivery capacity calculation.
