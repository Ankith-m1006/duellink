// Basic content filter for duel text. It is a first line of defence, not real moderation:
// the kill switch flag (no redeploy) is the response to an abuse spike.
// Blocks: a short list of slurs / explicit words (with common letter swaps), links,
// email addresses and phone numbers (doxxing).
const WORDS = [
  'fuck', 'fucker', 'motherfucker', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'whore', 'slut', 'bastard',
  'nigger', 'nigga', 'faggot', 'fag', 'retard', 'chink', 'spic', 'kike', 'tranny', 'paki',
  'porn', 'nude', 'nudes', 'rape', 'rapist', 'kys', 'killyourself',
  'chutiya', 'madarchod', 'behenchod', 'bhenchod', 'randi', 'gandu', 'bhosdi', 'lauda', 'loda',
];
const SWAPS = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b' };

export function normalise(text) {
  return String(text || '').toLowerCase().replace(/[0-9!@$]/g, (c) => SWAPS[c] || c).normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

export function checkText(text) {
  const raw = String(text || '');
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|xyz|ru|in|ly|co)\b/i.test(raw)) return { ok: false, reason: 'Links are not allowed in duels.' };
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(raw)) return { ok: false, reason: 'Email addresses are not allowed.' };
  if (/(\+?\d[\s-]?){10,}/.test(raw)) return { ok: false, reason: 'Phone numbers are not allowed.' };
  const n = normalise(raw);
  const tokens = n.split(/[^a-z]+/).filter(Boolean);
  const squashed = n.replace(/[^a-z]/g, '').replace(/(.)\1{2,}/g, '$1$1');
  for (const w of WORDS) {
    if (tokens.includes(w) || tokens.includes(w + 's')) return { ok: false, reason: 'Please keep it friendly. That word is blocked.' };
    if (w.length >= 5 && squashed.includes(w)) return { ok: false, reason: 'Please keep it friendly. That word is blocked.' };
  }
  return { ok: true };
}
