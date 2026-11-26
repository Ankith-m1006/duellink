// POST /api/event {name: 'create_click'}  conversion mirror (Flagsmith gets trackEvent from the browser)
import { send, readJson } from '../lib/http.js';
import { identify } from '../lib/identity.js';
import { convert } from '../lib/experiment.js';
import { limit } from '../lib/ratelimit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const who = identify(req, res);
  if (!(await limit('event_id', who.id)).ok) return send(res, 429, { error: 'rate limited' });
  const b = await readJson(req);
  if (b.name !== 'create_click') return send(res, 400, { error: 'only create_click is accepted from the browser' });
  send(res, 200, await convert({ id: who.id, name: 'create_click' }));
}
