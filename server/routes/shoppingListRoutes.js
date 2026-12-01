import express from 'express';
import {
  addShoppingItems,
  clearCheckedShoppingItems,
  listShoppingItems,
  removeShoppingItem,
  toggleShoppingItem,
} from '../models/shoppingListModel.js';

export function createShoppingListRouter({ getDb, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const db = getDb();
    return res.json({ items: listShoppingItems(db, req.user.id) });
  });

  router.post('/', (req, res) => {
    const { recipeTitle = '', items } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one ingredient item is required.' });
    }
    const db = getDb();
    const updated = addShoppingItems(db, req.user.id, { recipeTitle, items });
    return res.status(201).json({ items: updated });
  });

  router.patch('/:id', (req, res) => {
    const db = getDb();
    const updated = toggleShoppingItem(db, req.user.id, req.params.id, Boolean(req.body?.checked));
    return res.json({ items: updated });
  });

  router.delete('/:id', (req, res) => {
    const db = getDb();
    const updated = removeShoppingItem(db, req.user.id, req.params.id);
    return res.json({ items: updated });
  });

  router.delete('/', (req, res) => {
    const db = getDb();
    const updated = clearCheckedShoppingItems(db, req.user.id);
    return res.json({ items: updated });
  });

  return router;
}
