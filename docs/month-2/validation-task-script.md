# Month 2 Structured Validation — Predeclared Task Script

Predeclared in #429 (Week 1, Day 1), **before** any participant session. Run in
Week 4 (#448). Do not change the tasks after the first session. Record any
deviation as a deviation, with a reason.

Purpose: show **Testnet usability**, not production user growth (SOW §4.3).

## Participants

| Group              | Count | Recruitment rule                                                                  |
| ------------------ | ----- | --------------------------------------------------------------------------------- |
| First-time players | ≥ 3   | Have never joined a GGG tournament. No incentives, payments or airdrops.          |
| Organizers         | ≥ 3   | May include existing organizers. At least one has no verified email at the start. |

Give each participant an ID (P1–P3, O1–O3). Do not record names, emails or
wallet addresses in the results. Testnet transaction hashes may be recorded.

## Session rules

- Testnet only. Participants use Testnet XLM from Friendbot. No real funds.
- The facilitator reads each task aloud, then does not help unless the
  participant is blocked for 3 minutes. Each assist is logged as an assist.
- Think-aloud is encouraged. Note quotes, but never personal data.
- Device: each group has at least one mobile session and one desktop session.

## Player tasks (P1–P3)

| #    | Task as read to the participant                                                 | Success when                                                                                                                           | Deliverable |
| ---- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| P-T1 | "Open GGG and check whether your wallet is ready to join a Testnet tournament." | Participant identifies wallet, network, XLM balance and RPC status, and fixes one prepared issue (wrong network or low XLM)            | D1          |
| P-T2 | "Find a free-entry tournament for <game> using the public tournament list."     | Reaches a matching listing using search or filters                                                                                     | D3          |
| P-T3 | "Join that tournament."                                                         | Verifies email **before** the wallet signing prompt, approves in the wallet, and sees confirmed registration (not before confirmation) | D1, D3      |
| P-T4 | "Check your inbox for anything about the tournament you joined."                | Finds the confirmed-registration notice with event name, organizer name and a working link                                             | D4          |
| P-T5 | "Try to use the same verification code again for a different tournament."       | Is refused and understands re-verification is needed                                                                                   | D1          |

## Organizer tasks (O1–O3)

| #    | Task as read to the participant                                                                      | Success when                                                                    | Deliverable |
| ---- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------- |
| O-T1 | "Make sure your account has a verified email."                                                       | Enrolls or confirms a verified email                                            | D1          |
| O-T2 | "You forgot your password. Get back into your account."                                              | Completes Forgot Password → reset → sign in; an older session is signed out     | D1          |
| O-T3 | "Find your tournaments for <game> with a deadline in <date range>."                                  | Uses search and combined filters, and the result contains only their own events | D2          |
| O-T4 | "Create a listed tournament with the Standard 60/30/10 payout and check the payouts before signing." | Reads the ordered payout review and it matches the SDK vector                   | D2, D3      |
| O-T5 | "Download a report for one of your tournaments as PDF and as Excel."                                 | Both files open, and counts and totals match                                    | D4          |

## Recording template (one row per participant × task)

| Participant | Task | Device | Outcome (pass / pass-with-assist / fail) | Time | Assists | Blocker | Quote / feedback | Decision (fix / defer + reason) | Retest result |
| ----------- | ---- | ------ | ---------------------------------------- | ---- | ------- | ------- | ---------------- | ------------------------------- | ------------- |

## After the sessions

1. Triage each blocker into a fix (file an issue and link it) or a justified deferral.
2. Retest each fix with the same task wording and record the result.
3. Publish anonymized results in the Month 2 evidence index (#448).
