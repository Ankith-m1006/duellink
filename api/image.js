// GET /api/image?id=<duel>&k=a|b  serves an image duel's picture (stored as a small data URL).
import { query } from '../lib/http.js';
import { getImages } from '../lib/duels.js';

export default async function handler(req, res) {
  const q = query(req);
  const imgs = /^[a-z0-9]{5,10}$/.test(q.id || '') && ['a', 'b'].includes(q.k) ? await getImages(q.id) : null;
  const m = imgs && String(imgs[q.k] || '').match(/^data:(image\/[a-z]+);base64,(.+)$/);
  if (!m) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('Content-Type', m[1]);
  res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
  res.end(Buffer.from(m[2], 'base64'));
}
