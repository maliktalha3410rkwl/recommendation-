import express from 'express';
import {
  deleteHistoryEntry,
  getHistoryEntryById,
  listHistory,
} from '../models/historyModel.js';

export function createHistoryRouter({ getDb, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const db = getDb();
    const { category = 'all', dateFrom = '', dateTo = '', limit = '50' } = req.query || {};
    const items = listHistory(db, req.user.id, {
      category,
      dateFrom,
      dateTo,
      limit: Number(limit) || 50,
    });
    return res.json({ history: items });
  });

  router.get('/:id', (req, res) => {
    const db = getDb();
    const entry = getHistoryEntryById(db, req.user.id, req.params.id);
    if (!entry) return res.status(404).json({ error: 'History entry not found.' });
    return res.json({ entry });
  });

  router.delete('/:id', (req, res) => {
    const db = getDb();
    const ok = deleteHistoryEntry(db, req.user.id, req.params.id);
    if (!ok) return res.status(404).json({ error: 'History entry not found.' });
    return res.json({ ok: true });
  });

  return router;
}
