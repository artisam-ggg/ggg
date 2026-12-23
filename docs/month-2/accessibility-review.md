# Accessibility and Desktop/Mobile Review (#448)

Run on Wed Dec 23, 2026 against a local production build of the Month 2 release
candidate. Testnet only. All data on the reviewed pages is synthetic.

## What was checked

19 pages and states across D1–D4 (listed in `apps/web/e2e-a11y/fixtures.ts`), at
three sizes: desktop (1280 px), phone (Pixel 7) and 320 px, which equals 400%
zoom on desktop.

| Check | How | WCAG 2.2 |
| ----- | --- | -------- |
| Automated A/AA rules, also with every filter panel open | axe-core 4.13.0 | A and AA rules axe can test |
| No sideways scrolling | page width measured at each size | 1.4.10 |
| Every control reached with Tab, with a visible focus indicator | real key presses, desktop and 320 px | 2.1.1, 2.4.7 |
| Each page has its own title | all pages compared | 2.4.2 |
| Join steps, settlement console, cancel confirmation, refund result | axe during real Testnet flows, desktop only | A and AA rules axe can test |

Result after the fixes: **154 passed, 0 failed**. 21 are skipped by design: the
keyboard check on the phone profile, and the title check, which runs once.

## Defects found and fixed

| # | Defect | Fix |
| - | ------ | --- |
| 1 | Most pages shared the title "GGG — Good Game Guild" | Each page names itself; a tournament page uses the tournament's name |
| 2 | In the join dialog, Tab could move to the page behind it, and closing it lost the user's place | `useModalFocus` keeps focus inside and returns it to the button that opened it. Also used for the signing and settlement overlays |
| 3 | Pressing Cancel & Refund dropped keyboard focus | Focus moves to **Go Back**, the safe choice, and returns if the organizer goes back |
| 4 | The pulsing LIVE badge faded to as low as 3.8:1 contrast | Only a dot pulses |
| 5 | Dashboard cards had invalid list markup, so prize labels and amounts were not linked for screen readers | Valid `dl` structure |
| 6 | At 320 px the dashboard, account and create pages scrolled sideways | Content wraps or shrinks |
| 7 | The payout review table could not be scrolled by keyboard on a narrow screen | Focusable, named region. Also applied to the roster and admin tables |
| 8 | QR codes contained an image with no name | The named wrapper is kept and the inner image is hidden from screen readers |
| 9 | Join form: name and contact errors were not tied to their fields, and placeholder text was too faint | `aria-invalid` and `aria-describedby` added; placeholder contrast raised |

## Limits

- Automated rules find only part of all accessibility problems. **Not done: a
  screen-reader pass** (NVDA or VoiceOver) and a check on a physical phone.
- The wallet's own windows belong to the wallet and were not reviewed.
- Not every admin page was checked, only Email notices.

## Run it again

Needs a production build of the app running on a **local throwaway database**
with migrations and the seed applied. The setup refuses any other database host.

```sh
DATABASE_URL=<local throwaway db> APP_URL=http://localhost:3100 pnpm --filter web a11y
```
