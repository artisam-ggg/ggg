# User Testing Guide: Week 1 + Week 2

Test what shipped in Month 2, Weeks 1–2. Follow the numbers ①②③ on each
screenshot. Answer the feedback questions after each part.

> Testnet only. No real money. Screenshots use demo data.

## Before you start

| You need | Where |
| --- | --- |
| App | https://beta.app.ggg.quest |
| Varial wallet, set to **Testnet** | Browser extension |
| Testnet XLM | Friendbot: `https://friendbot.stellar.org/?addr=<your G… address>` |
| A Gmail inbox you can open | Gmail |
| Time | ~45 min |

**Rating scale:** 1 = very hard / confusing · 5 = very easy / clear.

---

# Week 1: Sign-up and account access

## Part 1: Create an organizer account

1. Open **Register**.
2. Fill ① username, ② password (10+ characters), ③ Gmail.
3. Click ④ **Send verification code**.

![Register form](./user-testing/w1-01-register.png)

4. Check Gmail (and spam). Type the 6-digit code in ③, click ④ **Verify code**.
5. ① **Resend** is locked for 60 seconds. Wait, then try it once.

![Code sent](./user-testing/w1-02-register-code.png)

6. See ① **Gmail address verified**, then click ② **Create account**.

![Verified](./user-testing/w1-03-register-verified.png)

**Expect:** the code arrives within 1 minute. Account created, you land on Tournaments.

> **Feedback · Part 1**
> 1. Did the code arrive? How long did it take? ____
> 2. Ease of sign-up (1–5): ____
> 3. Was anything unclear? ____

## Part 2: Account email

1. Go to **Account**. Your email shows ① **verified**. ② **Change email** is available.

![Account verified](./user-testing/w1-04-account-verified.png)

2. *(Older accounts only)* A banner asks you to ① add a Gmail. Click ② **Add email**.

![Enrollment banner](./user-testing/w1-05-enroll-prompt.png)

3. Enter ① Gmail, click ② **Send verification code**, then verify as in Part 1.

![Add email on Account](./user-testing/w1-06-enroll-account.png)

**Expect:** after verifying, the email shows "verified".

> **Feedback · Part 2**
> 1. Was it clear why you need a verified email? (Yes / No) ____
> 2. Ease (1–5): ____

## Part 3: Forgot and reset password

1. Sign out. Click **Forgot password?** on Sign in.
2. Type ① your username or Gmail, click ② **Send reset link**.

![Forgot password](./user-testing/w1-07-forgot.png)

3. You see ① the same message whether or not the account exists (privacy, by design).

![Reset link sent](./user-testing/w1-08-forgot-sent.png)

4. Open the email link. Enter ① new password, ② confirm, click ③ **Reset password**.

![Choose a new password](./user-testing/w1-09-reset.png)

5. Sign in with the **new** password.
6. Try the same reset link again. **Expect:** rejected (single use, 30-minute expiry).
7. If you were signed in on another browser, **expect** it to be signed out.

> **Feedback · Part 3**
> 1. Did the reset email arrive? (Yes / No) ____
> 2. Ease (1–5): ____
> 3. Did the reused link fail as expected? (Yes / No) ____

## Part 4: Testnet readiness check

1. Go to **Tournaments → New tournament**. Scroll to **Review and deploy**.
2. Read ① the summary and ③ the four checks: Wallet, Network, Testnet XLM, Stellar RPC.
3. Fix what is flagged (unlock Varial, switch to Testnet, get Friendbot XLM). Click ② **Re-check**.
4. Click ④ **Connect wallet**.

![Testnet readiness](./user-testing/w1-10-readiness.png)

**Expect:** all four checks turn OK. The check never asks you to sign or pay.

> **Feedback · Part 4**
> 1. Did each message tell you how to fix the problem? (Yes / No) ____
> 2. Clarity (1–5): ____

## Part 5: Join as a player (no app account)

1. Open a tournament link from the organizer. Click **Join**.
2. Enter name and Gmail. Verify the Gmail with the 6-digit code (same box as Part 1, step 4).
3. The same readiness check as Part 4 appears. Fix anything flagged.
4. Approve the join in Varial.

**Expect:** no account needed. You appear in **Participants** after confirmation.
Changing the email, wallet or tournament after verifying forces a new code.

> **Feedback · Part 5**
> 1. Did you join without creating an account? (Yes / No) ____
> 2. Ease (1–5): ____
> 3. Anything confusing about email + wallet together? ____

---

# Week 2: Organizer dashboard and payout review

Sign in as an organizer with **at least 3 tournaments**.

## Part 6: Search and filters

1. On **Tournaments**, use ① search (name, game or ID), ② status, ③ game,
   ④ currency, ⑤ deadline range, ⑥ prize range. Click ⑦ **Apply**.

![Dashboard filters](./user-testing/w2-01-dashboard-filters.png)

2. Search part of a name, e.g. ① "Spike". **Expect:** ② only matching tournaments.

![Search result](./user-testing/w2-02-dashboard-search-result.png)

> **Feedback · Part 6**
> 1. Did results match your filters? (Yes / No) ____
> 2. Ease (1–5): ____
> 3. A filter you missed? ____

## Part 7: Sorting and pages

1. Pick ① **Sort by**, set ② **Per page** to 10, click ③ **Apply**.

![Sort and page size](./user-testing/w2-03-dashboard-sort.png)

2. Scroll down, click ① **Next page**.

![Next page](./user-testing/w2-04-dashboard-next-page.png)

3. Click ① **First page** to go back.

![First page](./user-testing/w2-05-dashboard-page-2.png)

**Expect:** no tournament repeats or goes missing between pages. Sort and filters stay.

> **Feedback · Part 7**
> 1. Any repeated or missing tournament? (Yes / No) ____
> 2. Ease (1–5): ____

## Part 8: Clear, reset, empty and error states

1. Set filters and a sort. Click ① **Clear filters**. **Expect:** filters gone, sort and page size kept.
2. Click ② **Reset to defaults**. **Expect:** everything back to default.

![Clear vs Reset](./user-testing/w2-06-dashboard-reset.png)

3. Search nonsense, e.g. "zzz". **Expect:** ① "No tournaments match your filters" plus a link to clear them.

![Empty state](./user-testing/w2-07-dashboard-empty.png)

4. Edit the page URL to `?sort=bogus`. **Expect:** ① "These filters can't be applied" with recovery links.

![Invalid filters](./user-testing/w2-08-dashboard-invalid.png)

> **Feedback · Part 8**
> 1. Was the difference between Clear and Reset clear? (Yes / No) ____
> 2. Did the empty/error screens help you recover? (1–5): ____

## Part 9: Owner-only check (two testers)

1. Tester B shares a tournament **ID** (from the tournament page).
2. Tester A pastes it into ① search, clicks **Apply**.

![Other organizer's ID](./user-testing/w2-09-dashboard-owner-only.png)

**Expect:** ② no results. You only ever see your own tournaments.

> **Feedback · Part 9**
> 1. Did you see any tournament that isn't yours? (Yes / No) ____

## Part 10: Payout presets

1. **New tournament → Prize Split**. In ① the preset row click **Standard 60/30/10**.
2. Check ② "Selected payout", ③ ranks 60 / 30 / 10, ④ `6000 / 3000 / 1000 bps`.

![Standard preset](./user-testing/w2-10-preset-standard.png)

3. Click ① **Winner takes all**. **Expect:** one rank, ② `10000 bps`.

![Winner takes all](./user-testing/w2-11-preset-winner.png)

4. Click ① **Custom**. Change ② 3rd to `9.99`. **Expect:** ③ "Split must sum to 100" and Deploy disabled.
   Set it back to `10`.

![Custom validation](./user-testing/w2-12-custom-error.png)

5. Try **Add payout rank** up to 10 ranks. **Expect:** it stops at 10.

> **Feedback · Part 10**
> 1. Was it clear which preset was selected? (Yes / No) ____
> 2. Ease (1–5): ____
> 3. Would you use Standard 60/30/10? (Yes / No / Why) ____

## Part 11: Draft restore

1. Type ③ a tournament name and pick a preset. Reload the page.
2. **Expect:** ① "Draft restored" and your values are back. Wallets are never saved.
3. Click ② **Clear Draft**. **Expect:** form back to default.

![Draft restored](./user-testing/w2-13-draft-restored.png)

> **Feedback · Part 11**
> 1. Did your draft come back correctly? (Yes / No) ____

## Part 12: Payout review before signing

1. Set organizer prize `100`, entry fee `1`, max participants `16`, preset **Standard 60/30/10**.
2. In **Review and deploy**, check:
   - ① `distribution_bps: [6000, 3000, 1000]`: exactly what you sign
   - ② ranks in order, with % and BPS
   - ③ **At deployment**: 60 / 30 / 10 XLM
   - ④ **When full (16)**: 69.6 / 34.8 / 11.6 XLM
   - ⑤ **Deploy** is below the review
3. *(Optional)* Fill the rest, connect Varial, deploy. Compare the review with the Varial prompt.

![Payout review](./user-testing/w2-14-payout-review.png)

**Expect:** amounts are exact (7 decimals). Rank 1 gets any leftover stroop.

> **Feedback · Part 12**
> 1. Did the review match what you expected to pay out? (Yes / No) ____
> 2. Clarity (1–5): ____
> 3. Anything missing before you'd sign? ____

> **Note:** Week 2 also added lifecycle notices in the background. Nothing to test yet;
> the emails arrive in Week 4.

---

## Final feedback

1. Overall ease, Weeks 1–2 (1–5): ____
2. The most confusing step: ____
3. One thing to fix first: ____
4. Device / browser used: ____

Send answers to the sprint lead. Redact emails and wallet addresses in screenshots.
