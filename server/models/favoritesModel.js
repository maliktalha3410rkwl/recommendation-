function hydrateFavoriteRow(row) {
  if (!row) return null;
  const item = JSON.parse(row.item_json || '{}');
  return {
    ...item,
    id: row.id,
    category: row.category,
    title: row.title,
    savedAt: row.created_at,
  };
}

export function listFavorites(db, userId, { category, search } = {}) {
  const clauses = ['user_id = ?'];
  const params = [Number(userId)];
  if (category && category !== 'all') {
    clauses.push('category = ?');
    params.push(String(category));
  }
  const rows = db
    .prepare(`SELECT * FROM favorites WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC, id DESC`)
    .all(...params);
  let items = rows.map(hydrateFavoriteRow);
  const q = String(search || '').trim().toLowerCase();
  if (q) {
    items = items.filter((it) =>
      JSON.stringify(it).toLowerCase().includes(q)
    );
  }
  return items;
}

export function addFavorite(db, userId, { category, title, item }) {
  const cleanTitle = String(title || item?.title || '').trim();
  if (!cleanTitle) throw new Error('Title is required to save favorite.');
  db.prepare(
    `INSERT OR IGNORE INTO favorites (user_id, category, title, item_json) VALUES (?, ?, ?, ?)`
  ).run(Number(userId), String(category), cleanTitle, JSON.stringify(item || { title: cleanTitle }));
  const row = db
    .prepare('SELECT * FROM favorites WHERE user_id = ? AND category = ? AND title = ?')
    .get(Number(userId), String(category), cleanTitle);
  return hydrateFavoriteRow(row);
}

export function removeFavoriteById(db, userId, id) {
  const info = db
    .prepare('DELETE FROM favorites WHERE id = ? AND user_id = ?')
    .run(Number(id), Number(userId));
  return info.changes > 0;
}

export function removeFavoriteByMatch(db, userId, { category, title }) {
  const info = db
    .prepare('DELETE FROM favorites WHERE user_id = ? AND category = ? AND lower(title) = lower(?)')
    .run(Number(userId), String(category), String(title || '').trim());
  return info.changes > 0;
}
