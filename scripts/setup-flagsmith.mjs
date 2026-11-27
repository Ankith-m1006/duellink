// Creates DuelLink's features + segments in YOUR Flagsmith project ("DuelLink") via the Admin API.
// Idempotent: skips anything that already exists. Never prints keys.
//   .env: FLAGSMITH_ADMIN_API_KEY, FLAGSMITH_PROJECT_ID   (optional FLAGSMITH_API_URL)
// Metrics + the experiment itself are created in the Flagsmith UI (see README "Flagsmith setup").
// A multivariate flag's values lock once its experiment starts, so run this BEFORE starting it.
import fs from 'node:fs';
import { DEFAULT_COPY } from '../lib/config.js';

if (fs.existsSync('.env')) for (const l of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.+)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim(); }
const BASE = (process.env.FLAGSMITH_API_URL || 'https://api.flagsmith.com/api/v1/').replace(/\/?$/, '/');
const KEY = process.env.FLAGSMITH_ADMIN_API_KEY, PROJECT = process.env.FLAGSMITH_PROJECT_ID;
if (!KEY || !PROJECT) { console.error('Set FLAGSMITH_ADMIN_API_KEY and FLAGSMITH_PROJECT_ID in .env first.'); process.exit(1); }

async function api(path, method = 'GET', body) {
  const r = await fetch(BASE + path, { method, headers: { Authorization: `Api-Key ${KEY}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}

const FEATURES = [
  { name: 'post_vote_cta', type: 'MULTIVARIATE', initial_value: 'plain_link', default_enabled: true,
    description: 'EXPERIMENT (EXPERIMENT.md). Shown only after a vote. control "plain_link" vs variation "your_turn_card" (one-tap pre-filled create card). Split set by the experiment (50/50).',
    multivariate_options: [{ type: 'unicode', string_value: 'your_turn_card', default_percentage_allocation: 0 }] },
  { name: 'post_vote_cta_copy', initial_value: JSON.stringify(DEFAULT_COPY), default_enabled: true,
    description: 'Remote config JSON: the words on both arms of post_vote_cta. Locked while the experiment runs.' },
  { name: 'image_duels', initial_value: JSON.stringify({ rollout_percent: 0, max_kb: 160 }), default_enabled: false,
    description: 'Picture duels. OFF by default; staged rollout via the image_duels_rollout segment (0 -> 10 -> 50%).' },
  { name: 'kill_switch', initial_value: JSON.stringify({ block_new_duels: true, block_images: true, message: 'New duels are paused for a few minutes. Voting still works.' }), default_enabled: false,
    description: 'Abuse response. ENABLED = no new duels / no images, without a redeploy. Voting keeps working.' },
];

const SEGMENTS = [
  { name: 'sim_traffic', description: 'Scripted voters (trait source=sim). Development only; disclosed.', rules: [{ type: 'ALL', rules: [{ type: 'ANY', conditions: [{ property: 'source', operator: 'EQUAL', value: 'sim' }] }] }] },
  { name: 'qa_traffic', description: 'Our own test devices (trait source=qa, set by ?qa=1). Excluded from the real analysis.', rules: [{ type: 'ALL', rules: [{ type: 'ANY', conditions: [{ property: 'source', operator: 'EQUAL', value: 'qa' }] }] }] },
  { name: 'image_duels_rollout', description: 'Staged rollout bucket for image_duels. Raise the percentage 10 -> 50 -> 100.', rules: [{ type: 'ALL', rules: [{ type: 'ANY', conditions: [{ property: null, operator: 'PERCENTAGE_SPLIT', value: '10' }] }] }] },
];

const existing = await api(`projects/${PROJECT}/features/?page_size=100`);
const names = new Set((existing.results || []).map((f) => f.name));
for (const f of FEATURES) {
  if (names.has(f.name)) { console.log(`feature ${f.name}: exists, skipped`); continue; }
  await api(`projects/${PROJECT}/features/`, 'POST', { ...f, project: Number(PROJECT) });
  console.log(`feature ${f.name}: created`);
}
const segs = await api(`projects/${PROJECT}/segments/?page_size=100`);
const segNames = new Set((segs.results || []).map((s) => s.name));
for (const s of SEGMENTS) {
  if (segNames.has(s.name)) { console.log(`segment ${s.name}: exists, skipped`); continue; }
  await api(`projects/${PROJECT}/segments/`, 'POST', { ...s, project: Number(PROJECT) });
  console.log(`segment ${s.name}: created`);
}
console.log('Done. Next (UI): image_duels > Segment overrides > image_duels_rollout = ON; then metrics create_click + duel_published and the experiment on post_vote_cta (README).');
