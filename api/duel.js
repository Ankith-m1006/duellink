// GET  /api/duel?id=..&view=vote|verdict   read a duel (counts only after you voted, or on the verdict view)
// POST /api/duel {title,a,b,images?}        create a duel
import { send, readJson, query, ipHash } from '../lib/http.js';
import { identify } from '../lib/identity.js';
import { createDuel, getDuel, counts, myVote, publicDuel } from '../lib/duels.js';
import { convert } from '../lib/experiment.js';
import { limit } from '../lib/ratelimit.js';

export default async function handler(req, res) {
  const who = identify(req, res);
  if (req.method === 'GET') {
    const q = query(req);
    const duel = await getDuel(q.id);
    if (!duel) return send(res, 404, { error: 'This duel does not exist (or the link was cut short).' });
    const mine = await myVote(duel.id, who.id);
    const isCreator = duel.creator === who.id;
    const showCounts = q.view === 'verdict' || Boolean(mine) || isCreator;
    return send(res, 200, { duel: publicDuel(duel, await counts(duel.id), { showCounts }), myVote: mine, isCreator });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST' });
  const body = await readJson(req);
  if (body.__tooLarge) return send(res, 413, { error: 'Too large. Try smaller images.' });
  for (const [kind, key] of who.source === 'sim' ? [] : [['create_id', who.id], ['create_ip', ipHash(req)]]) {
    const r = await limit(kind, key);
    if (!r.ok) return send(res, 429, { error: 'Slow down a little: too many new duels. Try again in a few minutes.' });
  }
  const r = await createDuel({ creator: who.id, source: who.source, title: body.title, a: body.a, b: body.b, images: body.images });
  if (!r.ok) return send(res, r.status || 400, { error: r.error, kill: r.kill || false });
  // Guardrail metric: a duel published by a voter who was exposed to the experiment.
  const conv = await convert({ id: who.id, name: 'duel_published' });
  send(res, 200, { duel: publicDuel(r.duel, { a: 0, b: 0 }, { showCounts: true }), exposed: conv.ok, variant: conv.variant || null });
}
