# Freighter Mobile

Mobile Safari and Chrome use WalletConnect v2 to open the Freighter iOS or Android
app. Desktop browsers and Freighter's own in-app browser continue to use the
injected Freighter API when it is available. Both transports return signed XDR to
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
Freighter registers `freighterwallet://` on both platforms; connection requests
use `freighterwallet://wc?uri=<encoded WalletConnect URI>`.

## User flow

- Players first choose **Join Tournament**, complete their player details and
  Gmail verification, then choose **Continue to Wallet**. No wallet connection
  request is made while entering or verifying those details.
- Tap **Connect Wallet**. Freighter opens to approve the connection. Return to the
  same browser tab after approval. Organizer/referee wallet controls use this
  direct connection flow; player registration reaches it after the details form.
- If the browser blocks the automatic app switch, tap **Open Freighter** in the
  prompt. **Install Freighter** links to the official download page.
- Transaction actions reopen Freighter for signature approval. Return to the
  browser to finish submission and view the result.
- **Cancel**, Escape, or a two-minute timeout ends the pending browser operation.
  A late signature is never submitted. A late connection approval is disconnected.
- Disconnecting clears the session; wallet-side deletion, expiry, account changes,
  and network changes clear the connected UI and require another connection check.
- Session keys remain in tab memory. Reloading the page requires reconnecting;
  switching to the app and returning preserves the current page and form state
  as long as the browser keeps the tab alive.

## Device verification

Use an HTTPS deployment with a valid project ID and real Freighter installations:

1. On iPhone Safari and Android Chrome, connect on the configured network, approve
   in Freighter, return, and confirm the address appears.
2. Connect from Freighter's Discover browser and verify the injected API still works.
3. Sign a Testnet join/sponsorship, return, and confirm the existing submission
   endpoint receives the signed transaction and reports confirmation.
   Also connect and sign as an organizer on `/tournaments/new` and as the assigned
   referee on `/tournaments/{tournament ID}/settle`.
4. Reject/cancel both connection and signing; verify no transaction is submitted.
   Retry successfully, including after a timeout or a blocked automatic app switch.
5. Check wrong-network approval, wallet-side disconnect, account changes, page
   reload, and a device without Freighter installed.
6. Check desktop extension connection, network mismatch, signing, and disconnect.

References: [Freighter mobile integration](https://github.com/stellar/freighter-developer-docs/tree/main/mobile),
[iOS app scheme](https://github.com/stellar/freighter-mobile/blob/main/ios/freighter-mobile/Info.plist),
[Android app scheme](https://github.com/stellar/freighter-mobile/blob/main/android/app/build.gradle).
