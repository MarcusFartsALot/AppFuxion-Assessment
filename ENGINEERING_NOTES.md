# Frontend engineering notes

## Campaign creation on the web

The operator chooses a workspace, writes a message, schedules delivery and imports a recipient CSV. The form groups these decisions into campaign details, delivery schedule and recipient list. A downloadable sample uses the accepted headers. Papa Parse reads chunks, verifies the channel address and duplicate IDs, and shows a five-row preview before submission. The browser saves the campaign template and count; recipient contact details stay in memory. Large imports still require memory for the set of IDs. A production client would stage the file for server validation and show import status.

The campaign list keeps search, status and pagination when the operator opens details. Clear filters restores the full list. Hash URLs support reload, browser Back and Forward. The selected workspace scopes both storage and React Query keys. TanStack Query refreshes visible results every three seconds. One set of controls and labels serves desktop tables and phone-width cards. Reduced-motion preferences disable decorative transitions. Delivery and retry metrics are simulated from scheduled time, so reloading the page does not reset counts.

## Monitoring on iPad and Android

The mobile monitor uses Model–View–Intent. A screen sends a typed intent to refresh, enable device alerts, open a preview or dismiss it. The controller performs I/O and dispatches events. A pure reducer produces the screen state, including cached items, last sync time, preview selection, errors and user-initiated refresh. Local layout controls remain in the preview component. Tests exercise the reducer without a simulator.

React Native Fetch uses the native networking stack, including URLSession on iOS. The client downloads a workspace-specific HTTPS JSON file at startup and on pull-to-refresh. It checks the HTTP status, tenant, required strings, numeric ranges and counts before writing the response to SQLite. Network calls have an eight-second timeout and are cancelled on unmount. This design works with Expo Go and requires one parser for iPad and Android. [React Native networking](https://reactnative.dev/docs/network)

The public feeds contain fictional scenario parameters. The monitor projects counts locally every five seconds while the list is active. These ticks do not perform network requests or show a refresh spinner. SQLite stores validated parameters and the last successful sync per tenant, allowing offline use after the first sync. An invalid response preserves the cached feed. An empty cache and a failed first request produce a visible retry instruction. The web and mobile demos have independent data.

## Device alerts and biometric access

A campaign qualifies when failed deliveries exceed 20% of sent plus failed deliveries. An operator can enable notifications from the monitor. The app requests system permission and creates a local notification for a qualifying campaign while monitoring is active. The notification uses generic text to avoid revealing a campaign name or tenant on the lock screen. SQLite claims a unique campaign run before scheduling; failed scheduling releases that claim. A crash between claim and scheduling can lose that alert. Guaranteed alert delivery or detection while the app is closed would require a server-side monitoring service.

The biometric gate mounts before workspace data. It uses the operating system biometric prompt, disables passcode fallback and locks again on backgrounding. Missing enrollment, cancellation or unsupported hardware leave the gate locked. The app stores no biometric templates. This gate controls the UI; SQLite itself is unencrypted. Production would need authenticated tenant access, cache encryption and a sign-out deletion policy.

Touch ID and supported Android fingerprint devices can use Expo Go. Face ID on iOS needs a native development build with the configured permission string. Rich-media notification previews remain outside this submission. [Expo LocalAuthentication](https://docs.expo.dev/versions/latest/sdk/local-authentication/)

## Scale, verification and authorship

Local filtering and deterministic simulation suit a junior frontend demo. An operational dashboard at scale would use cursor pagination, aggregated time series and authenticated feeds. Offline users would see the timestamp of the last server snapshot. The Part 5 Word document covers the proposed production system; its drawing area is reserved for the candidate.

Web tests cover filtering, pagination and delivery math. Mobile model tests cover invalid JSON shapes, tenant mismatch, the exact alert threshold and refresh state. Native bundle and type checks verify integration at build time. Physical-device biometric success, cancellation, relock, notification permissions and OS delivery need a device walkthrough. The README includes reproduction steps.

OpenAI Codex assisted with both frontends, tests, documentation and the written design. The implementation, simulated results and production proposals are distinguished here so a reviewer can evaluate the frontend work independently.
