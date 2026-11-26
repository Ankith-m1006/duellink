import { boot, api, $, h, shareRow, pct, duelUrl, idFromPath, copy } from './app.js';

const main = $('#main');
const id = idFromPath();
const isNew = new URLSearchParams(location.search).get('new') === '1';
let cfg, timer;

function track(v, leaderColor) {
  const [lo, hi] = v.interval;
  return h('div', {},
    h('div', { class: 'track', 'aria-label': `Likely share of the leader: ${pct(lo)} to ${pct(hi)}` },
      h('div', { class: 'rail' }),
      h('div', { class: 'band', style: `left:${lo * 100}%;width:${(hi - lo) * 100}%;background:${leaderColor}` }),
      h('div', { class: 'mid' }),
      h('div', { class: 'dot', style: `left:${v.share * 100}%;background:${leaderColor}` })),
    h('div', { class: 'ticks' }, h('span', {}, '0%'), h('span', {}, `likely share of the leader: ${pct(lo)} to ${pct(hi)}`), h('span', {}, '100%')));
}

function render(r) {
  const d = r.duel, v = d.verdict, c = d.counts;
  const total = c.a + c.b;
  const leaderColor = v.leader === 'b' ? 'var(--b)' : 'var(--a)';
  const pill = { real: 'ok', likely: 'warn', close: 'mute', tie: 'mute', empty: 'mute' }[v.state];
  const share = h('section', { class: 'stack' },
    h('h3', {}, v.state === 'real' ? 'Want more confidence? Keep sharing.' : 'Get more votes'),
    shareRow(duelUrl(d.id), `${d.title} Tap one, takes 2 seconds:`));

  const kids = [];
  if (isNew && r.isCreator) {
    kids.push(h('section', { class: 'panel stack', style: 'border-color:var(--ink)' },
      h('span', { class: 'pill ok' }, 'Your duel is live'),
      h('h2', {}, 'Send it to 10 people'),
      h('p', { class: 'muted', style: 'margin:0' }, 'They tap one option, no signup. Come back here for the verdict.'),
      h('div', { class: 'linkbox' }, h('input', { class: 'input', value: duelUrl(d.id), readonly: true, onclick: (e) => e.target.select(), 'aria-label': 'Duel link' }),
        h('button', { class: 'btn primary', type: 'button', onclick: () => copy(duelUrl(d.id)) }, 'Copy')),
      shareRow(duelUrl(d.id), `${d.title} Tap one:`, { copy: false }),
      h('p', { class: 'small muted', style: 'margin:0' }, 'Bookmark this page to check the verdict later.')));
  }

  kids.push(h('p', { class: 'small muted', style: 'margin:18px 0 0' }, 'Is your lead real?'), h('h1', { class: 'q', style: 'margin-top:6px' }, d.title));

  const card = h('section', { class: 'panel stack' }, h('div', { class: 'verdict-head' }, h('span', { class: `pill ${pill}` }, v.text.headline), h('span', { class: 'small muted' }, `${total} vote${total === 1 ? '' : 's'}`)));
  if (v.state !== 'empty' && v.leader) {
    card.append(
      h('div', {}, h('div', { class: 'big', style: `color:${leaderColor}` }, pct(v.probability)),
        h('div', { class: 'muted' }, 'chance more people prefer ', h('b', { style: `color:${leaderColor}` }, d[v.leader]))),
      track(v, leaderColor));
  }
  card.append(h('p', { style: 'margin:4px 0 0' }, v.text.body));
  card.append(h('div', { class: `nudge${v.state === 'real' ? ' ok' : ''}` }, h('span', { 'aria-hidden': 'true' }, v.state === 'real' ? '✓' : '→'),
    h('div', {}, h('b', {}, v.needed === 0 ? 'Settled.' : v.needed === 'many' ? 'Very close race.' : v.needed ? `Needs about ${v.needed} more vote${v.needed === 1 ? '' : 's'} to settle.` : 'Needs more votes.'), ' ', v.text.nudge)));
  kids.push(card);

  const t = total || 1;
  kids.push(h('section', { class: 'res' }, ['a', 'b'].map((k) => h('div', { class: `bar ${k}` },
    h('div', { class: 'fill', style: `width:${Math.max(2, (c[k] / t) * 100)}%` }),
    h('div', { class: 'lbl' }, h('span', {}, h('span', { class: 't' }, d[k])), h('b', {}, `${pct(c[k] / t)} · ${c[k]}`))))));
  if (!(isNew && r.isCreator)) kids.push(share);
  if (!r.myVote && !r.isCreator) kids.push(h('p', {}, h('a', { class: 'btn ghost', href: `/d/${d.id}` }, 'Vote on this duel')));
  main.replaceChildren(...kids);
}

async function load() {
  const r = await api(`/api/duel?id=${encodeURIComponent(id || '')}&view=verdict`);
  document.title = `Is the lead real? ${r.duel.title} · DuelLink`;
  const focus = document.activeElement?.tagName === 'INPUT';
  if (!focus) render(r);
}

(async () => {
  try {
    cfg = await boot();
    await load();
    timer = setInterval(() => { if (!document.hidden) load().catch(() => {}); }, 15000);
  } catch (e) {
    clearInterval(timer);
    main.replaceChildren(h('h1', { class: 'q' }, 'Duel not found'), h('p', { class: 'lede' }, e.message), h('a', { class: 'btn primary', href: '/' }, 'Make a duel'));
  }
})();
