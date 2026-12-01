import express from 'express';
import {
  addFavorite,
  listFavorites,
  removeFavoriteById,
  removeFavoriteByMatch,
} from '../models/favoritesModel.js';
import { VALID_CATEGORIES } from '../schemas.js';

export function createFavoritesRouter({ getDb, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const db = getDb();
    const { category = 'all', search = '' } = req.query || {};
    const items = listFavorites(db, req.user.id, { category, search });
    return res.json({ favorites: items });
  });

  router.post('/', (req, res) => {
    const { category, title, item } = req.body || {};
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid category.' });
    }
    const cleanTitle = String(title || item?.title || '').trim();
    if (!cleanTitle) {
      return res.status(400).json({ error: 'Favorite title is required.' });
    }
    const db = getDb();
    const saved = addFavorite(db, req.user.id, { category, title: cleanTitle, item });
    return res.status(201).json({ favorite: saved });
  });

  router.delete('/:id', (req, res) => {
    const db = getDb();
    const removed = removeFavoriteById(db, req.user.id, req.params.id);
    if (!removed) return res.status(404).json({ error: 'Favorite not found.' });
    return res.json({ ok: true });
  });

  router.delete('/', (req, res) => {
    const category = req.query?.category || req.body?.category;
    const title = req.query?.title || req.body?.title;
    if (!category || !title) {
      return res.status(400).json({ error: 'category and title are required.' });
    }
    const db = getDb();
    removeFavoriteByMatch(db, req.user.id, { category, title });
    return res.json({ ok: true });
  });

  return router;
}
