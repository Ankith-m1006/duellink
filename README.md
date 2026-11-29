# DuelLink: is your lead real?

**Two options, one link, an honest verdict.** Type a question and two options (titles, names, headlines, logos), share the link, and friends tap one, no signup. DuelLink doesn't just tell you "7 to 5". It tells you the chance the lead is real, the likely range, and about how many more votes would settle it.

Toggle Wars (WeMakeDevs x Flagsmith), **Track 01: Test Something Real**. DuelLink also runs a pre-registered A/B test on itself with Flagsmith Experimentation, and grades that experiment with the same "is the lead real?" question on a public `/lab` page.

- Live: https://duellink-six.vercel.app (live Flagsmith Cloud project, Production environment; shared Upstash store)
- Result: see **"Result"** below (read at 10:00 IST on Sun 29 Nov, because the submission window closes at 12:00; see Deviation 4 in EXPERIMENT.md)
- Experiment pre-registration: [EXPERIMENT.md](EXPERIMENT.md) (committed before any code; check the git history)
- Launch posts for recruiting creators: [docs/LAUNCH-POSTS.md](docs/LAUNCH-POSTS.md)

## The problem
Small polls lie. If 7 friends pick title A and 5 pick title B, most people ship A. But with 12 votes there is only about a 71% chance A is really preferred, and the likely share of A is anywhere from 32% to 81%. Free poll tools (StrawPoll, X polls, group-chat polls) show the count and stop there. Paid panels (PickFu) charge per response. DuelLink gives every creator a free, plain-English Bayesian verdict.

## How it works
1. **Create** (`/`): a question and two options. No account. Optional picture duels sit behind a flag that is off by default.
2. **Share** the link `/d/<id>` (copy, WhatsApp, X). Link previews come from server-rendered tags, so WhatsApp and X show the question.
3. **Vote**: one tap. Options are shown in a random order per voter. One vote per person (stable anonymous id), rate-limited per salted IP hash.
4. **After voting**: the voter sees the live split and a short verdict, plus the **experiment** (below).
5. **Verdict** (`/v/<id>`): "Is your lead real?" with the win probability, a 95% credible interval drawn against the 50% line, a plain-English verdict and "needs about N more votes to settle", next to reshare buttons.

The maths (`lib/stats.js`, no dependencies): each vote is a yes/no between the two options, flat Beta(1,1) prior, exact Beta-Binomial posterior. "Chance the lead is real" = P(true share of the leader > 50%). Settled at 95%. "Votes to settle" = the smallest number of extra votes that, at the current split, pushes that probability to 95%.

## The experiment (summary of [EXPERIMENT.md](EXPERIMENT.md))
- **Hypothesis:** voters who see a one-tap **"Your turn" card** right after voting (the same duel already filled in, so asking their own friends takes one tap) click to create their own duel more often than voters who see a plain **"Make your own duel"** link.
- **Flag:** `post_vote_cta`, multivariate from the start: `plain_link` (control) vs `your_turn_card`, 50/50.
- **Unit and exposure:** one voter, stable anonymous id. **Exposure is recorded only after an accepted vote**, never on page load, so link-preview bots cannot cause exposures or a skewed split. Creators are never exposed on their own duel.
- **Primary metric:** `create_click` per exposed voter. **Guardrail:** `duel_published` per exposed voter (must not lose).
- **Power:** MDE about 2x (10% to 20%) at 300-600 exposures. A copy-only tweak would have been undetectable, so the treatment is deliberately bold.
- **Stop:** fixed, Sun 29 Nov 2026 15:00 IST. **Decision rule:** ship only if the 95% interval for the difference is above zero and the guardrail holds; an SRM failure invalidates the test; otherwise we report **inconclusive**.
- **Rehearsal:** offline A/A (`npm run simulate -- --aa --runs 400` gave a 2.0% false "ship" rate) and a power check (10% vs 20% at 200 per arm: 82% of runs called it), then an A/B **pipeline rehearsal** in the Flagsmith Development environment (400 simulated voters, experiment 1833): Flagsmith's exposure counts matched ours exactly (203 / 197) and its engine found the planted effect (99.7% chance to win). Deviations from the plan are listed at the end of EXPERIMENT.md.

## How Flagsmith is used (every flag, and why)
Remove Flagsmith and DuelLink loses its experiment, its moderation response and its rollouts.

| Flag / feature | Type | What it does | Why it's a flag |
|---|---|---|---|
| `post_vote_cta` | **multivariate** | The experiment: `plain_link` vs `your_turn_card`. The browser SDK's `getExperimentFlag` picks the arm and records the exposure, only after a vote. | Flagsmith owns assignment, exposures and the Bayesian result. Rollout of the winner happens on the same flag. |
| `post_vote_cta_copy` | JSON remote config | The words on both arms (heading, button, link text). | The variant is data, not code. Locked while the experiment runs. |
| `image_duels` | boolean + JSON, **staged rollout** | Picture duels. Off by default, then 0 → 10 → 50% of creators through the `image_duels_rollout` segment (percentage split). Checked server-side for the creator's identity. | Pictures carry moderation risk, so they reach a slice of users first. |
| `kill_switch` | boolean + JSON | Abuse response: stops new duels and/or images instantly, **without a redeploy**. Voting keeps working. Toggled from `/lab` (passcode + name, audit-logged) via the Admin API. | When a spam wave hits, you need an off switch, not a deploy. |
| trait `source` | identity trait + segments `sim_traffic`, `qa_traffic` | Every identity is tagged `real`, `qa` (our own devices, `?qa=1`) or `sim` (scripts). | Simulated traffic runs only in the **Development** environment; real traffic in **Production**; QA is visible and excluded from the real analysis. |
| Experimentation | metrics `create_click`, `duel_published`; experiment on `post_vote_cta` | `trackEvent` with the same identity at the moment of the action; warehouse enabled per environment. | Flagsmith's own engine produces lift, credible interval and win probability. |
| Admin API | results + feature states + audit | `/lab` reads the experiment results (refreshed at most every 5 min) and shows an **"Inconclusive" banner when the interval crosses zero**. The **human-approved rollout** button (passcode + name) sets `post_vote_cta` to 100% for the winner and logs who and when. | Nothing ships automatically; a person approves, and the audit log proves it. |

Code: browser SDK in `public/js/app.js` (vendored `@flagsmith/flagsmith@12.6.0`, events enabled); server flags, Admin API, results and rollout in `lib/flagsmith.js`; exposure/conversion mirror and SRM in `lib/experiment.js`; decision rule in `lib/decision.js`.

### `/lab` (public)
Shows: both arms, the create_click difference with its 95% interval against zero, win probability, the guardrail, an **even-split (SRM) chi-square check**, traffic by source (real / qa / sim), concentration (one duel providing too many exposures), integrity warnings (conversions from unexposed ids, variant changes), Flagsmith's own results when connected (otherwise the local event copy, clearly labelled as the fallback), the pre-registered decision rule, flag controls, the rollout button and the audit log. The decision label stays "locked" until the stop time.

## Setup (for a stranger)
Needs Node 18+.
```bash
git clone https://github.com/Ankith-m1006/duellink && cd duellink
npm install
npm test           # 15 tests: id stability, vote rules, Bayesian maths, SRM, decision rule, filter, kill switch
npm run dev        # http://localhost:3000  (prints "flags: MOCK, store: memory" without keys)
```
**Expected result with no keys (mock mode):** create a duel at `/`, open the `/d/<id>` link in a private window (a second identity), vote, and you see the split plus either the plain link or the "Your turn" card. `/v/<id>` shows the verdict; `/lab` shows the experiment with "Store: in-memory" and "Flagsmith results: not connected". Then try the rehearsals:
```bash
npm run simulate -- --aa --runs 400                              # offline A/A: false-ship rate of the decision rule
npm run simulate -- --power --runs 300 --per-arm 200 --p-a 0.10 --p-b 0.20
npm run simulate -- --voters 300 --url http://localhost:3000     # sim traffic through the API (tagged sim)
```

**Live mode:** copy `.env.example` to `.env` and fill in (names only here; never commit values):
`FLAGSMITH_CLIENT_KEY`, `FLAGSMITH_SERVER_KEY`, `FLAGSMITH_ADMIN_API_KEY`, `FLAGSMITH_PROJECT_ID`, `FLAGSMITH_EXPERIMENT_ID`, `ADMIN_PASSCODE`, `ID_SALT`, and for Vercel `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL`/`KV_REST_API_TOKEN` from the Vercel Marketplace Upstash integration). `ALLOW_SIM_TRAFFIC=1` only for the Development environment.

### Flagsmith setup
1. Create a project, then `npm run setup:flagsmith` (creates the 4 features and 3 segments; idempotent).
2. In each environment (Development and Production): Environment settings > Warehouse > enable, then send one test event (first events can take hours).
3. On `image_duels`: segment override `image_duels_rollout` = on (raise its percentage to roll out).
4. Experiments: metrics `create_click` and `duel_published` (occurrence, direction up). Experiment on `post_vote_cta`, 100% of identities, 50/50, primary `create_click`. Start. Put its id in `FLAGSMITH_EXPERIMENT_ID`.
5. Development: `npm run simulate -- --voters 300 --url <dev server> --aa --flagsmith` (pipeline A/A). Production: real voters only.

## Abuse and privacy
- One vote per identity per duel (HttpOnly first-party cookie, mirrored in localStorage). Rate limits per identity and per salted IP hash; raw IPs are never stored. Per-duel cap.
- Word filter with letter-swap handling, plus no links, emails or phone numbers in duels. The `kill_switch` flag is the real response to an abuse spike.
- No accounts, no ads, no third-party scripts or fonts.

## Result (real traffic only, read Sun 29 Nov 2026, 10:00 IST)

**Inconclusive and underpowered. `plain_link` stays the default. Nothing was rolled out.**

| | A · plain link | B · "Your turn" card |
|---|---|---|
| Exposed real voters | 3 | 3 |
| `create_click` | 0 (0%) | 0 (0%) |
| `duel_published` (guardrail) | 0 (0%) | 0 (0%) |

- create_click difference: +0.0 pts, 95% credible interval about -47 to +47 pts, so the interval crosses zero. P(B > A) = 0.51.
- Sample-ratio check: 3 vs 3, p = 1.0, no SRM.
- 6 exposed real voters against a planned minimum of 300, so the rule labels this **underpowered**. With these numbers the honest answer is "we don't know yet", and that is what /lab says.
- Flagsmith's own results for experiment 1473 count 1 control and 2 variation identities and no inference (it needs 50 identities and 5 conversions per arm). Our local copy counts 3 and 3; the gap is small numbers plus identities Flagsmith had not yet processed, and neither number changes the call.
- What it would take: at a 10% base rate, about 200 exposed voters per arm to detect a 2x effect with about 89% power (EXPERIMENT.md, section 6).
- The pipeline itself was proven separately in the disclosed Development rehearsal (400 simulated voters, Flagsmith found the planted effect at 99.7%). Simulated traffic is not part of this result.

## Honest limits
- Without Flagsmith keys the app runs in **mock mode** (the server plays Flagsmith with a stable 50/50 hash), and without Upstash the store is in memory per server instance. The live deployment has both connected.
- Clearing cookies and storage creates a new identity. Rate limits make vote stuffing slow, not impossible.
- Flagsmith experimentation is beta. Our variation option has no key, so the results API reports it as `""` and the dashboard shows "Variant_1 · collecting data" even when the API has inference; `/lab` reads the API. The guardrail metric is computed from our local copy for the Production experiment (not linked there in Flagsmith). Flagsmith's audit-log endpoint returned HTTP 500 on 29 Nov; `/lab` falls back to our own log.
- Real traffic is the hard part. Plan: 300 exposed voters (stretch 600) from 15-25 recruited creators. If we fall short, the result is reported as underpowered.
- Simulated traffic is always tagged `source=sim`, runs only against Development, and is never counted in the real result.

## AI-use disclosure
Built with an AI coding assistant (Claude) for code, tests and docs, directed and reviewed by me (Ankith). The experiment design, decision rule and every number in EXPERIMENT.md were chosen before the experiment code was written and are mine to defend. I can explain any line of this repo.

## License
MIT. Fonts: Bricolage Grotesque and Instrument Sans (SIL Open Font License).
