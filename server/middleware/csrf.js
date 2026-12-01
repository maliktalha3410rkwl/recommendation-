import crypto from 'crypto';
import { AUTH_COOKIE_NAME, parseCookies } from './auth.js';

export const CSRF_COOKIE_NAME = 'recs_csrf';

export function generateCsrfToken() {
  return crypto.randomBytes(24).toString('hex');
}

export function setCsrfCookie(res, token = generateCsrfToken()) {
  const parts = [
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${30 * 24 * 60 * 60}`,
  ];
  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
  return token;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit cookie CSRF protection for cookie-authenticated mutations.
 * Pure Bearer-token API callers without auth cookies are exempt by design.
 */
export function requireCsrf(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const cookies = parseCookies(req.headers?.cookie || '');
  const hasAuthCookie = Boolean(cookies[AUTH_COOKIE_NAME]);
  const hasBearer = String(req.headers?.authorization || '').toLowerCase().startsWith('bearer ');

  if (!hasAuthCookie && hasBearer) {
    return next();
  }

  // Require matching CSRF cookie and header on browser cookie/session mutations.
  if (hasAuthCookie || cookies[CSRF_COOKIE_NAME]) {
    const cookieToken = String(cookies[CSRF_COOKIE_NAME] || '');
    const headerToken = String(req.headers?.['x-csrf-token'] || '');
    if (!cookieToken || !headerToken) {
      return res.status(403).json({ error: 'Missing CSRF token. Please refresh and try again.' });
    }
    const a = Buffer.from(cookieToken);
    const b = Buffer.from(headerToken);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ error: 'Invalid CSRF token. Please refresh and try again.' });
    }
  }

  return next();
}
