// POST /api/vote {duelId, option: 'a'|'b'}  one vote per identity per duel, rate limited per IP hash
import { send, readJson, ipHash } from '../lib/http.js';
import { identify } from '../lib/identity.js';
import { vote } from '../lib/duels.js';
import { limit } from '../lib/ratelimit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const who = identify(req, res);
  // sim traffic (only accepted in Development / mock) comes from one machine, so it skips IP limits
  const rl = who.source === 'sim' ? { ok: true } : await limit('vote_ip', ipHash(req));
  if (!rl.ok) return send(res, 429, { error: 'Too many votes from this network. Try again in a minute.' });
  const b = await readJson(req);
  const r = await vote({ duelId: String(b.duelId || ''), voter: who.id, option: b.option });
  if (!r.ok) return send(res, r.status || 400, { error: r.error });
  send(res, 200, { ...r, id: who.id, source: who.source });
}
