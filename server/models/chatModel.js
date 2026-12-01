export function getOrCreateConversation(db, userId) {
  const existing = db
    .prepare('SELECT id, user_id, title, created_at, updated_at FROM conversations WHERE user_id = ? ORDER BY id DESC LIMIT 1')
    .get(Number(userId));
  if (existing) return existing;

  const info = db
    .prepare('INSERT INTO conversations (user_id, title) VALUES (?, ?)')
    .run(Number(userId), 'Lifestyle Chat');
  return db
    .prepare('SELECT id, user_id, title, created_at, updated_at FROM conversations WHERE id = ?')
    .get(Number(info.lastInsertRowid));
}

export function listMessages(db, userId, limit = 50) {
  const conv = db
    .prepare('SELECT id FROM conversations WHERE user_id = ? ORDER BY id DESC LIMIT 1')
    .get(Number(userId));
  if (!conv) return [];

  const rows = db
    .prepare(
      'SELECT id, conversation_id, role, content, language, created_at FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?'
    )
    .all(Number(conv.id), Number(limit));

  return rows.reverse().map((r) => ({
    id: r.id,
    conversationId: r.conversation_id,
    role: r.role,
    content: r.content,
    language: r.language,
    createdAt: r.created_at,
  }));
}

export function getRecentContextMessages(db, conversationId, limit = 6) {
  const rows = db
    .prepare(
      'SELECT role, content, language FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?'
    )
    .all(Number(conversationId), Number(limit));
  return rows.reverse();
}

export function addChatMessage(db, { conversationId, userId, role, content, language = 'en' }) {
  const info = db
    .prepare(
      'INSERT INTO messages (conversation_id, user_id, role, content, language) VALUES (?, ?, ?, ?, ?)'
    )
    .run(Number(conversationId), Number(userId), role, String(content), String(language));

  db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(
    Number(conversationId)
  );

  const row = db
    .prepare('SELECT id, conversation_id, role, content, language, created_at FROM messages WHERE id = ?')
    .get(Number(info.lastInsertRowid));

  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    language: row.language,
    createdAt: row.created_at,
  };
}

export function clearConversation(db, userId) {
  db.prepare('DELETE FROM conversations WHERE user_id = ?').run(Number(userId));
  return true;
}
