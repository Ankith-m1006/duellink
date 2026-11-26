// POST /api/expose {variant?}  called by the browser right AFTER an accepted vote (never on page load).
// Live: variant comes from Flagsmith getExperimentFlag (which already sent the exposure to Flagsmith).
// Mock: the server assigns the variant. Either way our local copy records the exposure once.
import { send, readJson } from '../lib/http.js';
import { identify } from '../lib/identity.js';
import { expose } from '../lib/experiment.js';
import { limit } from '../lib/ratelimit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const who = identify(req, res);
  if (who.source !== 'sim' && !(await limit('event_id', who.id)).ok) return send(res, 429, { error: 'rate limited' });
  const b = await readJson(req);
  const r = await expose({ id: who.id, source: who.source, variant: b.variant });
  send(res, r.ok ? 200 : 409, r);
}
