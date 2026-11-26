// Stable anonymous identity for every visitor (the experiment's unit).
// Primary: a first-party HttpOnly cookie `dl_id` (1 year). Backup: the browser mirrors the id in
// localStorage and sends it as `x-dl-id`, so a dropped cookie does not create a new identity.
// The same id is used for Flagsmith identify(), the exposure and every conversion event.
import crypto from 'node:crypto';
import { cookies, setCookie, isHttps } from './http.js';

export const ID_RE = /^dl_[a-z0-9]{16}$/;
export const SIM_ID_RE = /^sim_[a-z0-9]{1,12}_[0-9]{1,6}$/;
export const newId = () => 'dl_' + crypto.randomBytes(12).toString('hex').slice(0, 16);

// Pure: which id wins. Cookie first, then the localStorage backup, then a new one.
export function pickId({ cookieId, headerId, simId, simAllowed = false, make = newId }) {
  if (simAllowed && simId && SIM_ID_RE.test(simId)) return { id: simId, isNew: false, from: 'sim' };
  if (cookieId && ID_RE.test(cookieId)) return { id: cookieId, isNew: false, from: 'cookie' };
  if (headerId && ID_RE.test(headerId)) return { id: headerId, isNew: false, from: 'backup' };
  return { id: make(), isNew: true, from: 'new' };
}

export const simAllowed = () => process.env.ALLOW_SIM_TRAFFIC === '1' || !process.env.FLAGSMITH_CLIENT_KEY;

// Pure: traffic source tag. sim only from scripts where allowed; qa sticks via cookie.
export function pickSource({ header, cookie, simAllowed: sa = false }) {
  if (header === 'sim' && sa) return 'sim';
  if (header === 'qa' || cookie === 'qa') return 'qa';
  return 'real';
}

export function identify(req, res) {
  const c = cookies(req);
  const sa = simAllowed();
  const picked = pickId({ cookieId: c.dl_id, headerId: req.headers['x-dl-id'], simId: req.headers['x-dl-sim-id'], simAllowed: sa });
  const source = pickSource({ header: req.headers['x-dl-source'], cookie: c.dl_src, simAllowed: sa });
  if (res && picked.from !== 'sim') {
    if (picked.from !== 'cookie') setCookie(res, 'dl_id', picked.id, { secure: isHttps(req) });
    if (source === 'qa' && c.dl_src !== 'qa') setCookie(res, 'dl_src', 'qa', { secure: isHttps(req) });
  }
  return { id: picked.id, source, isNew: picked.isNew };
}
