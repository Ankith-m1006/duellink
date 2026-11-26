// Tiny key-value store with two backends:
//  - memory (default: local dev / mock mode)
//  - Upstash Redis over its REST API (Vercel). Reads either
//      UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN   (Upstash console)
//    or KV_REST_API_URL + KV_REST_API_TOKEN                (Vercel Marketplace "Upstash for Redis")
// Only the Redis commands the app needs. If Upstash errors, the call throws; nothing silently
// falls back to a different backend.

export function memoryStore() {
  const g = globalThis;
  const m = () => (g.__dlMem ||= { sets: new Map(), hashes: new Map(), lists: new Map(), kv: new Map(), exp: new Map() });
  const alive = (k) => { const e = m().exp.get(k); if (e && e < Date.now()) { for (const b of ['sets', 'hashes', 'lists', 'kv']) m()[b].delete(k); m().exp.delete(k); } };
  const get = (bucket, k, make) => { alive(k); const b = m()[bucket]; if (!b.has(k)) b.set(k, make()); return b.get(k); };
  const set = (k) => get('sets', k, () => new Set());
  const hash = (k) => get('hashes', k, () => new Map());
  const list = (k) => get('lists', k, () => []);
  return {
    kind: 'memory',
    async sadd(k, v) { const s = set(k); const had = s.has(v); s.add(v); return had ? 0 : 1; },
    async scard(k) { return set(k).size; },
    async sismember(k, v) { return set(k).has(v) ? 1 : 0; },
    async hincrby(k, f, n = 1) { const h = hash(k); const v = Number(h.get(f) || 0) + n; h.set(f, v); return v; },
    async hgetall(k) { return Object.fromEntries(hash(k)); },
    async hset(k, f, v) { hash(k).set(f, v); return 1; },
    async hsetnx(k, f, v) { const h = hash(k); if (h.has(f)) return 0; h.set(f, v); return 1; },
    async hget(k, f) { const h = hash(k); return h.has(f) ? h.get(f) : null; },
    async lpush(k, v, max = 200) { const l = list(k); l.unshift(v); if (l.length > max) l.length = max; return l.length; },
    async lrange(k, n = 50) { return list(k).slice(0, n); },
    async get(k) { alive(k); return m().kv.has(k) ? m().kv.get(k) : null; },
    async set(k, v, { nx = false, ex } = {}) {
      alive(k);
      if (nx && m().kv.has(k)) return null;
      m().kv.set(k, v);
      if (ex) m().exp.set(k, Date.now() + ex * 1000);
      return 'OK';
    },
    async incr(k, ttlSeconds) {
      alive(k);
      const v = Number(m().kv.get(k) || 0) + 1;
      m().kv.set(k, v);
      if (v === 1 && ttlSeconds) m().exp.set(k, Date.now() + ttlSeconds * 1000);
      return v;
    },
    async reset() { g.__dlMem = undefined; },
  };
}

export function upstashStore({ url, token, fetchImpl = globalThis.fetch }) {
  const base = url.replace(/\/$/, '');
  async function cmd(...args) {
    const r = await fetchImpl(base, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args.map(String)),
    });
    let j;
    try { j = await r.json(); } catch { throw new Error(`upstash: HTTP ${r.status} (non-JSON response)`); }
    if (!r.ok || j.error) throw new Error(`upstash: ${j.error || `HTTP ${r.status}`}`);
    return j.result;
  }
  return {
    kind: 'upstash',
    cmd,
    sadd: (k, v) => cmd('SADD', k, v).then(Number),
    scard: (k) => cmd('SCARD', k).then(Number),
    sismember: (k, v) => cmd('SISMEMBER', k, v).then(Number),
    hincrby: (k, f, n = 1) => cmd('HINCRBY', k, f, n).then(Number),
    async hgetall(k) {
      const arr = (await cmd('HGETALL', k)) || [];
      const o = {};
      for (let i = 0; i < arr.length; i += 2) o[arr[i]] = arr[i + 1];
      return o;
    },
    hset: (k, f, v) => cmd('HSET', k, f, v).then(Number),
    hsetnx: (k, f, v) => cmd('HSETNX', k, f, v).then(Number),
    hget: (k, f) => cmd('HGET', k, f),
    async lpush(k, v, max = 200) { const n = await cmd('LPUSH', k, v); await cmd('LTRIM', k, 0, max - 1); return Math.min(Number(n), max); },
    lrange: (k, n = 50) => cmd('LRANGE', k, 0, n - 1).then((x) => x || []),
    get: (k) => cmd('GET', k),
    set: (k, v, { nx = false, ex } = {}) => cmd('SET', k, v, ...(nx ? ['NX'] : []), ...(ex ? ['EX', ex] : [])),
    async incr(k, ttlSeconds) {
      const v = Number(await cmd('INCR', k));
      if (v === 1 && ttlSeconds) await cmd('EXPIRE', k, ttlSeconds);
      return v;
    },
    async reset() { /* never wipe a shared store from code */ },
  };
}

export function storeFromEnv(env = process.env, fetchImpl) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return url && token ? upstashStore({ url, token, fetchImpl }) : memoryStore();
}

export const store = storeFromEnv();

export const parse = (raw) => {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return null; }
};
