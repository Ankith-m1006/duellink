// Link previews for WhatsApp / X / Slack / Telegram / LinkedIn / Discord.
// Only crawlers are routed here (by user-agent, see vercel.json and server.mjs); people get the
// normal page. Crawlers never call the experiment, so previews cannot cause exposures.
import { query } from '../lib/http.js';
import { getDuel } from '../lib/duels.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const CRAWLER_RE = /whatsapp|facebookexternalhit|facebot|twitterbot|slackbot|telegrambot|linkedinbot|discordbot|skypeuripreview|embedly|redditbot|googlebot|bingbot|applebot/i;

export default async function handler(req, res) {
  const q = query(req);
  const duel = await getDuel(q.id);
  const host = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  const path = q.kind === 'verdict' ? `/v/${q.id}` : `/d/${q.id}`;
  const title = duel ? (q.kind === 'verdict' ? `Is the lead real? ${duel.title}` : duel.title) : 'DuelLink';
  const desc = duel ? `${duel.a}  vs  ${duel.b}. Tap one, no signup. DuelLink tells you if the lead is real.` : 'Two options, one link, an honest verdict.';
  res.statusCode = duel ? 200 : 404;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="DuelLink">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(host + path)}"><meta property="og:image" content="${esc(host)}/og.png">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(host)}/og.png">
</head><body><a href="${esc(path)}">${esc(title)}</a></body></html>`);
}
