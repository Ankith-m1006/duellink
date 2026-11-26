// POST /api/admin  human-in-the-loop actions from /lab. Needs ADMIN_PASSCODE (and a name for the log).
//  {action:'flag', flag:'kill_switch'|'image_duels', enabled, value?}   moderation response, no redeploy
//  {action:'rollout', winner, override?}                                approved winner rollout (100%)
import { send, readJson, passcodeOk, ipHash } from '../lib/http.js';
import { setFlag, rolloutWinner } from '../lib/flagsmith.js';
import { summary } from '../lib/experiment.js';
import { limit } from '../lib/ratelimit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!(await limit('admin_ip', ipHash(req))).ok) return send(res, 429, { error: 'Too many attempts. Wait 10 minutes.' });
  const b = await readJson(req);
  if (!passcodeOk(req, b)) return send(res, 401, { error: 'Wrong passcode.' });
  const actor = String(b.actor || '').replace(/[^\w .@-]/g, '').slice(0, 40).trim();
  if (!actor) return send(res, 400, { error: 'Type your name: every approval is logged with who and when.' });
  try {
    if (b.action === 'flag') {
      if (!['kill_switch', 'image_duels'].includes(b.flag)) return send(res, 400, { error: 'Only kill_switch and image_duels can be changed here.' });
      const entry = await setFlag(b.flag, { enabled: Boolean(b.enabled), value: typeof b.value === 'string' ? b.value : undefined }, actor);
      return send(res, 200, { ok: true, entry });
    }
    if (b.action === 'rollout') {
      const s = await summary('real');
      const call = s.decision.call;
      const agrees = (call === 'ship_variant' && b.winner === s.variant) || (call !== 'ship_variant' && call !== 'invalid_srm' && b.winner === s.control);
      if ((!agrees || s.decision.locked) && !b.override) {
        const why = s.decision.locked ? 'The decision is locked until the stop time.' : `The decision rule says: ${s.decision.label}.`;
        return send(res, 409, { error: `${why} Tick the override box to roll out anyway (it is logged).`, decision: call });
      }
      const entry = await rolloutWinner(b.winner, actor, { decision: call, override: b.override });
      return send(res, 200, { ok: true, entry });
    }
    return send(res, 400, { error: 'unknown action' });
  } catch (e) {
    return send(res, 502, { error: String(e.message || e) });
  }
}
