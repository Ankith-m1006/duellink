// Shared browser code: identity backup, API calls, Flagsmith SDK (live mode), sharing, small DOM helpers.
// Live mode = the server returned a Flagsmith client key; mock mode = the server plays Flagsmith.

const LS = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode: cookie still works */ } },
};

// ?qa=1 tags this browser as QA traffic (kept out of the real result). ?qa=0 clears it.
const qp = new URLSearchParams(location.search);
if (qp.get('qa') === '1') LS.set('dl_qa', '1');
if (qp.get('qa') === '0') LS.set('dl_qa', '');

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  const backup = LS.get('dl_id');
  if (backup) headers['x-dl-id'] = backup;
  if (LS.get('dl_qa') === '1') headers['x-dl-source'] = 'qa';
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let data = {};
  try { data = await r.json(); } catch { /* empty */ }
  if (!r.ok) { const e = new Error(data.error || `Request failed (${r.status})`); e.status = r.status; e.data = data; throw e; }
  return data;
}

let cfgPromise;
export function boot() {
  cfgPromise ||= api('/api/config').then((cfg) => { if (cfg.id) LS.set('dl_id', cfg.id); return cfg; });
  return cfgPromise;
}

// ---------- Flagsmith (live mode only) ----------
let sdkPromise;
export function flagsmith(cfg) {
  if (cfg.mode !== 'live') return Promise.resolve(null);
  sdkPromise ||= (async () => {
    try {
      const mod = await import('/vendor/flagsmith-12.6.0.mjs');
      const sdk = mod.createFlagsmithInstance ? mod.createFlagsmithInstance() : mod.default;
      const init = { environmentID: cfg.clientKey, enableEvents: true,
        defaultFlags: { [cfg.experimentFlag]: { enabled: true, value: 'plain_link' } } };
      if (cfg.sdkApiUrl) init.api = cfg.sdkApiUrl;
      if (cfg.eventsUrl) init.eventProcessorConfig = { eventsApiUrl: cfg.eventsUrl };
      await sdk.init(init);
      await sdk.identify(cfg.id, { source: cfg.source }); // same stable id as the server cookie
      return sdk;
    } catch (e) {
      console.warn('Flagsmith unavailable, falling back to the server copy', e);
      return null;
    }
  })();
  return sdkPromise;
}

// Called ONLY after an accepted vote. Returns the variant to show.
export async function exposeAfterVote(cfg) {
  let variant;
  const sdk = await flagsmith(cfg);
  if (sdk) {
    const f = sdk.getExperimentFlag(cfg.experimentFlag); // records the exposure in Flagsmith
    variant = f && typeof f.value === 'string' ? f.value : undefined;
  }
  try {
    const r = await api('/api/expose', { method: 'POST', body: { variant } });
    return r.variant;
  } catch { return null; } // not eligible (e.g. your own duel): show no experiment
}

export async function track(cfg, name) {
  const sdk = await flagsmith(cfg);
  if (sdk) { try { sdk.trackEvent(name); await sdk.flushEvents(); } catch (e) { console.warn(e); } }
  if (name === 'create_click') await api('/api/event', { method: 'POST', body: { name } }).catch(() => {});
}

// ---------- DOM + sharing ----------
export const $ = (s, el = document) => el.querySelector(s);
// replaceChildren that skips null/false (the DOM would print them as text)
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = h('div', { class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 1800);
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Link copied'); }
  catch { prompt('Copy this link', text); }
}

export function shareRow(url, text, { copy: withCopy = true } = {}) {
  const wa = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
  const x = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  return h('div', { class: 'share' },
    withCopy ? h('button', { class: 'btn sm primary', type: 'button', onclick: () => copy(url) }, 'Copy link') : null,
    h('a', { class: 'btn sm wa', href: wa, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
    h('a', { class: 'btn sm ghost', href: x, target: '_blank', rel: 'noopener' }, 'Post on X'),
    navigator.share ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => navigator.share({ title: 'DuelLink', text, url }).catch(() => {}) }, 'More…') : null,
  );
}

export const pct = (x) => `${Math.round(x * 100)}%`;
export const duelUrl = (id) => `${location.origin}/d/${id}`;
export const verdictUrl = (id) => `${location.origin}/v/${id}`;
export const idFromPath = () => (location.pathname.match(/\/(?:d|v)\/([a-z0-9]{5,10})/) || [])[1] || new URLSearchParams(location.search).get('id');
