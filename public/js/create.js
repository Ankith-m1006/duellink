import { boot, api, $, track } from './app.js';

const form = $('#create');
const err = $('#err');
const images = { a: null, b: null };
let cfg;

// Prefill from ?title=&a=&b= (used by "Change the options" on the post-vote card).
const q = new URLSearchParams(location.search);
for (const k of ['title', 'a', 'b']) if (q.get(k)) form.elements[k].value = q.get(k).slice(0, k === 'title' ? 90 : 60);

boot().then((c) => {
  cfg = c;
  if (c.kill?.blockNewDuels) { const k = $('#kill'); k.textContent = c.kill.message; k.classList.remove('hidden'); $('#go').disabled = true; }
  if (c.imageDuels) $('#imgwrap').classList.remove('hidden');
}).catch(() => {});

$('#useimg')?.addEventListener('change', (e) => $('#imgpick').classList.toggle('on', e.target.checked));

// Resize to max 640 px JPEG in the browser so uploads stay small.
function shrink(file, maxKb) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 640 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      let qty = 0.8, url = c.toDataURL('image/jpeg', qty);
      while (url.length > maxKb * 1024 * 1.33 && qty > 0.35) { qty -= 0.1; url = c.toDataURL('image/jpeg', qty); }
      URL.revokeObjectURL(img.src);
      resolve(url);
    };
    img.onerror = () => reject(new Error('That file is not an image.'));
    img.src = URL.createObjectURL(file);
  });
}

for (const input of form.querySelectorAll('input[type=file]')) {
  input.addEventListener('change', async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      images[input.dataset.k] = await shrink(f, cfg?.imageMaxKb || 160);
      const lbl = input.parentElement;
      lbl.querySelector('img')?.remove();
      lbl.prepend(Object.assign(document.createElement('img'), { src: images[input.dataset.k], alt: '' }));
    } catch (e) { err.textContent = e.message; }
  });
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.textContent = '';
  const body = { title: form.elements.title.value, a: form.elements.a.value, b: form.elements.b.value };
  if ($('#useimg')?.checked) {
    if (!images.a || !images.b) { err.textContent = 'Add both pictures, or untick the picture option.'; return; }
    body.images = images;
  }
  const btn = $('#go');
  btn.disabled = true; btn.textContent = 'Creating…';
  try {
    const r = await api('/api/duel', { method: 'POST', body });
    if (r.exposed && cfg) await track(cfg, 'duel_published'); // guardrail event for exposed voters
    location.href = `/v/${r.duel.id}?new=1`;
  } catch (e2) {
    err.textContent = e2.message;
    btn.disabled = false; btn.textContent = 'Create my duel link';
  }
});
