// Identity stability, vote rules, exposure rules, decision rule, content filter.
// Runs fully in mock mode with the in-memory store.
import test from 'node:test';
import assert from 'node:assert/strict';

delete process.env.FLAGSMITH_CLIENT_KEY;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.KV_REST_API_URL;

const { pickId, pickSource, newId, ID_RE } = await import('../lib/identity.js');
const { store } = await import('../lib/store.js');
const { validateDuel, createDuel, vote } = await import('../lib/duels.js');
const { expose, convert, summary } = await import('../lib/experiment.js');
const { decide } = await import('../lib/decision.js');
const { compare, srmCheck } = await import('../lib/stats.js');
const { checkText } = await import('../lib/filter.js');
const { mockVariant, setFlag } = await import('../lib/flagsmith.js');

test('id: cookie wins, backup restores, junk is replaced, ids are well-formed', () => {
  const id = newId();
  assert.match(id, ID_RE);
  assert.deepEqual(pickId({ cookieId: id, headerId: newId() }), { id, isNew: false, from: 'cookie' });
  assert.deepEqual(pickId({ cookieId: undefined, headerId: id }), { id, isNew: false, from: 'backup' });
  const fresh = pickId({ cookieId: 'not-an-id', headerId: '<script>', make: () => 'dl_aaaaaaaaaaaaaaaa' });
  assert.equal(fresh.id, 'dl_aaaaaaaaaaaaaaaa');
  assert.equal(fresh.isNew, true);
  // same input -> same id, every time (stability)
  for (let i = 0; i < 5; i++) assert.equal(pickId({ cookieId: id }).id, id);
  // sim ids only where sim traffic is allowed
  assert.equal(pickId({ simId: 'sim_run1_7', simAllowed: false, make: () => 'dl_bbbbbbbbbbbbbbbb' }).id, 'dl_bbbbbbbbbbbbbbbb');
  assert.equal(pickId({ simId: 'sim_run1_7', simAllowed: true }).id, 'sim_run1_7');
});

test('source tag: real by default, qa sticks, sim only when allowed', () => {
  assert.equal(pickSource({}), 'real');
  assert.equal(pickSource({ header: 'qa' }), 'qa');
  assert.equal(pickSource({ cookie: 'qa' }), 'qa');
  assert.equal(pickSource({ header: 'sim', simAllowed: false }), 'real');
  assert.equal(pickSource({ header: 'sim', simAllowed: true }), 'sim');
});

test('mock assignment is stable and close to 50/50', () => {
  const id = newId();
  assert.equal(mockVariant(id), mockVariant(id));
  let b = 0;
  for (let i = 0; i < 4000; i++) if (mockVariant(`dl_${String(i).padStart(16, '0')}`) === 'your_turn_card') b++;
  assert.ok(b > 1800 && b < 2200, `b=${b}`);
});

test('duel validation', () => {
  assert.equal(validateDuel({ title: 'Which name?', a: 'Nova', b: 'Orbit' }).ok, true);
  assert.equal(validateDuel({ title: 'x', a: 'A', b: 'B' }).ok, false);
  assert.equal(validateDuel({ title: 'Which name?', a: 'Same', b: 'same' }).ok, false);
  assert.equal(validateDuel({ title: 'Which name?', a: '', b: 'B' }).ok, false);
  assert.equal(validateDuel({ title: 'Which name?', a: 'A'.repeat(61), b: 'B' }).ok, false);
  assert.equal(validateDuel({ title: 'Call me 98765 43210', a: 'A', b: 'B' }).ok, false);
});

test('content filter: blocks slurs with letter swaps, links, emails; allows normal text', () => {
  assert.equal(checkText('Which logo for my startup?').ok, true);
  assert.equal(checkText('Scunthorpe united').ok, true, 'no substring false positive for short words');
  assert.equal(checkText('you are a b1tch').ok, false);
  assert.equal(checkText('visit https://spam.example').ok, false);
  assert.equal(checkText('mail me a@b.co').ok, false);
});

test('votes: one per identity per duel; creator is not eligible for exposure', async () => {
  await store.reset();
  const creator = newId(), v1 = newId(), v2 = newId();
  const c = await createDuel({ creator, source: 'real', title: 'Which title?', a: 'Short', b: 'Long' });
  assert.equal(c.ok, true);
  const id = c.duel.id;
  const r1 = await vote({ duelId: id, voter: v1, option: 'a' });
  assert.equal(r1.fresh, true);
  assert.equal(r1.eligible, true);
  const again = await vote({ duelId: id, voter: v1, option: 'b' });
  assert.equal(again.fresh, false, 'second vote ignored');
  assert.equal(again.choice, 'a', 'first choice kept');
  assert.deepEqual(again.duel.counts, { a: 1, b: 0 });
  await vote({ duelId: id, voter: v2, option: 'b' });
  const own = await vote({ duelId: id, voter: creator, option: 'a' });
  assert.equal(own.isCreator, true);
  assert.equal(own.eligible, false);
  assert.deepEqual(own.duel.counts, { a: 2, b: 1 });
  assert.equal((await vote({ duelId: id, voter: v2, option: 'c' })).ok, false);
  assert.equal((await vote({ duelId: 'nope1', voter: v2, option: 'a' })).ok, false);
  // exposure only after a vote on someone else's duel
  assert.equal((await expose({ id: creator, source: 'real' })).ok, false);
  assert.equal((await expose({ id: newId(), source: 'real' })).ok, false, 'no vote, no exposure');
  const e1 = await expose({ id: v1, source: 'real' });
  assert.equal(e1.ok, true);
  const e1b = await expose({ id: v1, source: 'real', variant: e1.variant === 'plain_link' ? 'your_turn_card' : 'plain_link' });
  assert.equal(e1b.variant, e1.variant, 'first assignment is kept');
  // conversions only for exposed ids, once per id
  assert.equal((await convert({ id: v1, name: 'create_click' })).ok, true);
  await convert({ id: v1, name: 'create_click' });
  assert.equal((await convert({ id: newId(), name: 'create_click' })).ok, false);
  const s = await summary('real', { now: Date.parse('2026-11-27T00:00:00Z') });
  assert.equal(s.primary.control.n + s.primary.variant.n, 1);
  assert.equal(s.primary.control.c + s.primary.variant.c, 1);
  assert.equal(s.warnings.variant_changed, 1);
  assert.equal(s.warnings.unexposed_create_click, 1);
  assert.equal(s.decision.locked, true, 'decision locked before the stop time');
});

test('kill switch blocks new duels without a redeploy', async () => {
  await store.reset();
  await setFlag('kill_switch', { enabled: true }, 'test');
  const r = await createDuel({ creator: newId(), source: 'real', title: 'Which one?', a: 'A', b: 'B' });
  assert.equal(r.ok, false);
  assert.equal(r.kill, true);
  await setFlag('kill_switch', { enabled: false }, 'test');
  assert.equal((await createDuel({ creator: newId(), source: 'real', title: 'Which one?', a: 'A', b: 'B' })).ok, true);
});

test('image duels are refused while the image flag is off', async () => {
  await store.reset();
  const img = 'data:image/jpeg;base64,AAAA';
  const r = await createDuel({ creator: newId(), source: 'real', title: 'Which logo?', a: 'Blue', b: 'Red', images: { a: img, b: img } });
  assert.equal(r.ok, false);
  assert.equal(r.status, 403);
  await setFlag('image_duels', { enabled: true, value: JSON.stringify({ rollout_percent: 100, max_kb: 160 }) }, 'test');
  const ok = await createDuel({ creator: newId(), source: 'real', title: 'Which logo?', a: 'Blue', b: 'Red', images: { a: img, b: img } });
  assert.equal(ok.ok, true);
  assert.equal(ok.duel.kind, 'image');
});

test('decision rule', () => {
  const even = srmCheck([300, 300]);
  const after = { now: Date.parse('2026-11-30T00:00:00Z'), stopAt: '2026-11-29T15:00:00+05:30' };
  const win = compare({ n: 300, c: 30 }, { n: 300, c: 66 });
  const gOk = compare({ n: 300, c: 12 }, { n: 300, c: 20 });
  const gBad = compare({ n: 300, c: 30 }, { n: 300, c: 8 });
  assert.equal(decide({ primary: win, guardrail: gOk, srm: even, ...after }).call, 'ship_variant');
  assert.equal(decide({ primary: win, guardrail: gBad, srm: even, ...after }).call, 'keep_control_guardrail');
  assert.equal(decide({ primary: compare({ n: 300, c: 30 }, { n: 300, c: 33 }), guardrail: gOk, srm: even, ...after }).call, 'inconclusive');
  assert.equal(decide({ primary: compare({ n: 300, c: 66 }, { n: 300, c: 30 }), guardrail: gOk, srm: even, ...after }).call, 'keep_control');
  assert.equal(decide({ primary: win, guardrail: gOk, srm: srmCheck([400, 200]), ...after }).call, 'invalid_srm');
  const before = decide({ primary: win, guardrail: gOk, srm: even, now: Date.parse('2026-11-28T00:00:00Z'), stopAt: after.stopAt });
  assert.equal(before.locked, true);
  const small = decide({ primary: compare({ n: 50, c: 2 }, { n: 50, c: 15 }), guardrail: gOk, srm: srmCheck([50, 50]), ...after });
  assert.equal(small.underpowered, true);
});
