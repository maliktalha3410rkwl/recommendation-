export function listFeedbackByCategory(db, userId, category) {
  const rows = db
    .prepare('SELECT title, sentiment, tags_json FROM feedback WHERE user_id = ? AND category = ? ORDER BY id ASC')
    .all(Number(userId), String(category));

  const liked = [];
  const disliked = [];
  for (const r of rows) {
    const entry = { title: r.title, tags: JSON.parse(r.tags_json || '[]') };
    if (r.sentiment === 'like') liked.push(entry);
    else disliked.push(entry);
  }
  return { liked, disliked };
}

export function listAllFeedbackForUser(db, userId) {
  const rows = db
    .prepare('SELECT category, title, sentiment, tags_json FROM feedback WHERE user_id = ? ORDER BY id ASC')
    .all(Number(userId));

  const liked = [];
  const disliked = [];
  for (const r of rows) {
    const entry = {
      title: r.title,
      tags: JSON.parse(r.tags_json || '[]'),
      category: r.category,
    };
    if (r.sentiment === 'like') liked.push(entry);
    else disliked.push(entry);
  }
  return { liked, disliked };
}

export function toggleUserFeedback(db, userId, { category, title, sentiment, tags = [] }) {
  const cleanTitle = String(title || '').trim().slice(0, 80);
  if (!cleanTitle) return listFeedbackByCategory(db, userId, category);

  const existing = db
    .prepare('SELECT id, sentiment FROM feedback WHERE user_id = ? AND category = ? AND lower(title) = lower(?)')
    .get(Number(userId), String(category), cleanTitle);

  if (existing && existing.sentiment === sentiment) {
    db.prepare('DELETE FROM feedback WHERE id = ?').run(existing.id);
  } else if (existing) {
    db.prepare('UPDATE feedback SET sentiment = ?, tags_json = ? WHERE id = ?').run(
      sentiment,
      JSON.stringify(tags.slice(0, 3)),
      existing.id
    );
  } else {
    db.prepare(
      'INSERT INTO feedback (user_id, category, title, sentiment, tags_json) VALUES (?, ?, ?, ?, ?)'
    ).run(Number(userId), String(category), cleanTitle, sentiment, JSON.stringify(tags.slice(0, 3)));
  }

  return listFeedbackByCategory(db, userId, category);
}
