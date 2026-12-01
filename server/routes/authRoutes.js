import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import { z } from 'zod';
import {
  clearAuthCookie,
  setAuthCookie,
  signJwt,
} from '../middleware/auth.js';
import { setCsrfCookie } from '../middleware/csrf.js';
import {
  createPasswordReset,
  createUser,
  findUserByEmail,
  findValidPasswordReset,
  markPasswordResetUsed,
  updateUserPassword,
} from '../models/userModel.js';
import { getPreferencesByUserId } from '../models/preferencesModel.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validatePasswordStrength(password) {
  const pw = String(password || '');
  if (pw.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(pw)) return 'Password must contain at least one uppercase letter.';
  if (!/[a-z]/.test(pw)) return 'Password must contain at least one lowercase letter.';
  if (!/[0-9]/.test(pw)) return 'Password must contain at least one number.';
  return null;
}

const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().regex(EMAIL_REGEX, 'Please enter a valid email address.'),
  password: z.string().min(8).max(128),
  confirmPassword: z.string().min(1, 'Please confirm your password.'),
});

const loginSchema = z.object({
  email: z.string().regex(EMAIL_REGEX, 'Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional(),
});

export function createAuthRouter({ getDb, requireAuth, authRateLimiter }) {
  const router = express.Router();

  router.get('/csrf', (req, res) => {
    const token = setCsrfCookie(res);
    res.json({ csrfToken: token });
  });

  router.post('/register', authRateLimiter, async (req, res) => {
    const parsed = registerSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid registration details.',
      });
    }

    const { name, email, password, confirmPassword } = parsed.data;
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      return res.status(400).json({ error: strengthErr });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const db = getDb();
    const existing = findUserByEmail(db, email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userRow = createUser(db, { name, email, passwordHash });
    const preferences = getPreferencesByUserId(db, userRow.id);

    const token = signJwt({ sub: userRow.id, email: userRow.email }, 86400);
    setAuthCookie(res, token, false);
    const csrfToken = setCsrfCookie(res);

    return res.status(201).json({
      user: {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        onboardingCompleted: Boolean(userRow.onboarding_completed),
        theme: userRow.theme || 'light',
      },
      preferences,
      token,
      csrfToken,
    });
  });

  router.post('/login', authRateLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid email or password.',
      });
    }

    const { email, password, rememberMe = false } = parsed.data;
    const db = getDb();
    const userRow = findUserByEmail(db, email);
    if (!userRow) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const ok = await bcrypt.compare(password, userRow.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const ttlSeconds = rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60;
    const token = signJwt({ sub: userRow.id, email: userRow.email }, ttlSeconds);
    setAuthCookie(res, token, rememberMe);
    const csrfToken = setCsrfCookie(res);
    const preferences = getPreferencesByUserId(db, userRow.id);

    return res.json({
      user: {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        onboardingCompleted: Boolean(userRow.onboarding_completed),
        theme: userRow.theme || 'light',
      },
      preferences,
      token,
      csrfToken,
    });
  });

  router.post('/logout', (_req, res) => {
    clearAuthCookie(res);
    return res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    const db = getDb();
    const preferences = getPreferencesByUserId(db, req.user.id);
    const csrfToken = setCsrfCookie(res);
    return res.json({ user: req.user, preferences, csrfToken });
  });

  router.post('/forgot-password', authRateLimiter, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const db = getDb();
    const user = findUserByEmail(db, email);
    if (!user) {
      // Avoid account enumeration while still allowing friendly UX
      return res.json({
        message: 'If that email is registered, a password reset link has been generated.',
      });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    createPasswordReset(db, user.id, tokenHash, expiresAt);

    // Mocked email delivery: return preview token/link for local testing.
    return res.json({
      message: 'Password reset token generated (email sending is mocked in local mode).',
      mockResetToken: rawToken,
      mockResetPath: `/forgot-password?token=${rawToken}`,
    });
  });

  router.post('/reset-password', authRateLimiter, async (req, res) => {
    const token = String(req.body?.token || '').trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!token) {
      return res.status(400).json({ error: 'Reset token is required.' });
    }
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      return res.status(400).json({ error: strengthErr });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const db = getDb();
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const record = findValidPasswordReset(db, tokenHash);
    if (!record || new Date(record.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    }

    const hash = await bcrypt.hash(password, 10);
    updateUserPassword(db, record.user_id, hash);
    markPasswordResetUsed(db, record.id);

    return res.json({ message: 'Password updated successfully. You can now log in.' });
  });

  return router;
}
