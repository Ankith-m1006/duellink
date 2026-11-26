# RESUME (handoff for Codex / next session)

Project: DuelLink, Toggle Wars (WeMakeDevs x Flagsmith), TRACK 01 "Test Something Real". Deadline Sun 29 Nov 2026 20:00 IST (feature freeze 17:00, submit by 19:00; record video Sat 28 Nov).
Plan + why: ../DUELLINK-TEARDOWN.md (5 mandatory changes), ../T1-RESEARCH.md, ../RULES.md. Pre-registration: EXPERIMENT.md (commit a01f980, before any code; never edit its numbers, add Deviations only).
Repo: github.com/Ankith-m1006/duellink (PRIVATE until submission). Commit as global git identity (Ankith-m1006), plain messages, no AI/co-author lines.
Live (MOCK mode): https://duellink-six.vercel.app (/, /d/<id>, /v/<id>, /lab). Vercel project ankith-ms-projects-8b28c506/duellink, linked to the GitHub repo: every push to main auto-deploys production. (duellink.vercel.app belongs to someone else.)

## Done (26 Nov)
- [x] Step 1 (20:05 IST): EXPERIMENT.md pre-registered before any code.
- [x] Step 2: backend (lib/, api/, server.mjs) + tests.
- [x] Step 3: frontend (create, vote + post-vote variant, verdict, lab).
- [x] Step 4: scripts/simulate.mjs (offline A/A: false ship 2.0% of 400 runs; power 10%->20% at 200/arm: 82%; sim traffic through the API, tagged sim), scripts/setup-flagsmith.mjs, og.png, self-hosted fonts.
- [x] Step 5: README, docs/LAUNCH-POSTS.md, .env.example, LICENSE. Deployed to Vercel (mock). Headless Chromium on the LIVE URL, QA-tagged: one full pass at 430 + 1280 px (create -> vote from a second identity -> both variants -> lab; only errors were Google Fonts resets on this laptop, so fonts are now self-hosted). Later live runs pass create -> vote -> "Your turn" card publish -> verdict, but some fresh voters get "Duel not found": **Vercel runs several instances and the in-memory store is per instance.** Fully local run (one process) passes end to end with no console errors.

## BLOCKER before sharing any link
Attach Upstash (to-do 6 below). Until then the live site can lose duels/votes between server instances. Do not post launch links before /lab says "Store: Upstash Redis (shared)".
- [x] `npm test`: 15 pass (id stability, source tags, mock 50/50, validation, filter, vote rules + exposure rules, kill switch, image flag, decision rule, Bayesian maths, SRM).

## Next exact steps (Codex or next session)
1. When Ankith has keys in `.env` (Development env): `npm run setup:flagsmith`; he creates metrics + experiment in the UI; `npm run dev`; open `/?qa=1`, vote from a private window, check /api/config says `"mode":"live"` and Flagsmith shows the exposure (Experiments > results, may lag).
2. Verify live-mode code paths written from docs (untested without keys):
   (a) browser SDK `getExperimentFlag` returns `.value` = `plain_link|your_turn_card` and exposure arrives (public/js/app.js; vendored public/vendor/flagsmith-12.6.0.mjs);
   (b) `lib/flagsmith.js`: edge `flags/` + `identities/` POST shapes, Admin `featurestates` PATCH with `multivariate_feature_state_values` for the rollout, `audit/?project=`, `experiments/<id>/results/` (+ `/refresh/`); the lab reads results defensively and shows raw JSON, prettify once the shape is known;
   (c) `npm run simulate -- --voters 300 --url http://localhost:3000 --aa --flagsmith` with ALLOW_SIM_TRAFFIC=1 and the DEVELOPMENT server key (pipeline A/A).
3. Vercel env (Production keys): `vercel env add FLAGSMITH_CLIENT_KEY production` etc. (same names as .env.example; NOT ALLOW_SIM_TRAFFIC), then push or `vercel deploy --prod --yes`.
4. After Upstash is attached: /lab flags panel must say "Store: Upstash Redis (shared)"; rerun the headless check (scratchpad e2e script is not in the repo; any browser check works).
5. Sun 15:00 IST: stop. Read /lab Real tab + Flagsmith results, apply the rule, write the result into README (and a Deviations note in EXPERIMENT.md if anything changed). Human-approved rollout on /lab only if the rule says so.

## Commands
- `npm install`, `npm run dev` -> http://localhost:3000 (ONE dev server, low RAM)
- `npm test`
- `npm run simulate -- --aa --runs 400` | `-- --power --runs 300 --per-arm 200 --p-a 0.10 --p-b 0.20` | `-- --voters 300 --url http://localhost:3000`
- `vercel deploy --prod --yes` (or just push to main)

## What is mocked without keys
- Flagsmith flags: lib/config.js DEFAULT_FLAGS, editable from /lab (stored in the app store). Variant = stable hash of the id, 50/50 (server plays Flagsmith).
- Admin writes, rollout and audit log: app store. No ADMIN_PASSCODE needed while there is no admin key; once FLAGSMITH_ADMIN_API_KEY is set, ADMIN_PASSCODE is required.
- Flagsmith results panel on /lab: "not connected"; numbers come from the local event copy (labelled fallback).
- Store: in-memory (per Vercel instance, resets) until Upstash env vars exist.

## Ankith's to-dos (in order)
1. **Tonight:** Flagsmith Cloud > create a NEW project **"DuelLink"** (not Prasthan, not Crowd Control; never reuse their keys).
2. **Tonight:** enable the warehouse in **Development AND Production** (Environment settings > Warehouse > Flagsmith > Enable) and **send a test event tonight** in each (first events can take hours; e.g. run step 3 then vote once locally with Dev keys).
3. Put keys in `duellink/.env` (never commit, never paste in chat): FLAGSMITH_CLIENT_KEY, FLAGSMITH_SERVER_KEY, FLAGSMITH_ADMIN_API_KEY (Organisation settings > API keys, name it duellink), FLAGSMITH_PROJECT_ID (number in the URL), ADMIN_PASSCODE (any word), ID_SALT (any random string). Run `npm run setup:flagsmith`.
4. In the Flagsmith UI: metrics `create_click` and `duel_published` (occurrence, direction up); experiment on `post_vote_cta` (100% identities, 50/50, primary create_click, guardrail duel_published); segment override `image_duels_rollout` on `image_duels`; Start in Development first (rehearsal), then Production. Put the Production experiment id in FLAGSMITH_EXPERIMENT_ID.
5. Same keys (Production environment) in **Vercel env** for project duellink (Settings > Environment Variables), plus ADMIN_PASSCODE and ID_SALT. Do NOT set ALLOW_SIM_TRAFFIC on Vercel.
6. **Upstash via Vercel Marketplace:** Vercel dashboard > duellink > Storage > Upstash for Redis (free) > connect to the project (adds KV_REST_API_URL / KV_REST_API_TOKEN). Redeploy.
7. **Recruit 15-25 creators** Fri evening + Sat morning using docs/LAUNCH-POSTS.md (DMs first). Seed your own 3-5 real duels first. Open your own links with `?qa=1`.
8. **Record the demo video Saturday** (problem 15 s; two phones voting; verdict "needs N more votes"; Flagsmith section: flag, experiment, warehouse, /lab interval + SRM, kill switch flipped live; honest verdict; sim traffic disclosed).
9. Star github.com/Flagsmith/flagsmith (AirPods draw). Find the submission form (logged in on wemakedevs.org/hackathons/flagsmith or Discord).
10. **Make the repo public at submission:** `gh repo edit Ankith-m1006/duellink --visibility public --accept-visibility-change-consequences`.
