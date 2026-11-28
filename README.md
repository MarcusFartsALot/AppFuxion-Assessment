# Dispatch | Frontend Engineer assessment

Dispatch has two independent frontends for a multi-tenant campaign platform. Use the web dashboard to create a campaign from a CSV and inspect its simulated delivery performance. Use the iPad monitor to check campaign health and preview a push message. Each device keeps its own demonstration data. Campaigns created in your browser do not appear on the iPad.

| Track | Parts | Where to look |
| --- | --- | --- |
| Web Frontend Engineer | 0, 1, 5 | [Web dashboard](web/) |
| Mobile Frontend Engineer | 0, 2, 5 | [Mobile monitor](mobile/) |
| Frontend Engineer | 0, 1, 2, 5 | Both applications |

The submission includes [engineering notes](ENGINEERING_NOTES.md) and the [Part 5 Word document](SYSTEM_DESIGN.docx). The document describes a proposed production system and provides the instructions for drawing its architecture diagram.

## Start the web dashboard on Windows

Use Node.js 24 LTS (24.3 or later in the 24.x line) with npm for both projects. In a terminal, `node --version` and `npm.cmd --version` should each print a version number. If you change Node versions, reopen the terminal before installing dependencies. [Node.js downloads](https://nodejs.org/en/download)

1. Open the **AppFuxion-Assessment** folder in VS Code. Choose **Terminal → New Terminal**. The prompt should end in `AppFuxion-Assessment>`.
2. Run the following in PowerShell. The first command opens the web project. The second installs the versions recorded in its lockfile. The third starts Vite, the development server.

   ```powershell
   cd web
   npm.cmd ci
   npm.cmd run dev
   ```

3. Ctrl-click the **Local** link printed by Vite, usually [localhost on port 5173](http://localhost:5173). The dashboard opens without a username or password. Keep that terminal running while using the app. Press **Ctrl+C** to stop it.
4. Next time, open a terminal in `web` and run only `npm.cmd run dev`. After dependencies are installed you can also select **Run Dispatch dashboard** in VS Code and press **F5**.

On macOS or Linux, use `npm` in place of `npm.cmd`. The Windows commands use the command launcher so they also work when PowerShell restricts npm scripts.

### Try a campaign and make your first React edit

1. Pick the Atlas workspace and choose **Create campaign**. Enter a campaign name and message, select email, and choose immediate delivery.
2. Select [the example CSV](examples/recipients.csv). Check the names or IDs in the preview, submit, and inspect the counters. Return to the list and search for your campaign. Switch workspaces to see which campaigns belong to each tenant.
3. Open [web/src/main.tsx](web/src/main.tsx) in VS Code, find the visible heading **Campaigns**, and change it to **My campaigns**. Save the file with Vite still running. React renders the new heading in the browser. Undo the text change when finished.
4. In the same file, find the workspace selection state. The current value determines which campaigns appear. Then open [campaigns.ts](web/src/campaigns.ts) and find the `Channel` type. Its three allowed values tell TypeScript which delivery channels the form accepts.

### Check the web build

From a terminal in `web`, run `npm.cmd test` for the campaign simulation and filtering tests. Then run `npm.cmd run build` to check TypeScript and write production files to `web/dist`.

## Open the mobile app on an iPad by scanning a QR code

**Already installed and signed in?** From the repository root, run `npm.cmd --prefix mobile start`. From inside `mobile`, run `npm.cmd start`. The QR code appears in that terminal. You can scan the same QR on an iPad, iPhone or Android phone with a compatible Expo Go app.

1. Update **Expo Go** on your iPad and connect your iPad and computer to the same Wi-Fi network. This project targets Expo SDK 58. The matching iPad app requires iPadOS 16.4 or later. [Expo SDK compatibility](https://docs.expo.dev/versions/latest/)
2. In VS Code, open a **second terminal at the repository root**. Leave the web terminal alone if you want to run both apps.

   ```powershell
   cd mobile
   npm.cmd ci
   npx.cmd expo login --browser
   npm.cmd start
   ```

3. Sign in to **Expo Go** on the iPad with the same Expo account you used in the terminal. This account is for Expo’s physical-device development workflow. The Dispatch dashboard opens directly.
4. On iPad or iPhone, open **Camera**, point it at the terminal QR code and tap **Open in Expo Go**. Allow Local Network access if prompted. On Android, open **Expo Go** and use **Scan QR code**. Keep the Expo terminal running while you develop.
5. Tap **Unlock with biometrics**. After the first online sync, select **Enable device alerts** and allow notifications. Atlas includes an elevated-failure scenario. Choose **Preview notification** on a campaign. Tap **Preview phone width** to see a narrow layout on your iPad, then **Use device width** to go back. You can also collapse and expand the notification. Return to the list and pull down to refresh.

If the devices cannot reach each other on guest Wi-Fi, stop Expo with **Ctrl+C**, run `npx.cmd expo start --go --tunnel`, accept the tunnel dependency prompt if shown, and scan the new code. A tunnel needs internet access. For a sign-in or SDK mismatch message, check the Expo account on each device and update the iPad app. [Expo device instructions](https://docs.expo.dev/get-started/start-developing/) · [Expo Go for iPad](https://apps.apple.com/my/app/expo-go/id982107779)

### Verify alerts, lock and offline mode

Use an enrolled Touch ID iPad or fingerprint-capable Android phone for the Expo Go walkthrough. On a Face ID device, use a signed native development build. On a Mac with Xcode and device signing configured, run `npx expo run:ios --device` in the mobile directory and select your iPad. The biometric plugin supplies the Face ID permission description in that build. [Expo biometric support](https://docs.expo.dev/versions/latest/sdk/local-authentication/)

- Cancel an unlock, then try again. Campaign information should appear only after biometric success. Background and reopen Dispatch to check relocking.
- With notifications permitted, view Atlas and check for a generic local health alert. Pull again during the same campaign run; it should not repeat. Device settings and Focus modes affect delivery.
- After one successful sync, disconnect and pull to refresh. The monitor displays the saved simulation and the last successful sync time.
- Run `npm.cmd --prefix mobile test` from the repository root to check the parser, alert threshold and reducer.

## Technologies

| Technology | Role in the assessment |
| --- | --- |
| React and TypeScript | Web components, typed campaign data, form state and interactions |
| Vite and CSS | Web development server, production build and responsive layout |
| TanStack Query (React Query) | Campaign queries, loading states and periodic refresh on the web |
| Papa Parse | Reading the recipient CSV for preview and validation |
| React Native and TypeScript | Native mobile lists, interactions and notification preview |
| Expo and Expo Go | Serve the mobile JavaScript bundle and open it from a QR code |
| Expo SQLite | Cache validated feeds per tenant and deduplicate local alerts |
| React Native Fetch and MVI | HTTPS JSON via URLSession on iOS, typed intents and reducer-driven screen state |
| Expo LocalAuthentication and Notifications | Biometric lock and local high-failure alerts |
| Node.js and npm | Install dependencies and run both development toolchains |

For an interview walkthrough, follow one action from the web form to the campaign list, then explain how the iPad reads its own data after a refresh. The production design covers the service that would connect the two clients.
