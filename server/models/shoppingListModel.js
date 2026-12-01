export function listShoppingItems(db, userId) {
  return db
    .prepare('SELECT id, recipe_title, item_name, quantity, checked, created_at FROM shopping_list WHERE user_id = ? ORDER BY checked ASC, id DESC')
    .all(Number(userId))
    .map((r) => ({
      id: r.id,
      recipeTitle: r.recipe_title,
      itemName: r.item_name,
      quantity: r.quantity,
      checked: Boolean(r.checked),
      createdAt: r.created_at,
    }));
}

export function addShoppingItems(db, userId, { recipeTitle = '', items = [] }) {
  const insert = db.prepare(
    'INSERT INTO shopping_list (user_id, recipe_title, item_name, quantity) VALUES (?, ?, ?, ?)'
  );
  db.exec('BEGIN');
  try {
    for (const it of items) {
      const name = String(it?.item || it?.name || it?.itemName || '').trim();
      if (!name) continue;
      const qty = [it?.qty, it?.unit].filter(Boolean).join(' ').trim() || String(it?.quantity || '').trim();
      insert.run(Number(userId), String(recipeTitle || '').trim(), name, qty);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return listShoppingItems(db, userId);
}

export function toggleShoppingItem(db, userId, id, checked) {
  db.prepare('UPDATE shopping_list SET checked = ? WHERE id = ? AND user_id = ?').run(
    checked ? 1 : 0,
    Number(id),
    Number(userId)
  );
  return listShoppingItems(db, userId);
}

export function removeShoppingItem(db, userId, id) {
  db.prepare('DELETE FROM shopping_list WHERE id = ? AND user_id = ?').run(Number(id), Number(userId));
  return listShoppingItems(db, userId);
}

export function clearCheckedShoppingItems(db, userId) {
  db.prepare('DELETE FROM shopping_list WHERE user_id = ? AND checked = 1').run(Number(userId));
  return listShoppingItems(db, userId);
}
