import bcrypt from 'bcryptjs';
import express from 'express';
import { clearAuthCookie } from '../middleware/auth.js';
import {
  deleteUserAccount,
  findUserWithHashById,
  updateUserFields,
  updateUserPassword,
} from '../models/userModel.js';
import {
  getPreferencesByUserId,
  updatePreferencesByUserId,
} from '../models/preferencesModel.js';
import { validatePasswordStrength } from './authRoutes.js';

export function createProfileRouter({ getDb, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const db = getDb();
    const preferences = getPreferencesByUserId(db, req.user.id);
    return res.json({ user: req.user, preferences });
  });

  router.put('/', (req, res) => {
    const db = getDb();
    const { name, onboardingCompleted, theme, preferences } = req.body || {};

    const updatedUser = updateUserFields(db, req.user.id, {
      name,
      onboardingCompleted,
      theme,
    });

    const updatedPrefs = preferences
      ? updatePreferencesByUserId(db, req.user.id, preferences)
      : getPreferencesByUserId(db, req.user.id);

    return res.json({
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        onboardingCompleted: Boolean(updatedUser.onboarding_completed),
        theme: updatedUser.theme || 'light',
      },
      preferences: updatedPrefs,
    });
  });

  router.put('/password', async (req, res) => {
    const { currentPassword, newPassword, confirmNewPassword } = req.body || {};
    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required.' });
    }
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      return res.status(400).json({ error: strengthErr });
    }
    if (newPassword !== confirmNewPassword) {
      return res.status(400).json({ error: 'New passwords do not match.' });
    }

    const db = getDb();
    const userRow = findUserWithHashById(db, req.user.id);
    if (!userRow) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const ok = await bcrypt.compare(String(currentPassword), userRow.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const nextHash = await bcrypt.hash(String(newPassword), 10);
    updateUserPassword(db, req.user.id, nextHash);
    return res.json({ message: 'Password updated successfully.' });
  });

  router.delete('/', async (req, res) => {
    const password = String(req.body?.password || '');
    const db = getDb();
    const userRow = findUserWithHashById(db, req.user.id);
    if (!userRow) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (password) {
      const ok = await bcrypt.compare(password, userRow.password_hash);
      if (!ok) {
        return res.status(401).json({ error: 'Incorrect password. Account was not deleted.' });
      }
    } else if (req.body?.confirm !== 'DELETE') {
      return res.status(400).json({ error: 'Please confirm your password to delete your account.' });
    }

    deleteUserAccount(db, req.user.id);
    clearAuthCookie(res);
    return res.json({ ok: true });
  });

  return router;
}
