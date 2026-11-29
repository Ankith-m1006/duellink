# DuelLink experiment: pre-registration

Written and committed on Thu 26 Nov 2026, ~20:05 IST, **before any experiment code exists**. The git timestamp of this file is the proof. Any later change to this file is a deviation and is listed in the "Deviations" section at the bottom with a reason; the numbers below are not edited after data arrives.

## 1. Context
DuelLink turns "which of these two?" into one link. A creator types a question and two options, shares the link, friends tap one option (no signup), and the creator gets an honest verdict: "Is your lead real?" (Bayesian win probability, credible interval, and how many more votes would settle it).

Growth only works if voters become creators. The moment right after a vote is the one place a voter is warm, so that is where the experiment lives.

## 2. Hypothesis
> Voters who, right after voting, see a one-tap **"Your turn" card** (a create form already filled in with a ready-made duel, so creating takes one tap) click to create their own duel more often than voters who see a plain **"Make your own duel"** text link.

- Direction: one-sided expectation (variant higher), but the analysis is two-sided: if control wins, we say so.
- We are testing a bold treatment on purpose. Copy-only tweaks move clicks 5-30% relative, which this traffic cannot detect (see section 6). The "Your turn" card aims at about 2x.

## 3. Flag and variants
- Flag: **`post_vote_cta`**, type **multivariate from the start** (never converted mid-test).
- Control value: **`plain_link`**: a single text link "Make your own duel" under the results.
- Variation value: **`your_turn_card`**: an inline card "Your turn: what are you stuck choosing?" with the title and both options pre-filled (from a short list of ready-made prompts, editable) and one button "Publish my duel".
- Weights: **50 / 50**, set by the Flagsmith experiment (100% of identified voters enrolled).
- The copy for both arms is remote config in a separate JSON flag, **`post_vote_cta_copy`**, so the variant is data, not code. Its value is locked when the experiment starts.

## 4. Unit, identity and exposure
- Unit: one **voter**, identified by a stable anonymous id (`dl_...`) kept in a first-party cookie (1 year) and mirrored to localStorage. The same id is used for `identify`, for the exposure and for every conversion event.
- **Exposure is recorded only AFTER a vote.** `getExperimentFlag('post_vote_cta')` is called only after the server has accepted a vote. It is never called on page load, so link-preview crawlers (WhatsApp, X, Slack) and people who open a duel without voting are never exposed. This prevents crawler sample-ratio mismatch and one-sided exposures.
- Creators voting on their own duel are not exposed (they already create).
- One assignment per id: the first variant an id is exposed to is kept; a later, different report for the same id is ignored and counted as an integrity warning on /lab.

## 5. Metrics
- **Primary: `create_click` per exposed voter** (occurrence, direction up). Fired at the moment of the tap: control = tapping "Make your own duel"; variant = tapping "Publish my duel" or "Edit first" on the card. Counted once per identity.
- **Guardrail: `duel_published` per exposed voter** (occurrence, direction up, must not lose). Fired when the server accepts a new duel from an exposed voter. This catches a variant that gets curious clicks but fewer real duels (for example, people publishing nothing, or the prefill feeling spammy).
  - We do NOT use "published per click" as the guardrail: it is a ratio on only 10-30 clicks and cannot be read statistically.
- Descriptive only (not in the decision): votes per duel, reshare clicks on the verdict page, time from vote to click.

## 6. Minimum detectable effect and power
Our own Beta-Binomial simulation (Beta(1,1) priors, call made if P(B > A) >= 0.95, single look at the stop time, 2,000 simulated experiments per cell). Each cell is the chance the experiment makes a call when the true effect is the one in the column header:

| exposures per arm | 5%→7.5% | 5%→10% | 8%→12% | 10%→15% | 10%→20% | 15%→25% |
|---|---|---|---|---|---|---|
| 150 (300 total) | 22% | 49% | 31% | 36% | 77% | 69% |
| 200 (400 total) | 26% | 61% | 38% | 46% | 89% | 81% |
| 300 (600 total) | 34% | 75% | 50% | 59% | 96% | 93% |
| 500 (1,000 total) | 50% | 92% | 68% | 78% | 100% | 99% |

- **Minimum detectable effect (about 80% power):** about **+10 percentage points from a 10% base (10% → 20%, 2x)** at 400 total exposures; at 300 total, power for 2x is 77%. A 1.5x effect (10% → 15%) has only 36-59% power in our traffic range.
- **What we expect to happen:** if the true effect is smaller than 2x, the most likely outcome is "the interval spans zero". We will then report **inconclusive**, not a winner.
- Flagsmith shows "Collecting data" until each variation has at least 50 identities and at least 5 conversions. At a 5-10% create rate that is about 50-100 voters per arm before any Flagsmith number appears.

## 7. Sample size and stop time
- **Target: 300-600 exposed real voters** (plan for 300, stretch 600) in the Production environment.
- **Fixed stop time: Sun 29 Nov 2026, 15:00 IST.** We stop at the stop time, whatever the count. We do not stop early because a number looks good, and we do not extend because it looks bad. /lab shows live numbers, but the decision label stays "Collecting, decision locked until stop time" until then.
- If fewer than 300 real voters are exposed by the stop time, the result is reported as **underpowered** next to whatever the interval says.

## 8. Decision rule (applied once, at the stop time)
Computed on **real traffic only** (trait `source=real`), from Flagsmith's own results when available; our local event copy is the fallback and is labelled as such.

1. **Validity first.** Sample-ratio check: chi-square test of exposures per arm against the planned 50/50. If p < 0.01 the result is **invalid (SRM)** and we report that instead of a winner.
2. **Ship `your_turn_card`** only if BOTH:
   - the 95% credible interval of the difference in `create_click` rate (variant - control) **excludes zero on the positive side**, AND
   - the guardrail is **not worse**: the probability that the variant has a lower `duel_published` rate than control is below 80%.
3. **Keep `plain_link`** if the 95% interval for `create_click` lies entirely below zero, or if the variant wins on clicks but fails the guardrail (we say both facts).
4. **Otherwise: inconclusive.** Report the interval, the win probability as a degree of belief, and the extra traffic that would be needed. Keep control as the default.
5. **Rollout is human-approved.** Even when the rule says "ship", a person types the admin passcode and their name on /lab; the app then sets `post_vote_cta` to 100% for the winner via the Flagsmith Admin API and logs who and when. Nothing rolls out automatically.

## 9. Traffic tagging and environments
- Every identity gets the trait **`source`**: `real` (default), `qa` (anyone who opened a link with `?qa=1`; the cookie keeps it, used on Ankith's own devices), or `sim` (scripts only).
- **Development environment:** simulated traffic and rehearsals only (`source=sim`).
- **Production environment:** real visitors. QA identities are tagged and excluded from our real-only analysis; their count is shown on /lab so any contamination of Flagsmith's own numbers is visible.
- Simulated traffic is **always disclosed** (README, /lab label, video) and never mixed into the real result.

## 10. A/A rehearsal plan (Development, before real traffic counts)
1. **Offline A/A:** `node scripts/simulate.mjs --aa --runs 500` simulates many A/A experiments (same true create rate in both arms) and reports how often the decision rule wrongly says "ship" (expect about 2.5% or less) and how often the SRM check fires (expect about 1%).
2. **Pipeline A/A in Flagsmith Development:** 300 simulated voters (`source=sim`) with the same true create rate in both arms, sent through the real SDK path. Pass = even split (no SRM), Flagsmith reports an interval spanning zero, exposures and events line up with our local copy.
3. **A/B rehearsal:** the same pipeline with an assumed 10% → 20% effect, to check the rule detects a real 2x most of the time.
4. Only then is the Production experiment started for real voters.

## 11. What would make us distrust the result
- SRM (rule 1), exposures without votes, conversions from ids that were never exposed (dropped and counted), a single duel providing more than 30% of exposures (reported), heavy QA share.

## Deviations
Written Sun 29 Nov 2026, ~08:00 IST, before the stop time. The numbers above are unchanged.

1. **Rehearsal order (section 10).** The Production experiment (Flagsmith id 1473) was started on Fri 27 Nov before the pipeline rehearsal ran. The A/B rehearsal (section 10, step 3) ran on Sun 29 Nov in the **Development** environment, as its own Flagsmith experiment ("REHEARSAL (simulated)", id 1833): 400 simulated voters, all tagged `source=sim`, assumed effect 10% → 20%, sent through the real SDK path by `scripts/simulate.mjs --flagsmith` against a local server with an in-memory store. Nothing reached Production or the shared store. The offline A/A (step 1) ran on 26 Nov; the pipeline A/A (step 2) was not run.
   Rehearsal outcome: Flagsmith counted 203 control / 197 variation exposures, exactly matching our local copy (SRM p = 0.76). Flagsmith's own inference on `create_click`: chance to win 99.7%, relative lift +298% (interval +86% to +511%); on `duel_published`: 97.7%. The planted effect was detected. The observed variant rate (29%) came out above the planted 20%; this is one simulated run and is not a result.
2. **Guardrail in Flagsmith.** In the Production experiment only `create_click` is attached as a Flagsmith metric; the guardrail `duel_published` exists as a Flagsmith metric but was not linked to experiment 1473. The guardrail in the decision is computed from our local event copy (labelled on /lab). The Development rehearsal has both metrics attached.
3. **Variant label.** The multivariate option `your_turn_card` has no key in Flagsmith, so the results API reports it under the key `""` and the Flagsmith dashboard shows it as "Variant_1" with "collecting data" even when the API returns inference. /lab reads the API and labels `""` as B · "Your turn".
4. **Read time (section 7).** The hackathon submission window closes at 12:00 IST on Sun 29 Nov, before the planned 15:00 stop. The real result was therefore read at **10:00 IST** and submitted then. This is not an early stop because a number looked good: at 6 exposed voters with 0 conversions in both arms the call is inconclusive and underpowered either way. The experiment in Flagsmith keeps running until 15:00 and /lab keeps its lock until then; if anything changes after submission, it will be added here, not edited above.
