# Engineering notes

## Architecture and trade-offs

Campaign management owns validation, tenant authorization and scheduling. Delivery owns eligibility, leases, retries, attempts and simulated output. Python and SQLite keep both contexts inspectable in one process. React Query manages web requests and polling. React Native uses component state and a tenant-keyed SQLite snapshot for offline reads.

Campaign, recipient and job rows commit in one transaction. The job table acts as the durable work queue. This avoids a database-to-broker dual write. The worker checks for committed due jobs, leases up to eight for 30 seconds, and runs up to eight simulated provider calls concurrently. Provider HTTP endpoints and workers share the same delivery implementation. The demo has no external broker.

## Following one recipient

1. A validated recipient gets one job per campaign. A global recipient/channel opt-out creates a terminal SKIPPED job, excluded from the retry path.
2. The worker checks the recipient’s IANA timezone. SMS and PUSH are eligible between 08:00 inclusive and 22:00 exclusive. A second eligibility check inside delivery covers a worker crossing the boundary.
3. A provider call waits 50–200 ms and simulates a 20% transient failure probability. Under a SQLite write transaction, it checks the rolling 60-second attempt count across all tenants using that channel. At 100, it moves the job’s due time past the oldest attempt. Five consecutive provider errors pause that channel for 30 seconds after its latest error.
4. Failures schedule retries after 2, 4 and 8 seconds. The fourth failure ends automatic processing. A manual retry preserves attempt history. A successful send writes the output and marks the job SENT atomically. The output primary key prevents a second output for the same job.
5. If the process exits before commit, SQLite rolls back the transaction and the lease eventually expires. If it exits after commit, the job is terminal. This guarantee covers simulated output in this database. Retrying the campaign creation request creates a distinct campaign. Real providers would also need a stable idempotency key and reconciliation for ambiguous timeouts.

## Scaling and measurement

CSV ingestion spools the HTTP body to a temporary file in 64 KiB chunks, then validates rows and inserts them incrementally. A late invalid row rolls the entire campaign back. Two concurrent imports and a 256 MiB size cap bound upload work. Excess imports receive 429 and oversized files receive 413. Workers keep at most eight calls in flight. The durable backlog absorbs a delivery slowdown subject to available disk space.

A local Windows loopback run created 10,000 synthetic EMAIL recipients and their jobs in **0.476 s**, about **21,023 rows/s**. It used the HTTP handler, SQLite WAL, and a future schedule with delivery disabled during measurement. Timing starts after generating the CSV and ends after the 202 response. A second loopback run imported **2,000,000 recipients in 81.8 seconds** (24,450 rows/s). Both results measure scheduled campaign ingestion on one machine. Peak memory and delivery throughput were not measured.

At 100 attempts/minute, two million recipients on one channel take at least 20,000 minutes (13.9 days) even with zero failures. Increasing worker count cannot raise that provider limit. At a 20% independent failure probability and four attempts, expected attempts per job are 1 + 0.2 + 0.04 + 0.008 = 1.248, or roughly 17.3 days for the same campaign. Suppression and quiet hours change the eligible workload.

SQLite serializes writers. Large atomic imports can delay delivery writes, and aggregate dashboard queries scan campaign jobs. At quota saturation, individually deferring eligible jobs also costs database writes. Disk exhaustion and tenant fairness need additional controls. The Word design describes staged imports, fair channel queues, materialized counters, production rate budgets and retention.

## Failure handling and limitations

- A failed import creates no visible partial campaign. A busy or unavailable SQLite database returns 503. The API waits for durable import before replying 202, so large uploads have higher request latency. In production, stage the file, return a tracking ID and validate asynchronously.
- A campaign is FAILED once every job is terminal and at least one exhausted its retries. COMPLETED can include skipped jobs. The delivery chart shows successful attempts divided by all attempts in each active minute. The retry queue counts unsettled jobs with a previous failed attempt.
- A tenant credential scopes list, detail and retry operations. Recipient and attempt ownership follows the campaign foreign key. Suppression is deliberately global for each recipient identity and channel. Structured worker logs omit contact fields and message content. Database outputs retain templates for inspection.
- Demo keys are public and both clients can switch between them. Production needs authenticated operators, tenant-bound identities, protected internal provider endpoints and encrypted local mobile storage. The simulator models PUSH delivery by recipient ID and stores the template verbatim.
- The local implementation uses a single database, synchronous import, a fixed worker pool and polling. Production additions include jitter, tenant quotas, high availability, retention jobs, alerting, and external provider reconciliation. Cost-based quotas and cross-campaign five-minute deduplication are optional junior rules and are outside this implementation.

## Verification and AI assistance

The backend suite exercises atomic import rollback, cross-tenant reads and retries, suppressed recipients, quiet hours, exhausted retries, worker lease recovery, the rate window and idempotent output. An HTTP workflow covers creation, list, detail, manual retry and simulator replay. Browser verification exercised actual CSV selection, submission, detail navigation and workspace switching. The React web production build, mobile TypeScript check and Android JavaScript bundle export passed. Device interaction, iOS execution and physical-device offline recovery remain unverified.

OpenAI Codex generated the implementation, tests, sample data, setup instructions, engineering notes and system design from the supplied assessment. Codex also ran the checks and benchmark described above. These results describe the implementation and do not imply independent candidate authorship or production experience.
