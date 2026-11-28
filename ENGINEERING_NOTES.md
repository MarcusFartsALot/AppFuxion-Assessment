# Engineering notes

## Scope and data ownership

The submission implements the Web Frontend and Mobile Frontend tracks. Each client can be demonstrated independently. A browser can import a CSV and an iPad can show campaign health without provisioning a shared service. The trade-off is that creating a campaign on one device cannot update another device. The Part 5 Word document describes how a production API would connect them.

A workspace selection partitions the demo data presented by each client. Anyone with access to the demo can change workspaces. Production tenant isolation requires verified identity, server-side authorization and tenant-scoped database queries.

## Web dashboard

React components handle the form, list and detail views. TypeScript defines valid channels and the shape of a campaign draft. TanStack Query caches each list by tenant, search term, status and page, and refreshes the displayed results every three seconds.

Papa Parse reads the CSV in chunks. The form reports local file-read progress, previews up to five recipients, and checks IDs, duplicate recipients and the address required for the selected channel. The browser holds the preview and a set of IDs during validation. Only campaign metadata, the template and recipient count are written to localStorage. A malformed file never creates a campaign. The form reports storage errors so the operator knows whether the campaign was saved.

The simulator derives counters from the campaign's scheduled time and the current clock. Every fifth first attempt times out and becomes eligible for retry ten seconds later. Every fifth retry fails permanently. This makes reloads reproducible without running a timer per recipient. Detail charts compare counts at minute boundaries. Throughput is the number of successful deliveries in the current minute. After all work settles, a campaign with permanent failures is marked FAILED.

## Mobile monitor

The React Native app keeps the campaign overview and push preview on the device. A local feed generates a new fictional campaign cohort each hour. Each workspace has its own scenarios, including a campaign with elevated failures in Atlas. While the list is visible and the app is active, every five seconds, or on pull-to-refresh, the monitor computes updated counts and stores a tenant-keyed snapshot in SQLite. The health threshold is more than 20% failures among completed attempts. The preview is an in-app rendering of a system notification. A reviewer can inspect different widths and collapse a message without sending a real notification. OS notifications and biometric unlock are optional junior features outside this submission.

The mobile dev workflow needs a connection to the computer running Expo to load the development bundle. Once the app is open, the local campaign data is available without a campaign API. SQLite is local to the device. Clearing the app's storage clears its demo data.

## Failure scenarios and production changes

- Invalid CSV headers, duplicate IDs and a missing channel address show errors before the user can create a campaign. The browser keeps enough information for validation and preview. Very large lists would be staged in object storage and validated on a server.
- The web list paginates the results after computing them locally. At production scale, the service would paginate tenant-scoped queries and serve precomputed minute-level metrics. Moving the operations behind an API would also give both devices the same campaign IDs and counts.
- Local storage depends on the browser, profile and origin. Opening the dashboard on a different port can produce a separate dataset. Use synthetic names and templates in both clients. Production releases would need authentication, device data protection, retention rules and a way to invalidate cached tenant data on sign-out.
- Ten million daily deliveries is a design target. Part 5 covers provider quota, fair scheduling, bounded retries, partitioning, monitoring and API protection. Delivery workers, provider integration and load testing belong to the backend track.

## Verification and AI assistance

The web production build and two regression tests passed. Browser checks covered valid and invalid CSV input, campaign creation, details, persistence after reloading, and tenant switching. The mobile TypeScript check and Expo SDK 58 bundle exports for iOS and Android passed. The mobile feed was checked for workspace separation, changing counts, scheduled work and the high-failure scenario. The iPad QR walkthrough is in the README. Physical-device scanning and iPad layout must be confirmed on a compatible iPad.

OpenAI Codex assisted with the React and React Native implementation, the simulated data, verification, documentation and written system design. The architecture drawing is reserved for the candidate. The README includes a small React editing exercise to help the candidate explore the code.

## Frontend assessment coverage

| Part | Coverage and evidence |
| --- | --- |
| 0 · Engineering notes (optional for juniors) | Decisions, scale, failure cases, limitations, production changes and AI assistance are documented above. |
| 1 · Web | Create, validate and preview a CSV, schedule a campaign, search and filter the paginated list, and inspect the delivery rate, throughput, errors and retry queue. Progress measures local CSV import. Status updates use the optional polling approach. |
| 2 · Mobile | Active campaign counts, pull-to-refresh, health indicators, title/body push preview, two widths, collapsed state and per-tenant offline SQLite snapshots are implemented. Automatic updates preserve the list and do not activate the pull gesture's spinner. |
| 2 · Technical limitations | The mobile feed is simulated locally. There is no network client decoding a remote campaign response. State uses typed data and React hooks. The app does not demonstrate an explicit MVVM, MVI or Redux architecture. |
| 2 · Optional features | Rich-media previews, OS-level high-failure notifications and a biometric gate are absent. The red in-app health indicator covers the dashboard requirement only. |
| 5 · System design (optional for juniors) | The written proposal covers scaling, outages and retries, data, observability and tenant security. The Word document contains a drawing guide and space for the candidate’s architecture diagram. |

The two clients have independent data. The narrow-screen web list, CSV preview and search preservation after opening details or cancelling creation were checked in Chromium at 390 pixels. Physical-device motion, pull gestures and offline relaunch still need an iPad check.
