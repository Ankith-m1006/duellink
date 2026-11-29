import { api, $, h, pct, toast, fill } from './app.js';

let source = 'real';
let last;
const pp = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)} pts`;
const NAMES = { plain_link: 'A · plain link', your_turn_card: 'B · "Your turn" card' };

function countdown(stopAt) {
  const ms = new Date(stopAt).getTime() - Date.now();
  if (ms <= 0) return 'stop time reached';
  const hr = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return `${hr} h ${m} min to the stop time`;
}

function banner(l, fsCall) {
  const d = l.decision;
  const cls = { ship_variant: 'ok', keep_control: 'warn', keep_control_guardrail: 'warn', inconclusive: 'warn', invalid_srm: 'bad' }[d.call];
  const el = $('#banner');
  const exposed = l.primary.control.n + l.primary.variant.n;
  if (d.locked) {
    el.className = 'banner mute';
    fill(el, 
      h('div', {}, h('span', { class: 'pill mute' }, 'Collecting'), ' ', h('b', {}, `Decision locked until Sun 29 Nov, 15:00 IST`), h('span', { class: 'muted' }, ` · ${countdown(l.stopAt)} · ${exposed} exposed (${source})`)),
      h('p', { class: 'small', style: 'margin:8px 0 0' }, 'If we stopped right now (not a decision): ', h('b', {}, d.label), '. ', d.reasons.join(' ')),
      fsCall ? h('p', { class: 'small', style: 'margin:6px 0 0' }, h('b', {}, 'Flagsmith says: '), fsCall) : null);
  } else {
    el.className = `banner ${cls}`;
    fill(el, h('div', {}, h('span', { class: `pill ${cls}` }, 'Decision'), ' ', h('b', { style: 'font-size:18px' }, d.label)), h('p', { class: 'small', style: 'margin:8px 0 0' }, d.reasons.join(' ')));
  }
}

function arms(l) {
  const row = (v) => {
    const p = l.primary[v === l.control ? 'control' : 'variant'], g = l.guardrail[v === l.control ? 'control' : 'variant'];
    return h('tr', {}, h('td', {}, NAMES[v]), h('td', { class: 'n' }, p.n), h('td', { class: 'n' }, `${p.c} (${pct(p.rate)})`), h('td', { class: 'n' }, `${g.c} (${pct(g.rate)})`));
  };
  fill($('#arms'), 
    h('h3', {}, 'The two arms'),
    h('p', { class: 'small muted', style: 'margin:0' }, `Flag `, h('code', {}, l.flag), ` (multivariate, ${l.weights[l.control]}/${l.weights[l.variant]}). Unit: one voter.`),
    h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Arm'), h('th', { class: 'n' }, 'Exposed'), h('th', { class: 'n' }, 'create_click'), h('th', { class: 'n' }, 'duel_published'))),
      h('tbody', {}, row(l.control), row(l.variant))),
    h('p', { class: 'small muted', style: 'margin:0' }, 'Primary: create_click per exposed voter. Guardrail: duel_published per exposed voter. Each person counts once.'));
}

function ciBar([lo, hi], span) {
  const x = (v) => `${50 + (v / span) * 50}%`;
  return h('div', { class: 'ci', 'aria-label': `95% interval ${pp(lo)} to ${pp(hi)}` }, h('div', { class: 'rail' }), h('div', { class: 'zero', style: 'left:50%' }),
    h('div', { class: 'band', style: `left:${x(lo)};width:calc(${x(hi)} - ${x(lo)})` }));
}

function diff(l) {
  const p = l.primary, g = l.guardrail;
  const span = Math.max(0.05, Math.abs(p.credibleInterval95[0]), Math.abs(p.credibleInterval95[1])) * 1.15;
  fill($('#diff'), 
    h('h3', {}, 'Is the lead real? (create_click, B minus A)'),
    h('div', { class: 'kpi' }, pp(p.diff)),
    ciBar(p.credibleInterval95, span),
    h('div', { class: 'ticks' }, h('span', {}, pp(-span)), h('span', {}, '0'), h('span', {}, pp(span))),
    h('p', { style: 'margin:0' }, `95% credible interval: ${pp(p.credibleInterval95[0])} to ${pp(p.credibleInterval95[1])}. `,
      h('b', {}, `${pct(p.winProbability)}`), ' belief that B is better.'),
    p.intervalSpansZero ? h('div', { class: 'banner warn small' }, h('b', {}, 'Inconclusive: '), 'the interval crosses zero, so we cannot call a winner from these numbers.') : null,
    h('p', { class: 'small', style: 'margin:0' }, h('b', {}, 'Guardrail: '), `${pct(l.decision.guardrailWorse)} chance B publishes fewer duels (limit 80%). `,
      `Published: A ${pct(g.control.rate)}, B ${pct(g.variant.rate)}.`),
    h('p', { class: 'small muted', style: 'margin:0' }, 'Source: our local event copy, Beta(1,1) priors, 20,000 posterior draws.'));
}

function checks(l) {
  const s = l.srm;
  const w = Object.entries(l.warnings || {});
  fill($('#checks'), 
    h('h3', {}, 'Health checks'),
    h('div', { class: 'flagrow' }, h('div', {}, h('b', {}, 'Even split (SRM)'), h('div', { class: 'small muted' }, `A ${l.primary.control.n} · B ${l.primary.variant.n} vs planned 50/50 · chi² ${s.chi2.toFixed(2)}, p = ${s.p < 0.001 ? s.p.toExponential(1) : s.p.toFixed(3)}`)),
      h('span', { class: `pill ${s.srm ? 'bad' : 'ok'}` }, s.srm ? 'Mismatch' : 'OK')),
    h('div', { class: 'flagrow' }, h('div', {}, h('b', {}, 'Traffic by source'), h('div', { class: 'small muted' }, `real ${l.bySource.real} · qa ${l.bySource.qa} · sim ${l.bySource.sim} (only real counts)`)),
      h('span', { class: 'pill mute' }, 'tagged')),
    h('div', { class: 'flagrow' }, h('div', {}, h('b', {}, 'Spread across duels'), h('div', { class: 'small muted' }, `${l.concentration.duels} duels; the biggest gives ${pct(l.concentration.topShare)} of exposures`)),
      h('span', { class: `pill ${l.concentration.topShare > 0.3 ? 'warn' : 'ok'}` }, l.concentration.topShare > 0.3 ? 'Concentrated' : 'OK')),
    h('div', { class: 'flagrow' }, h('div', {}, h('b', {}, 'Integrity'), h('div', { class: 'small muted' }, w.length ? w.map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ') : 'no dropped or conflicting events')),
      h('span', { class: `pill ${w.length ? 'warn' : 'ok'}` }, w.length ? 'Dropped' : 'Clean')));
}

// Flagsmith's own results: the response shape may change during the beta, so read it defensively.
function findStats(obj, path = [], out = []) {
  if (!obj || typeof obj !== 'object' || out.length > 12) return out;
  const keys = Object.keys(obj);
  const ci = keys.find((k) => /credible|interval/i.test(k));
  const win = keys.find((k) => /win|probab|chance/i.test(k));
  const lift = keys.find((k) => /lift|diff|uplift/i.test(k));
  if (ci || win) out.push({ name: obj.name || obj.variant || obj.value || obj.key || path.join('.'), ci: obj[ci], win: obj[win], lift: obj[lift] });
  for (const k of keys) if (obj[k] && typeof obj[k] === 'object' && !(ci && k === ci)) findStats(obj[k], [...path, k], out);
  return out;
}
function fsPanel(fs, mode) {
  const el = $('#fs');
  if (!fs) {
    fill(el, h('h3', {}, 'Flagsmith Experimentation results'),
      h('div', { class: 'banner mute small' }, mode.results === 'off' ? 'Not connected in this deployment (no admin key / experiment id). The numbers on this page come from our local event copy, labelled as the fallback.' : 'Waiting for the first results.'),
      h('p', { class: 'small muted', style: 'margin:0' }, 'When connected, this panel reads the experiment results from the Flagsmith Admin API (refreshed at most every 5 minutes) and shows Flagsmith\'s lift, credible interval and win probability.'));
    return null;
  }
  const metrics = fs.data?.results?.payload?.metrics;
  if (Array.isArray(metrics)) return fsPanelKnown(el, fs, metrics);
  const rows = findStats(fs.data);
  let call = null;
  const intervals = rows.map((r) => (Array.isArray(r.ci) ? r.ci : r.ci && typeof r.ci === 'object' ? [r.ci.lower ?? r.ci.low ?? r.ci[0], r.ci.upper ?? r.ci.high ?? r.ci[1]] : null)).filter((x) => x && x.every((v) => typeof v === 'number'));
  if (intervals.length) call = intervals.some(([lo, hi]) => lo < 0 && hi > 0) ? 'inconclusive (interval crosses zero)' : 'interval excludes zero';
  fill(el, h('h3', {}, 'Flagsmith Experimentation results'),
    h('p', { class: 'small muted', style: 'margin:0' }, `Read ${new Date(fs.at).toLocaleTimeString()} from the Flagsmith API.`, fs.error ? ` Last refresh failed: ${fs.error}` : ''),
    call ? h('div', { class: `banner ${call.startsWith('inconclusive') ? 'warn' : 'ok'} small` }, h('b', {}, 'Flagsmith: '), call) : null,
    rows.length ? h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Row'), h('th', {}, 'Lift'), h('th', {}, 'Interval'), h('th', {}, 'Win prob.'))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, String(r.name)), h('td', {}, JSON.stringify(r.lift ?? '')), h('td', {}, JSON.stringify(r.ci ?? '')), h('td', {}, JSON.stringify(r.win ?? '')))))) : h('p', { class: 'small' }, 'Flagsmith shows "Collecting data" until each variation has 50+ identities and 5+ conversions.'),
    h('details', {}, h('summary', { class: 'small' }, 'Raw response'), h('pre', {}, JSON.stringify(fs.data ?? fs, null, 2))));
  return call;
}

// Flagsmith results shape (seen live, 29 Nov): payload.metrics[] = { metric_id, variants: { control: {n, sum}, "": {n, sum} },
// inference: { "": { lift, ci_low, ci_high, chance_to_win } | null } }. lift and the interval are relative to control
// (2.98 = +298%). Flagsmith keys our variation "" because its multivariate option has no key, so "" = your_turn_card.
const METRIC_NAMES = { 1542: 'create_click', 1543: 'duel_published', 1877: 'create_click', 1878: 'duel_published' };
const pctRel = (x) => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}%`;
function fsPanelKnown(el, fs, metrics) {
  const res = fs.data.results;
  const rate = (v) => (v && v.n ? `${v.sum ?? 0}/${v.n} (${(((v.sum ?? 0) / v.n) * 100).toFixed(1)}%)` : '0');
  const rows = metrics.map((m) => {
    const vars = m.variants || {};
    const ctl = vars.control;
    const varKey = Object.keys(vars).find((k) => k !== 'control');
    const inf = m.inference?.[varKey ?? ''] || null;
    return { name: METRIC_NAMES[m.metric_id] || `metric ${m.metric_id}`, ctl, vr: varKey !== undefined ? vars[varKey] : null, inf };
  });
  const first = rows[0]?.inf;
  const call = first && typeof first.ci_low === 'number' ? (first.ci_low < 0 && first.ci_high > 0 ? 'inconclusive (interval crosses zero)' : 'interval excludes zero') : null;
  fill(el, h('h3', {}, 'Flagsmith Experimentation results'),
    h('p', { class: 'small muted', style: 'margin:0' }, `Flagsmith's own Bayesian engine, read ${new Date(fs.at).toLocaleTimeString()} from the Admin API${res.is_final ? ' (final)' : ''}.`, fs.error ? ` Last refresh failed: ${fs.error}` : ''),
    call ? h('div', { class: `banner ${call.startsWith('inconclusive') ? 'warn' : 'ok'} small` }, h('b', {}, 'Flagsmith: '), call) : null,
    h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Metric'), h('th', {}, 'A · plain link'), h('th', {}, 'B · "Your turn"'), h('th', {}, 'Lift (95% interval)'), h('th', {}, 'Chance B wins'))),
      h('tbody', {}, rows.map((r) => h('tr', {},
        h('td', {}, h('code', {}, r.name)),
        h('td', {}, rate(r.ctl)),
        h('td', {}, rate(r.vr)),
        h('td', {}, r.inf ? `${pctRel(r.inf.lift)} (${pctRel(r.inf.ci_low)} to ${pctRel(r.inf.ci_high)})` : 'collecting data'),
        h('td', {}, r.inf ? `${(r.inf.chance_to_win * 100).toFixed(1)}%` : '—'))))),
    rows.some((r) => !r.inf) ? h('p', { class: 'small muted' }, 'Flagsmith shows "collecting data" until each arm has 50+ identities and 5+ conversions.') : null,
    h('p', { class: 'small muted', style: 'margin:0' }, 'Flagsmith labels our variation with an empty key (the option has no key); this page shows it as B · "Your turn".'),
    h('details', {}, h('summary', { class: 'small' }, 'Raw response'), h('pre', {}, JSON.stringify(fs.data ?? fs, null, 2))));
  return call;
}

async function admin(body) {
  const actor = $('#actor')?.value || '', passcode = $('#pass')?.value || '';
  try {
    await api('/api/admin', { method: 'POST', body: { ...body, actor, passcode } });
    toast('Done, and logged');
    load();
  } catch (e) { toast(e.message); }
}

function flags(f, mode) {
  const ks = f.kill_switch || {}, img = f.image_duels || {};
  let imgCfg = {}; try { imgCfg = JSON.parse(img.value || '{}'); } catch { /* keep default */ }
  const pctIn = h('input', { class: 'input', type: 'number', min: 0, max: 100, step: 5, value: imgCfg.rollout_percent ?? 0, style: 'width:90px', 'aria-label': 'Image rollout percent' });
  fill($('#flags'), 
    h('h3', {}, 'Flags (moderation + rollout)'),
    h('p', { class: 'small muted', style: 'margin:0' }, `Flag reads: ${mode.flags === 'live' ? 'Flagsmith (live)' : 'mock store (no keys in this deployment)'}. Admin writes: ${mode.admin === 'live' ? 'Flagsmith Admin API' : 'mock store'}. Store: ${last?.store === 'upstash' ? 'Upstash Redis (shared)' : 'in-memory (demo only: on Vercel each server instance has its own copy until Upstash is connected)'}.`),
    h('div', { class: 'flagrow' }, h('div', {}, h('code', {}, 'post_vote_cta'), h('div', { class: 'small muted' }, 'Multivariate experiment flag: plain_link / your_turn_card')), h('span', { class: 'pill ok' }, last?.local?.rolledOut ? `100% ${last.local.rolledOut}` : 'experiment')),
    h('div', { class: 'flagrow' }, h('div', {}, h('code', {}, 'post_vote_cta_copy'), h('div', { class: 'small muted' }, 'JSON remote config: the words on both arms')), h('span', { class: 'pill mute' }, 'JSON')),
    h('div', { class: 'flagrow' }, h('div', {}, h('code', {}, 'kill_switch'), h('div', { class: 'small muted' }, 'Abuse response: stop new duels (and images) without a redeploy. Voting keeps working.')),
      h('button', { class: `btn sm ${ks.enabled ? 'primary' : 'ghost'}`, type: 'button', onclick: () => admin({ action: 'flag', flag: 'kill_switch', enabled: !ks.enabled }) }, ks.enabled ? 'ON · turn off' : 'off · turn on')),
    h('div', { class: 'flagrow' }, h('div', {}, h('code', {}, 'image_duels'), h('div', { class: 'small muted' }, `Staged rollout of picture duels. ${img.enabled ? `On for ${imgCfg.rollout_percent ?? 0}% of creators` : 'Off'} (live: % set by a Flagsmith segment).`)),
      h('div', { style: 'display:flex;gap:6px;align-items:center' }, pctIn,
        h('button', { class: 'btn sm ghost', type: 'button', onclick: () => admin({ action: 'flag', flag: 'image_duels', enabled: Number(pctIn.value) > 0, value: JSON.stringify({ ...imgCfg, rollout_percent: Number(pctIn.value) }) }) }, 'Set'))));
}

function rollout(l) {
  const winner = h('select', { class: 'input', 'aria-label': 'Winner' }, h('option', { value: l.control }, NAMES[l.control]), h('option', { value: l.variant }, NAMES[l.variant]));
  if (l.decision.call === 'ship_variant') winner.value = l.variant;
  const over = h('input', { type: 'checkbox', id: 'override' });
  fill($('#rollout'), 
    h('h3', {}, 'Human-approved rollout'),
    h('p', { class: 'small', style: 'margin:0' }, 'Sends 100% of voters to one arm via the Flagsmith Admin API, then closes the experiment. Uses the name and passcode above; the audit log records who and when.'),
    l.rolledOut ? h('div', { class: 'banner ok small' }, `Rolled out: ${NAMES[l.rolledOut]} at 100%.`) : null,
    winner,
    h('label', { class: 'small' }, over, ' Override the decision rule (logged as an override)'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => admin({ action: 'rollout', winner: winner.value, override: over.checked }) }, 'Approve rollout'),
    h('p', { class: 'small muted', style: 'margin:0' }, `Rule says now: ${l.decision.label}${l.decision.locked ? ' (locked until the stop time)' : ''}.`));
}

function audit(a) {
  const rows = a.entries || [];
  fill($('#audit'), ...(rows.length ? rows.map((e) => h('div', {}, h('span', { class: 'muted' }, new Date(e.at).toLocaleString()), ' · ', h('b', {}, e.actor || '?'), ' · ',
    e.action === 'winner_rollout' ? `rolled out ${e.winner} to ${e.percent}%${e.override ? ' (override)' : ''} [rule: ${e.decision}]`
      : e.action === 'flag_change' ? `${e.flag}: ${JSON.stringify(e.before?.enabled)} → ${JSON.stringify(e.after?.enabled)}${e.after?.value && e.flag !== 'kill_switch' ? ` ${e.after.value}` : ''}`
        : e.text || e.action, h('span', { class: 'muted' }, ` (${e.via || e.source || ''})`))) : [h('p', { class: 'muted' }, 'No changes yet.')]));
}

async function load() {
  try {
    const r = await api(`/api/lab?source=${source}`);
    last = r;
    arms(r.local); diff(r.local); checks(r.local);
    const fsCall = fsPanel(r.flagsmith, r.mode);
    banner(r.local, fsCall);
    if (!document.activeElement || !['INPUT', 'SELECT'].includes(document.activeElement.tagName)) { flags(r.flags, r.mode); rollout(r.local); }
    audit(r.audit);
  } catch (e) { $('#banner').textContent = e.message; }
}

for (const b of document.querySelectorAll('#tabs button')) b.addEventListener('click', () => {
  source = b.dataset.s;
  for (const x of document.querySelectorAll('#tabs button')) x.classList.toggle('on', x === b);
  load();
});
load();
setInterval(() => { if (!document.hidden) load(); }, 20000);
