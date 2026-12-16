# Freighter Mobile

Mobile Safari and Chrome use WalletConnect v2 to open the Freighter iOS or Android
app. Players on desktop can also choose **Connect wallet on phone** and scan a
WalletConnect QR code with Freighter. **Connect Freighter** uses the injected
Freighter API when available and WalletConnect on external mobile browsers.
Both transports return signed XDR to
the existing server submission endpoint; Freighter never submits on the app's
behalf.

## Configuration

1. Create an **App** project at <https://dashboard.walletconnect.com/>. For the
   beta deployment, register this website/App ID and allowed origin:

   ```text
   https://beta.app.ggg.quest
   ```

   All wallet actions run on that origin. Register the origin once, without route
   paths or a tournament ID; it covers the player, organizer, and referee pages.
   Add any other deployed app origins used for testing as separate entries.
2. Set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` in the web app environment to that
   project's 32-character ID. This ID is public; it is not a wallet key.
3. Rebuild and deploy the web app. Next.js includes public environment variables
   at build time. An unset or malformed ID disables the external mobile connection
   with a configuration message; desktop extension connections still work.

### Beta URLs

| Purpose | URL |
| --- | --- |
| Landing page | `https://beta.ggg.quest/` |
| Main app and wallet origin | `https://beta.app.ggg.quest` |
| Players: find tournaments and join | `https://beta.app.ggg.quest/tournaments/` |
| Organizers: create a tournament | `https://beta.app.ggg.quest/tournaments/new` |
| Referees: assign winners and settle | `https://beta.app.ggg.quest/tournaments/{tournament ID}/settle` |

The landing page directs users to the app. It does not need a WalletConnect origin
entry unless wallet connection is added there. The Project ID is separate from
these URLs: use the generated 32-character value in the environment variable.

Connection metadata uses `window.location.origin`, so the beta app automatically
identifies itself as `https://beta.app.ggg.quest` on every tournament route.

The connection supports `stellar:testnet` and `stellar:pubnet`, selected from the
server's expected network passphrase. Select the corresponding network in
Freighter before connecting. Only `stellar_signXDR` is requested.

The CSP allows the WalletConnect relay WebSocket and its verification endpoints
and iframe. WalletConnect diagnostic telemetry is disabled. No wallet directory or
third-party wallet picker is used. Production
Freighter registers `freighterwallet://wc-redirect` as its native redirect in the
WalletConnect Explorer. Reown appends `/wc?uri=...` to that redirect. iOS/iPadOS and
Freighter's Android WebView use `freighterwallet://wc-redirect/wc?uri=<encoded URI>`.
External Android browsers use
`intent://wc-redirect/wc?uri=<encoded URI>#Intent;scheme=freighterwallet;package=org.stellar.freighterwallet;end`
to target the production Freighter package explicitly. The entire WalletConnect
URI is encoded into one `uri` parameter and decoded once by the wallet.
The `wc-redirect` host is required: Freighter's native deep-link handler checks
that the incoming URL contains its registered redirect before reading `uri`.
`freighterwallet://wc?uri=...` opens the app but fails that check and is ignored.
Pairing and signing use WalletConnect v2 through `@walletconnect/sign-client`;
opening the app is never counted as an approved connection.

## User flow

- Players first choose **Join Tournament** and complete their player details,
  then **Continue to Wallet** and choose a connection method. Connecting only
  reads the wallet address. The player then verifies Gmail for that wallet
  (Month 2 #431); the proof is bound to the email, tournament and wallet. No
  wallet connection request is made before the player chooses a connection
  method, and nothing is signed before the entry-approval step.
- Choose **Connect Freighter** for the extension or the app on the current phone,
  or **Connect wallet on phone** to use Freighter Mobile from any browser. On a
  desktop, open Freighter's QR scanner on the phone and scan the displayed pairing
  QR. Approve the connection on the phone, continue on the website, then approve
  the registration transaction on the phone. Leave the desktop tab open.
  Signing and wallet re-checks keep using the chosen
  phone connection, even when a browser extension is also installed.
- The site prepares the WalletConnect connection, then displays **Connect in
  Freighter**. Tap that action to open the app with the complete pairing request.
  Connection navigation happens from this user gesture, not from an asynchronous
  SDK callback. Approve the connection in Freighter. Organizer/referee wallet
  controls reach this same flow; player registration reaches it after the form.
- **Install Freighter** links to the official download page.
- The join UI shows five steps: **Details**, **Connect wallet**, **Verify
  email**, **Approve entry**, and **Confirmation**. After connection approval,
  return to the browser. The **Verify Email** step shows the entry fee and
  network. Verifying the Gmail code prepares the entry and sends the signing
  request to Varial straight away; there is no separate "Continue to tournament
  entry" click. No registration is built or signed before the Gmail code is
  verified for that wallet. Connection approval and tournament entry approval
  are distinct actions, separated by the email step.
- Progress renders in a portal outside the tournament card, so the card's
  backdrop filter cannot clip or trap it. **Hide progress** preserves the current
  operation. Use **View join progress** or **View join status** on the tournament page to reopen it without starting another entry.
  Checking prior submissions and preparing an unsigned entry time out after 30
  seconds with a retry action. Cancelled signatures preserve the participant
  details and verification while it remains valid.
- Transaction actions first show **Preparing transaction**. Once WalletConnect
  confirms the matching request is published, the app automatically opens
  Freighter if the browser is on a phone and foregrounded. Desktop browsers stay
  on the tournament page while approval happens on the phone. If Freighter is already open, the
  request reaches its WalletConnect listener without switching back to the
  browser first. If automatic opening is blocked, tap **Review transaction in
  Freighter** as a fallback. The link includes the request ID and session topic;
  no bare wallet-home link is offered while the request is being prepared.
  Unlock Freighter, review/sign, then return to the browser to finish submission.
- Both free and paid joins follow this signature flow. A free join registers the
  wallet on chain without transferring an entry fee; network fees still apply.
- A wallet already registered in this tournament shows **Wallet already joined**
  and warns that each wallet can join only once. No second entry is signed.
  **View registration** returns to the existing entry. The same warning handles
  an `ALREADY_JOINED` response when registration was confirmed after page load.
- If Freighter opens without a connection request, choose **Copy connection
  link**, open Freighter's QR scanner, and paste that link. The connection link
  is held in memory and its UI is excluded from session replay.
  This follows Freighter's documented mobile-browser recovery flow. Opening the
  wallet alone is not treated as connection approval: no XDR is signed or
  submitted before WalletConnect returns an approved account/session.
- **Cancel**, Escape, or a two-minute timeout ends the pending browser operation.
  A late signature is never submitted. A late connection approval is disconnected.
  Cancelling/timing out a signing request also disconnects its session so a
  subsequent attempt does not reuse an abandoned approval request.
- Disconnecting clears the session; wallet-side deletion, expiry, account changes,
  and network changes clear the connected UI and require another connection check.
- Session keys remain in tab memory. Reloading the page requires reconnecting;
  switching to the app and returning preserves the current page and form state
  as long as the browser keeps the tab alive.

## Device verification

Use an HTTPS deployment with a valid project ID and real Freighter installations:

1. On Android Chrome/Brave and iPhone Safari, complete the form and tap **Connect
   in Freighter**. Confirm that Android receives a package-targeted intent and
   iOS receives the native scheme, both retaining the full pairing URI. Approve
   Connect, return, and confirm the address appears. Test both cold and unlocked
   wallet launches; verify the QR-scanner paste fallback as well.
2. Connect from Freighter's Discover browser and verify the injected API still works.
3. Test both a free and paid Testnet join: approve the wallet connection, return
   to the browser, and confirm the **Verify Email** step shows the entry fee and
   network. Verify the Gmail code and confirm the published signing request
   opens Freighter automatically, or use the review-link fallback if the browser
   blocks the switch. Approve the transaction and return; confirm **Confirming
   your entry** remains visible until confirmation. Hide and reopen progress
   while submission is pending; confirm no duplicate registration is submitted.
   Sign a Testnet sponsorship, return, and confirm the existing submission
   endpoint receives the signed transaction and reports confirmation.
   Also connect and sign as an organizer on `/tournaments/new` and as the assigned
   referee on `/tournaments/{tournament ID}/settle`.
4. Reject/cancel both connection and signing; verify no transaction is submitted.
   Retry successfully, including after a timeout or a blocked automatic app switch.
5. Check wrong-network approval, wallet-side disconnect, account changes, page
   reload, and a device without Freighter installed.
6. Check desktop extension connection, network mismatch, signing, and disconnect.
7. On desktop, complete details and choose **Continue to Wallet**.
   Choose **Connect wallet on phone** and scan the pairing QR using Freighter.
   Approve connection, verify Gmail for that wallet on the website, then approve
   signing on the phone for both free and paid joins.
   Confirm the desktop browser stays on the tournament page and the registration
   confirms. Repeat with a Freighter extension installed; ensure the phone signs
   and **Re-check Wallet** checks that same connection.
8. Ensure wallet actions stay unavailable until the details are valid. Let
   verification expire on the verify step, then confirm that re-verification is
   required. Switch wallets after verifying and confirm a new code is required.
   Cancel and retry the connection without re-entering details.

References: [Freighter mobile integration](https://github.com/stellar/freighter-developer-docs/tree/main/mobile),
[Freighter mobile-browser connection guide](https://help.freighter.app/article/y848tzczm2-how-do-i-connect-to-dapps),
[Android intent links](https://developer.chrome.com/docs/android/intents),
[WalletConnect request links](https://github.com/reown-com/reown-dotnet/blob/main/src/Reown.Sign.Unity/Runtime/Linker.cs),
[iOS app scheme](https://github.com/stellar/freighter-mobile/blob/main/ios/freighter-mobile/Info.plist),
[Android app scheme](https://github.com/stellar/freighter-mobile/blob/main/android/app/build.gradle).

The registered redirect can be checked using the
[Freighter Explorer lookup](https://github.com/stellar/freighter-developer-docs/blob/main/mobile/featuring-freighter.md).
See also [Freighter's native redirect guard](https://github.com/stellar/freighter-mobile/blob/main/src/hooks/useWalletKitEventsManager.ts)
and [Reown's native URL formatting](https://github.com/reown-com/appkit/blob/main/packages/controllers/src/utils/CoreHelperUtil.ts).
