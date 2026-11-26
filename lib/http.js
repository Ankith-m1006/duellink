// Helpers shared by the API handlers (Vercel and the local dev server run the same code).
import crypto from 'node:crypto';

export async function readJson(req, limit = 400_000) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  let data = '';
  for await (const chunk of req) { data += chunk; if (data.length > limit) return { __tooLarge: true }; }
  try { return data ? JSON.parse(data) : {}; } catch { return {}; }
}

export function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

export function query(req) {
  return Object.fromEntries(new URL(req.url, 'http://x').searchParams);
}

export function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function setCookie(res, name, value, { maxAge = 31536000, httpOnly = true, secure = false } = {}) {
  const c = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${httpOnly ? '; HttpOnly' : ''}${secure ? '; Secure' : ''}`;
  const prev = res.getHeader?.('Set-Cookie');
  res.setHeader('Set-Cookie', prev ? [].concat(prev, c) : c);
}

export function isHttps(req) {
  return req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted);
}

export function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '0.0.0.0';
}

// Salted hash: we never store raw IPs, only this hash, for rate limits.
export function ipHash(req, salt = process.env.ID_SALT || 'duellink-dev-salt') {
  return crypto.createHash('sha256').update(salt + '|' + clientIp(req)).digest('hex').slice(0, 20);
}

export function passcodeOk(req, body = {}) {
  const pass = process.env.ADMIN_PASSCODE;
  const given = req.headers['x-admin-passcode'] || body.passcode || '';
  // No passcode set: admin actions are open ONLY while Flagsmith admin writes are mocked.
  if (!pass) return !process.env.FLAGSMITH_ADMIN_API_KEY;
  const a = Buffer.from(String(given)), b = Buffer.from(pass);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
