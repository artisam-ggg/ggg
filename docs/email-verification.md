# Gmail verification

New organizer accounts and player join transactions require proof of access to a
`@gmail.com` inbox. Codes are sent through the configured Gmail sender over TLS
SMTP. This proves inbox access, not a person's legal identity.

## Deployment

Gmail SMTP on Railway requires **Pro or higher**. Railway disables SMTP on Free,
Trial, and Hobby plans; those plans need an HTTPS email provider. Confirm the plan
before deploying this Gmail transport. See [Railway's email delivery policy](https://docs.railway.com/networking/outbound-networking).

Set these **server-only** variables on the Railway web service and locally in
`apps/web/.env`:

```env
GMAIL_USER=your-sender@gmail.com
GMAIL_APP_PASSWORD=
```

Use the Google app password for that exact sender. Never use a normal account
password or a `NEXT_PUBLIC_*` variable. Configure the sender before deploying:
missing SMTP credentials fail closed with an email-delivery error. The local
`.env` is ignored by Git; real credentials must also be entered separately in
Railway. No development or production verification bypass is provided.

Check the configured sender from the web service's environment with
`pnpm --filter web email:check`. This authenticates to Gmail over TLS without
sending a message and exits with a failure status if configuration, authentication,
or SMTP connectivity fails. Credentials and SMTP responses are never printed.
Changing a local `.env` does not change Railway variables; set both values on the
Railway **web** service in the environment serving `beta.app.ggg.quest`, then
redeploy. The existing Railway pre-deploy command applies the verification
migration automatically.

Run `pnpm --filter web exec prisma migrate deploy` before starting the updated
app, then rebuild/redeploy. The migration adds nullable verified email fields to
existing users, verified join metadata, and verification challenges. Existing
accounts can continue signing in with their existing username/password. New
registrations must verify Gmail; login remains username/password based.

## Signup: Gmail already used

Before a signup code is created or sent, the server checks whether the Gmail
already belongs to an account. If it does, signup shows "This Gmail address is
already used by another account. Sign in instead, or use a different Gmail
address." and sends nothing. Dots, `+tags` and case are ignored, so variants of
one inbox count as the same address.

This lets a visitor learn that a Gmail has an account. That is a deliberate
trade-off for a clearer signup; the per-IP and per-inbox send limits run first and
bound how many addresses can be tried. The check runs again after a correct code
and when the account is created. Tournament join does not use it: a player may
use the Gmail of an existing account.

## Signup mailbox check

Before a signup code is created or sent, the server asks Gmail's public mail
server (`gmail-smtp-in.l.google.com`, port 25) whether the address exists. It
disconnects before sending any message (`server/services/gmail-mailbox.ts`).

- Gmail says the address does not exist or is disabled: signup shows "We
  couldn't find that Gmail address", and no code is created or sent.
- Any other answer, a timeout (4 seconds) or a blocked port: the code is sent as
  before. The emailed code is still the only proof of inbox access.
- Send limits run first, so the check cannot be used to probe many addresses.
- Only signup uses it. Tournament join and organizer enrollment do not.

The web host must allow **outbound port 25**. This is separate from port 465,
which sends the codes. If port 25 is blocked, signup still works but mistyped
addresses are not caught, each code request takes up to 4 seconds longer, and the
log shows `Gmail mailbox check was inconclusive`. Test it on the deployed service
by requesting a signup code for a made-up address.

## Flow

- Signup: enter username, password, and Gmail; send and verify the emailed code;
  create the account. The proof is consumed in the same database transaction as
  account creation, and verified email addresses are unique across accounts.
- Player join (Month 2 #431): choose **Join Tournament**, enter contact details
  and Gmail, choose **Continue to Wallet**, and connect Varial. Connecting only
  reads the wallet address; nothing is prepared or signed. The player then
  verifies the emailed code, and the proof is bound to **(email, tournament,
  wallet)** (`context = join:{tournamentId}:{walletAddress}`). A join challenge
  without a wallet is rejected. Changing the email, tournament or wallet
  invalidates the proof and requires a new code.
- The proof is **single use**: the join builder consumes it (`consumedAt`) in the
  same database transaction that records the verified `JoinSubmission`, after
  re-checking it under the join identity lock. An unverified, expired, reused or
  mismatched proof never reaches the escrow SDK, and a prepared transaction with
  no verified `JoinSubmission` (or a different signing wallet) is rejected at
  submit. A retry after a cancelled or failed signature asks for a new code.
- Verification never grants wallet authority. Players stay account-free, still
  approve the entry in Varial, and refunds still require the joining wallet's
  signature; the refund flow is unchanged.
- Each tournament accepts a wallet address and a Gmail mailbox only once. Gmail
  matching ignores case, dots, and `+tags`, including for historical entries.
  Preparation and submission both check for duplicates. A signed submission
  reserves its wallet and mailbox before broadcast, so concurrent requests cannot
  create duplicate entries. Confirmed failures release the reservation; uncertain
  outcomes retain it and retries look up the original transaction first.
- A new wallet with a new Gmail becomes a player signup after its join is
  confirmed. Connecting during the join flow alone does not record a signup.
  The uniqueness rule is per tournament, so players can enter other tournaments.
- Free entry uses the same details, Gmail verification, and Varial signature
  sequence as paid entry. The wallet address registers the player on chain and
  makes the player eligible for prizes; zero entry fee does not skip signing.
  Stellar transaction fees still apply.
- The join builder requires a matching proof before creating unsigned XDR. The
  submit endpoint independently rejects join transactions without verified email
  metadata. Existing confirmed players can still view their receipts.
- Codes expire after 10 minutes and allow five guesses. Resends have a 60-second
  cooldown, with per-inbox and per-IP limits. Gmail dot/+ aliases share send limits.
- Codes are stored as keyed hashes; proof tokens are stored as SHA-256 hashes.
  Codes cannot be reused. Proofs stay in component memory and expire with their
  challenge. Join proofs are consumed when a join is prepared, so each prepare
  needs a fresh code.
- Verification failures return generic messages and never log codes, tokens, or
  SMTP credentials. Redis outages block verification and account creation.

New code requests purge challenge rows that expired more than 24 hours ago. An
operator can also run this cleanup independently:

```sql
DELETE FROM "EmailVerification" WHERE "expiresAt" < NOW() - INTERVAL '24 hours';
```

## Verification

Automated tests cover Gmail validation, delivery errors, code expiry, guess limits,
replay/concurrent claims, proof scope, API enforcement, and form gating. For a live
check, configure the sender, apply migrations, and use the signup or join form to
send a code to a Gmail inbox you control. Verify that an incorrect code, changing
email, or posting directly without proof cannot create an account or prepare a join.

Integration/E2E account fixtures insert verified proofs in the test database;
the application's verification checks remain active. Point these test fixtures
and the tested app at the same test database. They do not send real emails.

References: [Gmail transport](https://nodemailer.com/usage/using-gmail/),
[SMTP settings](https://nodemailer.com/smtp),
[email verification guidance](https://cheatsheetseries.owasp.org/cheatsheets/Email_Validation_and_Verification_Cheat_Sheet.html).

## Delivery log

Each verification email is sent through `deliverEmail()`, which writes an
`EmailDelivery` row (`kind = VERIFICATION`) before sending. The row is marked
`ACCEPTED` when Gmail accepts it, or `FAILED` with a fixed error code. Observed
inbox receipt is recorded separately in `receivedAt`. Provider error text and
message bodies, including codes, are never stored. Rate limits are defined in
`apps/web/src/lib/rate-limit-policies.ts`. See `docs/month-2/baseline.md`.
