import { boot, api, $, h, exposeAfterVote, track, shareRow, pct, duelUrl, idFromPath, toast } from './app.js';

const main = $('#main');
const id = idFromPath();
let cfg, duel;

function hash(s) { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; }

function optionContent(k) {
  const kids = [h('span', { class: 'tag' }, k.toUpperCase())];
  if (duel.kind === 'image') kids.push(h('img', { src: `/api/image?id=${duel.id}&k=${k}`, alt: duel[k], loading: 'eager' }));
  kids.push(h('span', {}, duel[k]));
  return kids;
}

function renderVote() {
  // Option order is random per voter (stable for the same person), so position does not bias the result.
  const order = hash(`${cfg.id}:${duel.id}`) % 2 ? ['b', 'a'] : ['a', 'b'];
  const choices = h('div', { class: `choices${duel.kind === 'image' ? ' img' : ''}`, role: 'group', 'aria-label': 'Options' },
    order.map((k) => h('button', { class: `choice ${k}`, type: 'button', onclick: () => cast(k) }, optionContent(k))));
  main.replaceChildren(
    h('h1', { class: 'q' }, duel.title),
    choices,
    h('p', { class: 'small muted', style: 'margin-top:14px' }, 'Tap one. Results show after you vote.'),
  );
}

async function cast(k) {
  for (const b of main.querySelectorAll('.choice')) b.disabled = true;
  try {
    const r = await api('/api/vote', { method: 'POST', body: { duelId: duel.id, option: k } });
    duel = r.duel;
    renderResults(r.choice, r.isCreator);
    if (r.eligible) showCta(await exposeAfterVote(cfg));
  } catch (e) {
    toast(e.message);
    for (const b of main.querySelectorAll('.choice')) b.disabled = false;
  }
}

function bars(choice) {
  const t = duel.counts.a + duel.counts.b || 1;
  return h('div', { class: 'res' }, ['a', 'b'].map((k) => {
    const share = duel.counts[k] / t;
    const fill = h('div', { class: 'fill' });
    requestAnimationFrame(() => { fill.style.width = `${Math.max(2, share * 100)}%`; });
    return h('div', { class: `bar ${k}${choice === k ? ' mine' : ''}` }, fill,
      h('div', { class: 'lbl' }, h('span', {}, choice === k ? h('i', { class: 'me' }, 'You') : null, h('span', { class: 't' }, duel[k])), h('b', {}, `${pct(share)} · ${duel.counts[k]}`)));
  }));
}

function renderResults(choice, isCreator) {
  const v = duel.verdict;
  const pill = v.state === 'real' ? 'ok' : v.state === 'likely' ? 'warn' : 'mute';
  main.replaceChildren(
    h('h1', { class: 'q' }, duel.title),
    bars(choice),
    h('div', { class: 'panel stack', style: 'margin-top:16px' },
      h('div', { class: 'verdict-head' }, h('span', { class: `pill ${pill}` }, v.text.headline)),
      h('p', { style: 'margin:8px 0 0' }, v.text.body),
      h('a', { class: 'cta-link', href: `/v/${duel.id}` }, 'See the full verdict →')),
    h('section', { id: 'cta' }),
    h('section', { class: 'stack' }, h('h3', {}, isCreator ? 'Share your duel' : 'Know someone with an opinion?'),
      shareRow(duelUrl(duel.id), `${duel.title} Tap one:`)),
  );
}

// ---------- the experiment: what a voter sees right after voting ----------
function showCta(variant) {
  const slot = $('#cta');
  if (!slot || !variant) return;
  const copy = cfg.copy[variant] || {};
  if (variant === 'your_turn_card') {
    const f = { title: duel.title, a: duel.a, b: duel.b };
    let clicked = false;
    const once = () => { if (!clicked) { clicked = true; track(cfg, 'create_click'); } };
    const err = h('div', { class: 'err' });
    const inputs = ['title', 'a', 'b'].map((k) => h('input', { class: 'input', value: f[k], maxlength: k === 'title' ? 90 : 60, 'aria-label': k === 'title' ? 'Question' : `Option ${k.toUpperCase()}`, style: 'margin-top:8px' }));
    const publish = h('button', { class: 'btn primary full', type: 'button' }, copy.button);
    const card = h('div', { class: 'yourturn', 'data-variant': 'your_turn_card' },
      h('h2', {}, copy.heading),
      h('p', { class: 'muted', style: 'margin:6px 0 0' }, copy.sub),
      h('div', { class: 'preview' }, h('b', {}, f.title), h('span', { class: 'hl-a' }, f.a), h('span', { class: 'muted' }, '  vs  '), h('span', { class: 'hl-b' }, f.b)),
      h('div', { class: 'edit' }, inputs),
      err,
      publish,
      h('p', { style: 'margin:10px 0 0;text-align:center' }, h('button', { class: 'linkbtn small', type: 'button', onclick: () => { once(); card.classList.add('editing'); inputs[1].focus(); } }, copy.edit)));
    publish.addEventListener('click', async () => {
      once();
      publish.disabled = true; publish.textContent = 'Publishing…';
      try {
        const [title, a, b] = inputs.map((i) => i.value);
        const r = await api('/api/duel', { method: 'POST', body: { title, a, b } });
        if (r.exposed) await track(cfg, 'duel_published');
        location.href = `/v/${r.duel.id}?new=1`;
      } catch (e) {
        err.textContent = e.message;
        publish.disabled = false; publish.textContent = copy.button;
      }
    });
    slot.replaceChildren(card);
  } else {
    const a = h('a', { class: 'cta-link', href: '/', 'data-variant': 'plain_link' }, `${copy.link} →`);
    a.addEventListener('click', async (e) => { e.preventDefault(); await track(cfg, 'create_click'); location.href = '/'; });
    slot.replaceChildren(a);
  }
}

(async () => {
  try {
    cfg = await boot();
    const r = await api(`/api/duel?id=${encodeURIComponent(id || '')}&view=vote`);
    duel = r.duel;
    document.title = `${duel.title} · DuelLink`;
    if (r.myVote || r.isCreator) {
      renderResults(r.myVote, r.isCreator);
      if (r.isCreator) $('#cta').replaceChildren(h('p', { class: 'muted small' }, 'This is your duel, so you see the results without voting. Your own vote never counts toward the experiment.'));
      else showCta(await exposeAfterVote(cfg)); // returning voter: same assignment, not a new exposure
    } else renderVote();
  } catch (e) {
    main.replaceChildren(h('h1', { class: 'q' }, 'Duel not found'), h('p', { class: 'lede' }, e.message), h('a', { class: 'btn primary', href: '/' }, 'Make a duel'));
  }
})();
