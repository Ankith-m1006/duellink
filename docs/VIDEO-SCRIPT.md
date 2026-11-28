# DuelLink demo video: shot list (2:30 target, 3:00 max)

Record Sat 28 Nov, 18:00-19:00 IST, before the GfG session at 20:00.
Say the lines in your own words. The structure and the timings matter more than the exact wording.
Open every link with `?qa=1` on your own devices so your clicks are tagged `qa` and kept out of the real result.

Setup: laptop with OBS or the Windows Game Bar (Win+Alt+R), browser at 1280 px wide.
Phone: Android screen recorder. Tabs to have open:
1. https://duellink-six.vercel.app/?qa=1
2. A duel of yours: /d/<id>?qa=1
3. https://duellink-six.vercel.app/lab
4. Flagsmith: the DuelLink project > Production > Features (`post_vote_cta`)
5. Flagsmith: the Experiments page (experiment 1473, metrics, warehouse)

---

## 0:00-0:15 Problem (15 s)
Screen: a WhatsApp group with "which one should I pick?" and five scattered replies.
Say: "Every day people ask their friends to help them choose. The replies get lost in the chat, and three votes against two tells you nothing."

## 0:15-1:05 Product (50 s)
1. **Create** (tab 1): type a question and two options, publish, and copy the link. (10 s)
2. **Vote** on the phone: open the link, tap one option, no signup. (10 s)
3. **Verdict** (tab 2, creator view): show "Is your lead real?" with the win probability, the interval, and "needs N more votes". Say: "It doesn't just count votes. It tells you whether your lead is real or just noise." (15 s)
4. **The growth question:** right after a vote, voters see one of two versions. (15 s)
   - Control: a plain "Make your own duel" link.
   - Variant: a "Your turn" card with the duel already filled in.
   Show both. Use two QA identities, or switch the flag override in Flagsmith for your QA identity.

## 1:05-2:15 Flagsmith section (70 s), the most important part
1. **Flag** (tab 4): `post_vote_cta` is multivariate from day one, 50/50, with control `plain_link` and variant `your_turn_card`. The copy lives in the `post_vote_cta_copy` JSON flag, so the variant is data, not code. (15 s)
2. **Exposure is honest:** "`getExperimentFlag` is called only after the server accepts a vote. Link-preview bots and people who only look are never exposed. One stable anonymous ID per voter is used for identify, the exposure and every event." (15 s)
3. **Experiment** (tab 5): experiment 1473 with primary metric `create_click`, guardrail `duel_published`, and the warehouse connected. Show the pre-registration: EXPERIMENT.md was committed before any code (show the git commit time on GitHub). (20 s)
4. **/lab** (tab 3): Flagsmith's own results next to our local copy. Show the interval on the difference, the sample-ratio check (chi-square), the source split (real / qa / sim), and "decision locked until Sun 15:00". (20 s)

## 2:15-2:40 Honest result + close (25 s)
- If the stop time hasn't passed when you record: "The experiment stops at a fixed time, Sunday 15:00, whatever the numbers say. We don't peek and stop early."
- Disclose: "Simulated traffic was used only in Development for an A/A rehearsal. It is tagged and never mixed into the real result."
- Human approval: show the /lab rollout box (passcode + your name). Say: "Even when the rule says ship, a person approves the rollout. Then the app sets the flag to 100% through the Flagsmith Admin API."
- Close: "DuelLink: one link, an honest verdict, and an A/B test that's run properly."

**Sunday after 15:00:** record a 10-second insert of the final /lab verdict (likely "Inconclusive / underpowered", which is fine and honest) and drop it in at 2:15. Ten seconds is enough.

## Don'ts
- Don't stop the experiment early, and don't touch the weights.
- Don't show `.env`, the keys, the admin passcode or the Flagsmith API keys page. Blur the Vercel env page if it appears.
- Don't record in the last hour before the deadline.
