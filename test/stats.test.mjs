import test from 'node:test';
import assert from 'node:assert/strict';
import { betaCdf, betaQuantile, leadProbability, votesToSettle, duelVerdict, verdictText, compare, srmCheck, chiSquareSf } from '../lib/stats.js';

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);

test('betaCdf matches closed forms', () => {
  close(betaCdf(0.5, 1, 1), 0.5);              // uniform
  close(betaCdf(0.3, 2, 1), 0.09);             // x^2
  close(betaCdf(0.3, 1, 2), 1 - 0.7 ** 2);     // 1-(1-x)^2
  close(betaCdf(0.5, 5, 5), 0.5);              // symmetric
  close(betaQuantile(0.5, 3, 3), 0.5, 1e-9);
});

test('lead probability: 7 vs 5 is not settled, 30 vs 10 is', () => {
  // 7 of 12: P(share > .5) under Beta(8,6)
  const p = leadProbability(7, 12);
  assert.ok(p > 0.65 && p < 0.8, `p=${p}`);
  assert.ok(leadProbability(30, 40) > 0.99);
  close(leadProbability(5, 10), 0.5);
});

test('votesToSettle: zero when settled, null on a tie, monotone in margin', () => {
  assert.equal(votesToSettle(30, 40), 0);
  assert.equal(votesToSettle(5, 10), null);
  const k = votesToSettle(7, 12);
  assert.ok(k > 20 && k < 200, `k=${k}`);
  // after adding k votes at the same split, the probability crosses 95%
  const s = 7 / 12;
  assert.ok(1 - betaCdf(0.5, 7 + k * s + 1, 5 + k * (1 - s) + 1) >= 0.95);
  assert.ok(1 - betaCdf(0.5, 7 + (k - 1) * s + 1, 5 + (k - 1) * (1 - s) + 1) < 0.95);
  assert.ok(votesToSettle(9, 12) < k, 'bigger margin settles sooner');
  assert.equal(votesToSettle(501, 1000), Infinity);
});

test('duelVerdict states and plain-English text', () => {
  assert.equal(duelVerdict(0, 0).state, 'empty');
  assert.equal(duelVerdict(4, 4).state, 'tie');
  const v = duelVerdict(7, 5);
  assert.equal(v.leader, 'a');
  assert.equal(v.state, 'close');
  assert.ok(v.interval[0] < 0.5 && v.interval[1] > 0.5);
  assert.equal(duelVerdict(2, 20).leader, 'b');
  assert.equal(duelVerdict(2, 20).state, 'real');
  const t = verdictText(v, { a: 'Ship it', b: 'Wait' });
  assert.match(t.headline, /Too close/);
  assert.match(t.body, /"Ship it"/);
  assert.match(t.nudge, /more vote/);
  assert.match(verdictText(duelVerdict(20, 2), { a: 'X', b: 'Y' }).headline, /real/);
});

test('compare: clear win, no effect, deterministic', () => {
  const win = compare({ n: 300, c: 30 }, { n: 300, c: 75 });
  assert.ok(win.winProbability > 0.99);
  assert.ok(win.credibleInterval95[0] > 0);
  const flat = compare({ n: 200, c: 20 }, { n: 200, c: 21 });
  assert.ok(flat.intervalSpansZero);
  assert.deepEqual(compare({ n: 50, c: 5 }, { n: 50, c: 8 }), compare({ n: 50, c: 5 }, { n: 50, c: 8 }));
});

test('SRM check: even split passes, lopsided split fails', () => {
  close(chiSquareSf(3.841459, 1), 0.05, 1e-4);
  assert.equal(srmCheck([150, 150]).srm, false);
  assert.equal(srmCheck([150, 150]).p, 1);
  assert.equal(srmCheck([160, 140]).srm, false);
  const bad = srmCheck([200, 100]);
  assert.equal(bad.srm, true);
  assert.ok(bad.p < 1e-6);
  assert.equal(srmCheck([0, 0]).srm, false);
  assert.equal(srmCheck([90, 210], [30, 70]).srm, false, 'respects unequal weights');
});
