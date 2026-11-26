// Server side of Flagsmith.
//  - Flag reads (kill switch, image rollout, copy) via the Flagsmith edge SDK API with the environment key.
//  - Admin writes (moderation toggles, human-approved winner rollout) via the Admin API.
//  - Experiment results via the Admin API (refresh at most every 5 minutes).
// MOCK MODE (no keys): flag state lives in the store, every change goes to a local audit list,
// variants come from a stable hash of the id with the pre-registered 50/50 weights.
import { store, parse } from './store.js';
import { DEFAULT_FLAGS, EXPERIMENT_FLAG, CONTROL, VARIANT, WEIGHTS, DEFAULT_COPY } from './config.js';

const SDK = (process.env.FLAGSMITH_SDK_API_URL || 'https://edge.api.flagsmith.com/api/v1/').replace(/\/?$/, '/');
const ADMIN = (process.env.FLAGSMITH_API_URL || 'https://api.flagsmith.com/api/v1/').replace(/\/?$/, '/');
const ENV_KEY = process.env.FLAGSMITH_CLIENT_KEY || '';
const SERVER_KEY = process.env.FLAGSMITH_SERVER_KEY || ENV_KEY;
const ADMIN_KEY = process.env.FLAGSMITH_ADMIN_API_KEY || '';
const PROJECT = process.env.FLAGSMITH_PROJECT_ID || '';
const EXPERIMENT = process.env.FLAGSMITH_EXPERIMENT_ID || '';

export const mode = {
  flags: ENV_KEY ? 'live' : 'mock',
  admin: ADMIN_KEY && PROJECT && ENV_KEY ? 'live' : 'mock',
  results: ADMIN_KEY && ENV_KEY && EXPERIMENT ? 'live' : 'off',
};

async function http(url, { method = 'GET', headers = {}, body } = {}) {
  const r = await fetch(url, { method, headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  if (!r.ok) throw new Error(`Flagsmith ${method} ${url.replace(/\?.*/, '')} -> ${r.status}: ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : null;
}
const sdk = (path, opts = {}) => http(SDK + path, { ...opts, headers: { 'X-Environment-Key': SERVER_KEY } });
const admin = (path, opts = {}) => http(ADMIN + path, { ...opts, headers: { Authorization: `Api-Key ${ADMIN_KEY}` } });

const toMap = (arr) => Object.fromEntries((arr || []).map((f) => [f.feature?.name, { enabled: Boolean(f.enabled), value: f.feature_state_value }]));

// ---------- hashing (mock assignment + mock percentage rollout) ----------
export function bucket(id, salt) { // 0..99, stable per id + salt
  let h = 2166136261;
  for (const ch of `${salt}:${id}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 100;
}
export function mockVariant(id, weights = WEIGHTS) {
  return bucket(id, EXPERIMENT_FLAG) < weights[CONTROL] ? CONTROL : VARIANT;
}

// ---------- reads ----------
async function mockFlags() {
  const saved = parse(await store.get('mock:flags')) || {};
  return { ...structuredClone(DEFAULT_FLAGS), ...saved };
}

let envCache = { at: 0, flags: null };
export async function envFlags() {
  if (mode.flags === 'mock') return mockFlags();
  if (envCache.flags && Date.now() - envCache.at < 20_000) return envCache.flags;
  try {
    envCache = { at: Date.now(), flags: { ...structuredClone(DEFAULT_FLAGS), ...toMap(await sdk('flags/')) } };
  } catch (e) {
    console.warn('flagsmith env flags failed, using defaults:', e.message);
    envCache = { at: Date.now() - 10_000, flags: envCache.flags || structuredClone(DEFAULT_FLAGS) };
  }
  return envCache.flags;
}

// Flags for one identity (percentage rollouts and segments are evaluated by Flagsmith in live mode).
const idCache = new Map();
export async function identityFlags(id, traits = {}) {
  if (mode.flags === 'mock') {
    const f = await mockFlags();
    const img = f.image_duels;
    const pct = Number(jsonValue(img?.value, {}).rollout_percent || 0);
    return { ...f, image_duels: { ...img, enabled: Boolean(img?.enabled) && bucket(id, 'image_duels') < pct } };
  }
  const hit = idCache.get(id);
  if (hit && Date.now() - hit.at < 60_000) return hit.flags;
  try {
    const r = await sdk('identities/', { method: 'POST', body: { identifier: id, traits: Object.entries(traits).map(([trait_key, trait_value]) => ({ trait_key, trait_value })) } });
    const flags = { ...(await envFlags()), ...toMap(r.flags) };
    idCache.set(id, { at: Date.now(), flags });
    if (idCache.size > 2000) idCache.clear();
    return flags;
  } catch (e) {
    console.warn('flagsmith identity flags failed, using env flags:', e.message);
    return envFlags();
  }
}

export function jsonValue(v, fallback) {
  if (v && typeof v === 'object') return v;
  try { return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}

export async function killSwitch() {
  const f = (await envFlags()).kill_switch;
  const cfg = jsonValue(f?.value, {});
  return { active: Boolean(f?.enabled), blockNewDuels: f?.enabled && cfg.block_new_duels !== false, blockImages: f?.enabled && cfg.block_images !== false, message: cfg.message || 'New duels are paused.' };
}

export async function ctaCopy() {
  const f = (await envFlags()).post_vote_cta_copy;
  const c = jsonValue(f?.value, DEFAULT_COPY);
  return { [CONTROL]: { ...DEFAULT_COPY[CONTROL], ...(c[CONTROL] || {}) }, [VARIANT]: { ...DEFAULT_COPY[VARIANT], ...(c[VARIANT] || {}) } };
}

// ---------- audit ----------
export async function logAudit(entry) {
  const e = { at: new Date().toISOString(), ...entry };
  await store.lpush('audit', JSON.stringify(e), 200);
  return e;
}

export async function auditFeed(limit = 25) {
  const local = (await store.lrange('audit', limit)).map(parse).filter(Boolean);
  if (mode.admin === 'mock') return { source: 'local', entries: local };
  try {
    const a = await admin(`audit/?project=${PROJECT}&page_size=${limit}`);
    const remote = (a.results || []).map((x) => ({ at: x.created_date, actor: x.author?.email || 'api key', action: 'flagsmith_audit', text: x.log, source: 'flagsmith' }));
    return { source: 'flagsmith', entries: [...remote, ...local].sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, limit) };
  } catch (err) {
    return { source: 'local', error: String(err.message || err), entries: local };
  }
}

// ---------- writes ----------
async function featureState(name) {
  const feats = await admin(`projects/${PROJECT}/features/?search=${encodeURIComponent(name)}`);
  const feature = (feats.results || []).find((f) => f.name === name);
  if (!feature) throw new Error(`feature ${name} not found in the Flagsmith project`);
  const fs = await admin(`environments/${ENV_KEY}/featurestates/?feature=${feature.id}`);
  const state = (fs.results || []).find((s) => !s.identity && !s.feature_segment) || (fs.results || [])[0];
  if (!state) throw new Error(`no environment feature state for ${name}`);
  return { feature, state };
}

// Moderation toggles from /lab (kill switch, image rollout). Same code path live or mock.
export async function setFlag(name, { enabled, value }, actor) {
  if (!Object.hasOwn(DEFAULT_FLAGS, name)) throw new Error('unknown flag');
  const before = (await envFlags())[name];
  if (mode.admin === 'mock') {
    const saved = parse(await store.get('mock:flags')) || {};
    saved[name] = { ...(before || {}), ...(enabled !== undefined ? { enabled } : {}), ...(value !== undefined ? { value } : {}) };
    await store.set('mock:flags', JSON.stringify(saved));
  } else {
    const { state } = await featureState(name);
    const patch = {};
    if (enabled !== undefined) patch.enabled = enabled;
    if (value !== undefined) patch.feature_state_value = value;
    await admin(`environments/${ENV_KEY}/featurestates/${state.id}/`, { method: 'PATCH', body: patch });
    envCache = { at: 0, flags: null };
  }
  const after = (await envFlags())[name];
  return logAudit({ actor, action: 'flag_change', flag: name, before, after, via: mode.admin === 'mock' ? 'mock store' : 'Flagsmith Admin API' });
}

// Human-approved rollout: send 100% of identities to the winner on the experiment flag.
export async function rolloutWinner(winner, actor, { decision, override }) {
  if (![CONTROL, VARIANT].includes(winner)) throw new Error('unknown variant');
  await store.set('exp:rollout', winner); // closes our local copy of the experiment too
  if (mode.admin !== 'mock') {
    const { state } = await featureState(EXPERIMENT_FLAG);
    const mv = (state.multivariate_feature_state_values || []).map((v) => ({ ...v, percentage_allocation: winner === VARIANT ? 100 : 0 }));
    await admin(`environments/${ENV_KEY}/featurestates/${state.id}/`, { method: 'PATCH', body: { enabled: true, multivariate_feature_state_values: mv } });
    envCache = { at: 0, flags: null };
  }
  return logAudit({ actor, action: 'winner_rollout', flag: EXPERIMENT_FLAG, winner, percent: 100, decision, override: Boolean(override), via: mode.admin === 'mock' ? 'mock store' : 'Flagsmith Admin API' });
}

export async function mockRollout() { return store.get('exp:rollout'); }

// ---------- Flagsmith's own experiment results ----------
export async function experimentResults() {
  if (mode.results === 'off') return null;
  const cached = parse(await store.get('lab:fs_results'));
  const fresh = cached && Date.now() - cached.at < 5 * 60_000;
  if (fresh) return cached;
  try {
    await admin(`environments/${ENV_KEY}/experiments/${EXPERIMENT}/results/refresh/`, { method: 'POST' }).catch(() => null);
    const data = await admin(`environments/${ENV_KEY}/experiments/${EXPERIMENT}/results/`);
    const out = { at: Date.now(), data };
    await store.set('lab:fs_results', JSON.stringify(out));
    return out;
  } catch (err) {
    return cached ? { ...cached, error: String(err.message || err) } : { at: Date.now(), error: String(err.message || err) };
  }
}
