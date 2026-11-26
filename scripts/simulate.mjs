// Simulated traffic and rehearsals. ALWAYS DISCLOSED: every simulated identity is tagged source=sim,
// and sim traffic is only accepted by a server in mock mode or with ALLOW_SIM_TRAFFIC=1 (the
// Development environment). It never counts in the real result on /lab.
//
// 1) Offline A/A (no server): how often does the pre-registered decision rule wrongly call a winner?
//      node scripts/simulate.mjs --aa --runs 500 [--per-arm 200] [--p 0.10]
// 2) Offline power check for an assumed effect:
//      node scripts/simulate.mjs --power --runs 500 --per-arm 200 --p-a 0.10 --p-b 0.20
// 3) Traffic through the real API (+ Flagsmith with --flagsmith, needs FLAGSMITH_SERVER_KEY of the Development env):
//      node scripts/simulate.mjs --voters 300 --url http://localhost:3000 [--aa | --p-a 0.10 --p-b 0.20] [--flagsmith]
import fs from 'node:fs';
import { compare, srmCheck } from '../lib/stats.js';
import { decide } from '../lib/decision.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
if (fs.existsSync('.env')) for (const l of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.+)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim(); }

const AFTER_STOP = { now: Date.parse('2026-11-30T00:00:00Z'), stopAt: '2026-11-29T15:00:00+05:30' };
const binom = (n, p) => { let c = 0; for (let i = 0; i < n; i++) if (Math.random() < p) c++; return c; };

function offline({ runs, perArm, pA, pB, gA, gB }) {
  const tally = {};
  for (let r = 0; r < runs; r++) {
    // random 50/50 assignment, so the split itself varies like real traffic
    const total = perArm * 2;
    const nA = binom(total, 0.5), nB = total - nA;
    const cA = binom(nA, pA), cB = binom(nB, pB);
    const primary = compare({ n: nA, c: cA }, { n: nB, c: cB }, { draws: 4000, seed: r + 1 });
    const guardrail = compare({ n: nA, c: binom(nA, gA) }, { n: nB, c: binom(nB, gB) }, { draws: 4000, seed: r + 99 });
    const d = decide({ primary, guardrail, srm: srmCheck([nA, nB]), ...AFTER_STOP });
    tally[d.call] = (tally[d.call] || 0) + 1;
  }
  return tally;
}

const runs = Number(arg('runs', 300)), perArm = Number(arg('per-arm', 200));
if (has('aa') && !arg('url')) {
  const p = Number(arg('p', 0.10));
  const t = offline({ runs, perArm, pA: p, pB: p, gA: p / 2, gB: p / 2 });
  console.log(`Offline A/A: ${runs} experiments, ${perArm} per arm, same true create rate ${p} in both arms`);
  for (const [k, v] of Object.entries(t)) console.log(`  ${k.padEnd(24)} ${v}  (${((v / runs) * 100).toFixed(1)}%)`);
  console.log(`  false "ship" rate: ${(((t.ship_variant || 0) / runs) * 100).toFixed(1)}% (expected about 2.5% or less)`);
  process.exit(0);
}
if (has('power') && !arg('url')) {
  const pA = Number(arg('p-a', 0.10)), pB = Number(arg('p-b', 0.20));
  const t = offline({ runs, perArm, pA, pB, gA: pA / 2, gB: pB / 2 });
  console.log(`Offline power: ${runs} experiments, ${perArm} per arm, true ${pA} vs ${pB}`);
  for (const [k, v] of Object.entries(t)) console.log(`  ${k.padEnd(24)} ${v}  (${((v / runs) * 100).toFixed(1)}%)`);
  process.exit(0);
}

// ---------- traffic through the API ----------
const URL_ = String(arg('url', 'http://localhost:3000')).replace(/\/$/, '');
const N = Number(arg('voters', 200));
const aa = has('aa');
const P = { plain_link: Number(arg('p-a', 0.10)), your_turn_card: aa ? Number(arg('p-a', 0.10)) : Number(arg('p-b', 0.20)) };
const PUBLISH_GIVEN_CLICK = Number(arg('publish', 0.5));
const tag = String(arg('tag', Date.now().toString(36).slice(-6))).replace(/[^a-z0-9]/g, '').slice(0, 12);

let fsClient = null;
if (has('flagsmith')) {
  if (!process.env.FLAGSMITH_SERVER_KEY) { console.error('FLAGSMITH_SERVER_KEY (Development environment) missing in .env'); process.exit(1); }
  const { Flagsmith } = await import('@flagsmith/nodejs');
  const opts = { environmentKey: process.env.FLAGSMITH_SERVER_KEY, enableEvents: true };
  if (process.env.FLAGSMITH_SDK_API_URL) opts.apiUrl = process.env.FLAGSMITH_SDK_API_URL;
  if (process.env.FLAGSMITH_EVENTS_URL) opts.eventProcessorConfig = { eventsApiUrl: process.env.FLAGSMITH_EVENTS_URL };
  fsClient = new Flagsmith(opts);
}

async function call(id, path, body) {
  const r = await fetch(URL_ + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-dl-sim-id': id, 'x-dl-source': 'sim' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 409) throw new Error(`${path} -> ${r.status} ${j.error || ''}`);
  return j;
}

const SEED = [['Which name for a study app?', 'Focusly', 'Deep Hour'], ['Which hero line?', 'Ship faster', 'Ship with proof'], ['Which talk title?', 'Flags 101', 'Stop guessing']];
const duels = [];
for (let i = 0; i < SEED.length; i++) {
  const [title, a, b] = SEED[i];
  const r = await call(`sim_${tag}_${90000 + i}`, '/api/duel', { title: `${title} (sim)`, a, b });
  duels.push(r.duel.id);
}
const counts = { plain_link: { n: 0, click: 0, pub: 0 }, your_turn_card: { n: 0, click: 0, pub: 0 } };
for (let i = 0; i < N; i++) {
  const id = `sim_${tag}_${i}`;
  await call(id, '/api/vote', { duelId: duels[i % duels.length], option: Math.random() < 0.55 ? 'a' : 'b' });
  let variant;
  if (fsClient) {
    const f = await fsClient.getExperimentFlag('post_vote_cta', id, { source: 'sim' }); // exposure in Flagsmith
    variant = f?.value;
  }
  const e = await call(id, '/api/expose', { variant });
  if (!e.ok) continue;
  const c = counts[e.variant]; c.n++;
  if (Math.random() < P[e.variant]) {
    c.click++;
    await call(id, '/api/event', { name: 'create_click' });
    if (fsClient) fsClient.trackEvent('create_click', { identifier: id });
    if (Math.random() < PUBLISH_GIVEN_CLICK) {
      c.pub++;
      await call(id, '/api/duel', { title: 'My own question (sim)', a: 'This one', b: 'That one' });
      if (fsClient) fsClient.trackEvent('duel_published', { identifier: id });
    }
  }
}
if (fsClient) await fsClient.close(5000);
console.log(`Simulated ${N} voters (run ${tag}, ${aa ? 'A/A' : `A/B ${P.plain_link} vs ${P.your_turn_card}`}) -> ${URL_}${fsClient ? ' + Flagsmith' : ''}. Tagged source=sim.`);
for (const v of Object.keys(counts)) console.log(`  ${v.padEnd(15)} exposed=${counts[v].n} create_click=${counts[v].click} duel_published=${counts[v].pub}`);
