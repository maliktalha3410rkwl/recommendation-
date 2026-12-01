import express from 'express';
import {
  listAllFeedbackForUser,
  listFeedbackByCategory,
  toggleUserFeedback,
} from '../models/feedbackModel.js';
import { VALID_CATEGORIES } from '../schemas.js';

export function createFeedbackRouter({ getDb, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const db = getDb();
    const category = req.query?.category;
    if (category && VALID_CATEGORIES.includes(category)) {
      return res.json(listFeedbackByCategory(db, req.user.id, category));
    }
    return res.json(listAllFeedbackForUser(db, req.user.id));
  });

  router.post('/', (req, res) => {
    const { category, title, sentiment, tags } = req.body || {};
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid category.' });
    }
    if (!title || typeof title !== 'string') {
      return res.status(400).json({ error: 'title is required.' });
    }
    if (sentiment !== 'like' && sentiment !== 'dislike') {
      return res.status(400).json({ error: 'sentiment must be like or dislike.' });
    }
    const db = getDb();
    const updated = toggleUserFeedback(db, req.user.id, {
      category,
      title,
      sentiment,
      tags: Array.isArray(tags) ? tags : [],
    });
    return res.json(updated);
  });

  return router;
}
