# RESUME (handoff for Codex / next session)

Project: DuelLink, Toggle Wars (WeMakeDevs x Flagsmith), TRACK 01 "Test Something Real". Deadline Sun 29 Nov 2026 20:00 IST.
Plan + why: ../DUELLINK-TEARDOWN.md (5 mandatory changes), ../T1-RESEARCH.md, ../RULES.md. Experiment pre-registration: EXPERIMENT.md.
Repo: github.com/Ankith-m1006/duellink (PRIVATE until submission). Commit as global git identity, plain messages, no AI/co-author lines.

## Done
- [x] Step 1 (26 Nov 20:05 IST): EXPERIMENT.md pre-registered before any code.

- [x] Step 2: backend (lib/, api/, server.mjs) + tests (`npm test`, 15 pass).

- [x] Step 3: frontend (public/: index create, /d/<id> vote + post-vote variant, /v/<id> verdict, /lab). curl smoke test passed locally.

- [x] Step 4: scripts/simulate.mjs (offline A/A: false ship 2.0% of 400; power 10%->20% at 200/arm: 82%; API sim traffic tagged sim) + scripts/setup-flagsmith.mjs (untested until keys) + og.png. Local headless check at 430/1280: create -> vote (2nd identity) -> both variants -> card publish -> verdict -> lab, no console errors.

## Next exact step
- Step 5: README + docs/LAUNCH-POSTS.md, then Vercel deploy (project duellink, mock mode) + headless check on the live URL.
