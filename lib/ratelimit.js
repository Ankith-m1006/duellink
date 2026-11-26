// Fixed-window rate limits in the shared store. Returns { ok, retryAfter }.
import { store } from './store.js';

export const LIMITS = {
  vote_ip: { max: 40, window: 60 },        // votes per minute per salted IP hash
  create_id: { max: 6, window: 600 },      // new duels per 10 min per identity
  create_ip: { max: 25, window: 3600 },    // new duels per hour per salted IP hash
  event_id: { max: 60, window: 60 },       // experiment events per minute per identity
  admin_ip: { max: 10, window: 600 },      // passcode attempts per 10 min
};

export async function limit(kind, key) {
  const l = LIMITS[kind];
  const win = Math.floor(Date.now() / 1000 / l.window);
  const n = await store.incr(`rl:${kind}:${key}:${win}`, l.window + 5);
  return n <= l.max ? { ok: true } : { ok: false, retryAfter: l.window };
}
