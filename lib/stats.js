// All the maths DuelLink uses, in one dependency-free file.
//  1. duelVerdict: "Is your lead real?" for a creator's two-option duel (Beta-Binomial, exact).
//  2. compare: A/B comparison of a conversion metric for the experiment (Monte Carlo, seeded).
//  3. srmCheck: sample-ratio mismatch (chi-square goodness of fit).

// ---------- special functions ----------
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

export function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = LANCZOS[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function betacf(a, b, x) {
  const MAXIT = 500, EPS = 3e-14, FPMIN = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

// Regularized incomplete beta I_x(a, b) = CDF of Beta(a, b) at x.
export function betaCdf(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function betaQuantile(p, a, b) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, a, b) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// Regularized upper incomplete gamma Q(a, x).
export function gammaQ(a, x) {
  if (x <= 0) return 1;
  const gln = lgamma(a);
  if (x < a + 1) {
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 0; n < 500; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 3e-14) break; }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  const FPMIN = 1e-300;
  let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

export const chiSquareSf = (x, df) => gammaQ(df / 2, x / 2);

// ---------- 1. duel verdict ----------
export const SETTLE_AT = 0.95;

// P(true share of the leader > 50%) after `lead` of `total` votes, uniform Beta(1,1) prior.
export function leadProbability(lead, total) {
  return 1 - betaCdf(0.5, lead + 1, total - lead + 1);
}

// Extra votes needed, if the current split holds, before P(lead is real) reaches SETTLE_AT.
// null = exact tie (a split that stays 50/50 never settles); Infinity = more than `cap`.
export function votesToSettle(lead, total, { threshold = SETTLE_AT, cap = 20000 } = {}) {
  if (total === 0) return null;
  if (lead * 2 === total) return null;
  const s = lead / total;
  const ok = (k) => 1 - betaCdf(0.5, lead + k * s + 1, total - lead + k * (1 - s) + 1) >= threshold;
  if (ok(0)) return 0;
  let hi = 1;
  while (!ok(hi)) { hi *= 2; if (hi > cap) return Infinity; }
  let lo = Math.floor(hi / 2);
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ok(mid)) hi = mid; else lo = mid; }
  return hi;
}

export function duelVerdict(a, b) {
  a = Math.max(0, Math.floor(Number(a) || 0)); b = Math.max(0, Math.floor(Number(b) || 0));
  const total = a + b;
  if (total === 0) return { state: 'empty', total, leader: null, probability: null, interval: null, needed: null, share: null };
  const leader = a > b ? 'a' : b > a ? 'b' : null;
  const lead = Math.max(a, b);
  const probability = leader ? leadProbability(lead, total) : 0.5;
  const interval = [betaQuantile(0.025, lead + 1, total - lead + 1), betaQuantile(0.975, lead + 1, total - lead + 1)];
  const needed = leader ? votesToSettle(lead, total) : null;
  let state = 'close';
  if (!leader) state = 'tie';
  else if (probability >= SETTLE_AT) state = 'real';
  else if (probability >= 0.8) state = 'likely';
  return { state, total, leader, probability, interval, needed, share: lead / total };
}

const pct = (x) => `${Math.round(x * 100)}%`;
const votesWord = (n) => `${n} vote${n === 1 ? '' : 's'}`;

// Plain-English verdict. `labels` = { a: 'Option A text', b: 'Option B text' }.
export function verdictText(v, labels = { a: 'A', b: 'B' }) {
  if (v.state === 'empty') return { headline: 'No votes yet', body: 'Share the link. The verdict appears after the first vote.', nudge: 'Send it to 10 people to get started.' };
  const name = v.leader ? `"${labels[v.leader]}"` : '';
  const range = v.interval ? `${pct(v.interval[0])} to ${pct(v.interval[1])}` : '';
  const more = v.needed === Infinity ? 'It would take thousands more votes to settle a lead this small.'
    : v.needed ? `About ${v.needed} more vote${v.needed === 1 ? '' : 's'} at this split would settle it.` : '';
  if (v.state === 'tie') return {
    headline: 'Dead heat',
    body: `${votesWord(v.total)}, split evenly. Nothing to read yet: either option could be preferred.`,
    nudge: 'Reshare to break the tie.' };
  if (v.state === 'real') return {
    headline: 'Yes, the lead is real',
    body: `Based on ${votesWord(v.total)}, there is a ${pct(v.probability)} chance more people prefer ${name}. Its likely share is ${range}, which stays above 50%.`,
    nudge: 'You can stop here, or keep going to see if it holds.' };
  return {
    headline: v.state === 'likely' ? 'Probably real, not settled' : 'Too close to call',
    body: `Based on ${votesWord(v.total)}, there is a ${pct(v.probability)} chance more people prefer ${name}. Its likely share is ${range}. That range still includes 50%, so it could be a tie.`,
    nudge: more || 'Reshare to get more votes.' };
}

// ---------- 2. experiment comparison (variant vs control on a conversion metric) ----------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normal(rand) {
  let u = 0, v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function gamma(shape, rand) { // Marsaglia-Tsang (shape >= 1 here: we add a Beta(1,1) prior)
  if (shape < 1) return gamma(shape + 1, rand) * Math.pow(rand(), 1 / shape);
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = normal(rand); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = rand();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
const betaDraw = (a, b, rand) => { const x = gamma(a, rand), y = gamma(b, rand); return x / (x + y); };

// control/variant = { n: exposed, c: converted }. Beta(1,1) priors.
export function compare(control, variant, { draws = 20000, seed = 42 } = {}) {
  const nA = control.n, cA = Math.min(control.c, nA), nB = variant.n, cB = Math.min(variant.c, nB);
  const rand = mulberry32(seed);
  const diffs = new Float64Array(draws);
  let wins = 0;
  for (let i = 0; i < draws; i++) {
    const a = betaDraw(1 + cA, 1 + nA - cA, rand);
    const b = betaDraw(1 + cB, 1 + nB - cB, rand);
    diffs[i] = b - a;
    if (b > a) wins++;
  }
  diffs.sort();
  const ci = [diffs[Math.floor(draws * 0.025)], diffs[Math.floor(draws * 0.975)]];
  const pA = nA ? cA / nA : 0, pB = nB ? cB / nB : 0;
  return {
    control: { n: nA, c: cA, rate: pA },
    variant: { n: nB, c: cB, rate: pB },
    diff: pB - pA,
    relativeLift: pA > 0 ? (pB - pA) / pA : null,
    winProbability: wins / draws,
    credibleInterval95: ci,
    intervalSpansZero: ci[0] < 0 && ci[1] > 0,
  };
}

// ---------- 3. sample-ratio mismatch ----------
export const SRM_ALPHA = 0.01;
export function srmCheck(observed, weights = observed.map(() => 1)) {
  const total = observed.reduce((s, x) => s + x, 0);
  const wsum = weights.reduce((s, x) => s + x, 0);
  const expected = weights.map((w) => (total * w) / wsum);
  if (total === 0) return { chi2: 0, df: observed.length - 1, p: 1, srm: false, expected, total };
  const chi2 = observed.reduce((s, o, i) => s + (expected[i] > 0 ? (o - expected[i]) ** 2 / expected[i] : 0), 0);
  const df = observed.length - 1;
  const p = chiSquareSf(chi2, df);
  return { chi2, df, p, srm: p < SRM_ALPHA, expected, total };
}
