# Month 2 Structured Validation — Results

**Status on Dec 26, 2026: six testers have used the live Testnet site and recorded
it** ([Tester sessions](#tester-sessions)). They followed the weekly testing guides,
not the [predeclared script](./validation-task-script.md). The P1–O3 tables stay
empty: fill them only from sessions that use the script, unchanged.

This record shows Testnet usability, not user growth. Use the IDs T1–T6 for the
tester sessions, and P1–P3 and O1–O3 for the script. Never
write a name, email or wallet address here. Testnet transaction hashes are allowed.

## Tester sessions

Six testers used the live Testnet site between Dec 11 and Dec 24, 2026. Two tested
each part of the month, following that week's testing guide. All six agreed to
share their recordings, which are unedited.

**Roles:** the builder confirmed on Dec 26, 2026 that all six were first-time players
and also acted as organizers.

| Tester | Weeks | Deliverables | Date | Device | Ease of use | Feedback, summarized | Recording |
| ------ | ----- | ------------ | ---- | ------ | ----------- | -------------------- | --------- |
| T1 | 1–2 | D1, D2 | Dec 12 | Laptop | 4 / 5 | Deploying the contract sometimes failed, even after the transaction was accepted. Connecting a wallet as an organizer was buggy | [video, 51 min](https://www.loom.com/share/9bf455b3399f4697a3503e40857d5789) |
| T2 | 1–2 | D1, D2 | Dec 11 | Laptop | 5 / 5 | Joining was confusing because nothing said to log out first. With a Gmail that was already used, the registration error asked for a different username | [video](https://drive.google.com/file/d/1CVb17eGzZvxaNEmf36Hgk-NPnk7uB3dW/view) |
| T3 | 3 | D3 | Dec 17 | Laptop | 4 / 5 | Answered that error messages were not clear, but that nothing was confusing. Would improve the contents of the PDF report first | [9 videos, by guide part](https://www.loom.com/share/folder/5ae1bb38279d48eaaed98a6dba535758) |
| T4 | 3 | D3 | Dec 19 | Laptop | 3 / 5 | Varial was buggy, so joining felt slow; rated wallet setup 2 / 5. Got a verification email although already verified | [video 1, 9 min](https://www.loom.com/share/42b10ddd9df24b37b649dd11fa6fc846) · [video 2, 7 min](https://www.loom.com/share/ca433eb7369f48e38735e17d57b9ff8e) |
| T5 | 4 | D4 | Dec 24 | Windows computer | 5 / 5 | Emails were clear and useful. Varial sometimes could not be reached, which led to repeated email verification. The first page of the PDF was hard to read. Missing from the reports: analytics. Would improve the user interface first | [video](https://drive.google.com/file/d/1ZdR2ANCSq8HUha49f3q52qZ4ty2GCleA/view) |
| T6 | 4 | D4 | Dec 24 | Windows computer | 5 / 5 | Everything worked and nothing was missing from the reports. The results email should highlight that you won. Emails could arrive a little faster | [14 videos](https://www.loom.com/share/folder/641732d311804216a77780aec7b41765) |

### Decisions and retests

| Reported | Decision | Change | Retest |
| -------- | -------- | ------ | ------ |
| T2, Dec 11: an already-used Gmail gave an error about the username | Fixed, Dec 16 | #469: the message now says the Gmail is already used | T3 (Dec 17) and T4 (Dec 19) checked this step. Both answered that each message told them what to fix |
| T3, Dec 17: contents of the PDF report | Fixed, Dec 22 | #478: event and escrow details, results, funding, payouts, refunds and transaction references | Dec 24. T6: nothing missing. T5: found the first page hard to read and wanted analytics |
| T1, Dec 12: deploying the contract sometimes failed, even after the transaction was accepted | No code change (Dec 26). The builder's assessment: the guide's steps were not followed properly | None | Not retested with T1. Standard, Winner takes all and Custom contracts were deployed and settled on the same site on Dec 26 ([D2 §5](./d2-evidence.md#5-testnet-references-438)) |
| T1, Dec 12 and T4, Dec 19: problems connecting or setting up the Varial wallet | No code change (Dec 26). The builder's assessment: the guide's steps were not followed properly | None | Not retested with T1 or T4. T3 rated the wallet setup 5 / 5 on Dec 17 |

Decisions on the other feedback are not recorded yet.

## Script sessions

| Participant | Date | Device (at least one phone and one desktop per group) | Eligibility confirmed (first-time player / organizer) | App revision |
| ----------- | ---- | ------ | --------------------- | ------------ |
| P1 |  |  |  |  |
| P2 |  |  |  |  |
| P3 |  |  |  |  |
| O1 |  |  |  |  |
| O2 |  |  |  |  |
| O3 |  |  |  |  |

At least one organizer must start with no verified email.

## Script results

Outcome is pass, pass-with-assist or fail.

| Participant | Task | Device | Outcome | Time | Assists | Blocker | Quote / feedback | Decision (fix / defer + reason) | Retest result |
| ----------- | ---- | ------ | ------- | ---- | ------- | ------- | ---------------- | ------------------------------- | ------------- |
| P1 | P-T1 |  | Not run |  |  |  |  |  |  |
| P1 | P-T2 |  | Not run |  |  |  |  |  |  |
| P1 | P-T3 |  | Not run |  |  |  |  |  |  |
| P1 | P-T4 |  | Not run |  |  |  |  |  |  |
| P1 | P-T5 |  | Not run |  |  |  |  |  |  |
| P2 | P-T1 |  | Not run |  |  |  |  |  |  |
| P2 | P-T2 |  | Not run |  |  |  |  |  |  |
| P2 | P-T3 |  | Not run |  |  |  |  |  |  |
| P2 | P-T4 |  | Not run |  |  |  |  |  |  |
| P2 | P-T5 |  | Not run |  |  |  |  |  |  |
| P3 | P-T1 |  | Not run |  |  |  |  |  |  |
| P3 | P-T2 |  | Not run |  |  |  |  |  |  |
| P3 | P-T3 |  | Not run |  |  |  |  |  |  |
| P3 | P-T4 |  | Not run |  |  |  |  |  |  |
| P3 | P-T5 |  | Not run |  |  |  |  |  |  |
| O1 | O-T1 |  | Not run |  |  |  |  |  |  |
| O1 | O-T2 |  | Not run |  |  |  |  |  |  |
| O1 | O-T3 |  | Not run |  |  |  |  |  |  |
| O1 | O-T4 |  | Not run |  |  |  |  |  |  |
| O1 | O-T5 |  | Not run |  |  |  |  |  |  |
| O2 | O-T1 |  | Not run |  |  |  |  |  |  |
| O2 | O-T2 |  | Not run |  |  |  |  |  |  |
| O2 | O-T3 |  | Not run |  |  |  |  |  |  |
| O2 | O-T4 |  | Not run |  |  |  |  |  |  |
| O2 | O-T5 |  | Not run |  |  |  |  |  |  |
| O3 | O-T1 |  | Not run |  |  |  |  |  |  |
| O3 | O-T2 |  | Not run |  |  |  |  |  |  |
| O3 | O-T3 |  | Not run |  |  |  |  |  |  |
| O3 | O-T4 |  | Not run |  |  |  |  |  |  |
| O3 | O-T5 |  | Not run |  |  |  |  |  |  |

## Deviations from the script

The six tester sessions used the weekly testing guides instead of this script. So
task outcomes, times and assists were not measured.
