// Duels: create, read, vote. One vote per identity per duel; creators are never exposed to the
// experiment on their own duel.
import crypto from 'node:crypto';
import { store, parse } from './store.js';
import { checkText } from './filter.js';
import { killSwitch, identityFlags, jsonValue } from './flagsmith.js';
import { duelVerdict, verdictText } from './stats.js';

export const LIMITS = { title: [3, 90], option: [1, 60], votesPerDuel: 10000 };
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const newDuelId = () => Array.from(crypto.randomBytes(7), (b) => ALPHABET[b % ALPHABET.length]).join('');
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

// Pure validation (tested). Returns { ok, error, duel }.
export function validateDuel({ title, a, b }) {
  title = clean(title); a = clean(a); b = clean(b);
  if (title.length < LIMITS.title[0]) return { ok: false, error: 'Ask a question (at least 3 characters).' };
  if (title.length > LIMITS.title[1]) return { ok: false, error: `Keep the question under ${LIMITS.title[1]} characters.` };
  for (const [k, v] of [['A', a], ['B', b]]) {
    if (v.length < LIMITS.option[0]) return { ok: false, error: `Option ${k} is empty.` };
    if (v.length > LIMITS.option[1]) return { ok: false, error: `Option ${k} is longer than ${LIMITS.option[1]} characters.` };
  }
  if (a.toLowerCase() === b.toLowerCase()) return { ok: false, error: 'The two options are the same.' };
  for (const v of [title, a, b]) { const c = checkText(v); if (!c.ok) return { ok: false, error: c.reason }; }
  return { ok: true, duel: { title, a, b } };
}

const IMG_RE = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;

export async function createDuel({ creator, source, title, a, b, images }) {
  const ks = await killSwitch();
  if (ks.blockNewDuels) return { ok: false, status: 503, error: ks.message, kill: true };
  const v = validateDuel({ title, a, b });
  if (!v.ok) return { ok: false, status: 400, error: v.error };
  let kind = 'text';
  if (images && (images.a || images.b)) {
    const flags = await identityFlags(creator, { source });
    const cfg = jsonValue(flags.image_duels?.value, {});
    if (!flags.image_duels?.enabled || ks.blockImages) return { ok: false, status: 403, error: 'Image duels are not switched on for you yet.' };
    const max = Math.round((Number(cfg.max_kb) || 160) * 1024 * 1.37);
    for (const k of ['a', 'b']) {
      if (!IMG_RE.test(images[k] || '')) return { ok: false, status: 400, error: `Image ${k.toUpperCase()} is missing or not an image.` };
      if (images[k].length > max) return { ok: false, status: 413, error: `Image ${k.toUpperCase()} is too large.` };
    }
    kind = 'image';
  }
  let id = null;
  const duel = { ...v.duel, kind, creator, source, createdAt: new Date().toISOString() };
  for (let i = 0; i < 5 && !id; i++) {
    const tryId = newDuelId();
    if (await store.set(`duel:${tryId}`, JSON.stringify({ id: tryId, ...duel }), { nx: true })) id = tryId;
  }
  if (!id) return { ok: false, status: 500, error: 'Could not create a duel id, try again.' };
  if (kind === 'image') await store.set(`duel:${id}:img`, JSON.stringify({ a: images.a, b: images.b }));
  await store.lpush(`creator:${creator}`, id, 50);
  await store.hincrby('stats:duels', source, 1);
  return { ok: true, duel: { id, ...duel } };
}

export async function getDuel(id) {
  if (!/^[a-z0-9]{5,10}$/.test(String(id || ''))) return null;
  return parse(await store.get(`duel:${id}`));
}

export async function getImages(id) { return parse(await store.get(`duel:${id}:img`)); }

export async function counts(id) {
  const h = await store.hgetall(`duel:${id}:votes`);
  return { a: Number(h.a || 0), b: Number(h.b || 0) };
}

export async function myVote(id, voter) { return store.hget(`duel:${id}:voters`, voter); }

export function publicDuel(duel, c, { showCounts }) {
  const out = { id: duel.id, title: duel.title, a: duel.a, b: duel.b, kind: duel.kind, createdAt: duel.createdAt };
  if (showCounts) {
    const v = duelVerdict(c.a, c.b);
    out.counts = c;
    out.verdict = { ...v, needed: v.needed === Infinity ? 'many' : v.needed, text: verdictText(v, { a: duel.a, b: duel.b }) };
  }
  return out;
}

export async function vote({ duelId, voter, option }) {
  const duel = await getDuel(duelId);
  if (!duel) return { ok: false, status: 404, error: 'This duel does not exist.' };
  if (!['a', 'b'].includes(option)) return { ok: false, status: 400, error: 'Pick option a or b.' };
  const before = await counts(duelId);
  if (before.a + before.b >= LIMITS.votesPerDuel) return { ok: false, status: 429, error: 'This duel is full.' };
  const fresh = await store.hsetnx(`duel:${duelId}:voters`, voter, option);
  if (fresh) await store.hincrby(`duel:${duelId}:votes`, option, 1);
  const isCreator = voter === duel.creator;
  // Eligible for the post-vote experiment: a real vote on someone else's duel.
  if (fresh && !isCreator) await store.set(`elig:${voter}`, duelId);
  const c = await counts(duelId);
  const choice = fresh ? option : await myVote(duelId, voter);
  return { ok: true, fresh: Boolean(fresh), choice, isCreator, eligible: !isCreator && Boolean(await store.get(`elig:${voter}`)), duel: publicDuel(duel, c, { showCounts: true }) };
}
