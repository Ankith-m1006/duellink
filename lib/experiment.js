// Our own copy of the experiment's exposures and conversions. Flagsmith Experimentation receives
// the same exposure + events from the browser SDK (live mode); this copy powers /lab when
// Flagsmith results are not connected (labelled as fallback), the SRM check, the real/sim/qa split
// and integrity warnings. Occurrence metrics: each identity counts once.
import { store } from './store.js';
import { compare, srmCheck } from './stats.js';
import { decide } from './decision.js';
import { mode, mockVariant, mockRollout } from './flagsmith.js';
import { VARIANTS, CONTROL, VARIANT, WEIGHTS, PRIMARY_METRIC, GUARDRAIL_METRIC, SOURCES, STOP_AT, TARGET, EXPERIMENT_FLAG } from './config.js';

export const METRICS = [PRIMARY_METRIC, GUARDRAIL_METRIC];

export async function assignment(id) {
  const raw = await store.get(`exp:assign:${id}`);
  if (!raw) return null;
  const [variant, source] = String(raw).split('|');
  return { variant, source };
}

// Record an exposure. Only after a vote on someone else's duel (elig:<id> is set by vote()).
// Live mode: `variant` comes from Flagsmith getExperimentFlag in the browser.
// Mock mode: the server assigns it (stable hash, 50/50) unless a winner was rolled out.
export async function expose({ id, source, variant }) {
  const duelId = await store.get(`elig:${id}`);
  if (!duelId) return { ok: false, error: 'not_eligible' };
  const prior = await assignment(id);
  if (prior) {
    if (variant && variant !== prior.variant) await store.hincrby('exp:warn', 'variant_changed', 1);
    return { ok: true, variant: prior.variant, repeat: true };
  }
  const rolled = await mockRollout();
  if (rolled) return { ok: true, variant: rolled, closed: true }; // experiment over: not counted
  if (mode.flags === 'mock' || !variant) variant = mockVariant(id);
  if (!VARIANTS.includes(variant)) return { ok: false, error: 'bad_variant' };
  if (!SOURCES.includes(source)) source = 'real';
  const set = await store.set(`exp:assign:${id}`, `${variant}|${source}`, { nx: true });
  if (!set) return { ok: true, variant: (await assignment(id)).variant, repeat: true };
  await store.sadd(`exp:exposed:${variant}:${source}`, id);
  await store.hincrby(`exp:byduel:${source}`, duelId, 1);
  return { ok: true, variant };
}

// Record a conversion for an exposed identity. Unexposed ids are dropped and counted.
export async function convert({ id, name }) {
  if (!METRICS.includes(name)) return { ok: false, error: 'bad_metric' };
  const a = await assignment(id);
  if (!a) {
    if (name === PRIMARY_METRIC) await store.hincrby('exp:warn', `unexposed_${name}`, 1); // a click without exposure = a bug
    return { ok: false, error: 'not_exposed' };
  }
  await store.sadd(`exp:metric:${name}:${a.variant}:${a.source}`, id);
  return { ok: true, variant: a.variant };
}

async function counts(metric, sources) {
  const out = {};
  for (const v of VARIANTS) {
    let n = 0, c = 0;
    for (const s of sources) {
      n += await store.scard(`exp:exposed:${v}:${s}`);
      c += await store.scard(`exp:metric:${metric}:${v}:${s}`);
    }
    out[v] = { n, c };
  }
  return out;
}

export async function summary(sourceFilter = 'real', { now = Date.now() } = {}) {
  const sources = sourceFilter === 'all' ? SOURCES : [SOURCES.includes(sourceFilter) ? sourceFilter : 'real'];
  const prim = await counts(PRIMARY_METRIC, sources);
  const guard = await counts(GUARDRAIL_METRIC, sources);
  const primary = compare(prim[CONTROL], prim[VARIANT]);
  const guardrail = compare(guard[CONTROL], guard[VARIANT], { seed: 7 });
  const srm = srmCheck([prim[CONTROL].n, prim[VARIANT].n], [WEIGHTS[CONTROL], WEIGHTS[VARIANT]]);
  const decision = decide({ primary, guardrail, srm, now, stopAt: STOP_AT });

  const bySource = {};
  for (const s of SOURCES) bySource[s] = (await store.scard(`exp:exposed:${CONTROL}:${s}`)) + (await store.scard(`exp:exposed:${VARIANT}:${s}`));
  const byDuel = {};
  for (const s of sources) for (const [k, v] of Object.entries(await store.hgetall(`exp:byduel:${s}`))) byDuel[k] = (byDuel[k] || 0) + Number(v);
  const exposed = primary.control.n + primary.variant.n;
  const topDuel = Object.entries(byDuel).sort((x, y) => y[1] - x[1])[0];
  const warnings = Object.fromEntries(Object.entries(await store.hgetall('exp:warn')).map(([k, v]) => [k, Number(v)]));
  return {
    flag: EXPERIMENT_FLAG, control: CONTROL, variant: VARIANT, weights: WEIGHTS,
    source: sourceFilter, stopAt: STOP_AT, target: TARGET,
    primary: { metric: PRIMARY_METRIC, ...primary },
    guardrail: { metric: GUARDRAIL_METRIC, ...guardrail },
    srm, decision, bySource,
    concentration: { duels: Object.keys(byDuel).length, topShare: exposed && topDuel ? topDuel[1] / exposed : 0 },
    warnings,
    rolledOut: await mockRollout(),
  };
}
