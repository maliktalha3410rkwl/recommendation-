export function addHistoryEntry(
  db,
  {
    userId,
    category,
    preferences,
    freeText = '',
    recommendations = [],
    retrievalFallback = false,
    retrievalFallbackReason = null,
  }
) {
  const info = db
    .prepare(
      `INSERT INTO history (
        user_id, category, preferences_json, free_text,
        recommendations_json, retrieval_fallback, retrieval_fallback_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(userId),
      String(category),
      JSON.stringify(preferences || {}),
      String(freeText || ''),
      JSON.stringify(recommendations || []),
      retrievalFallback ? 1 : 0,
      retrievalFallbackReason || null
    );
  return getHistoryEntryById(db, userId, Number(info.lastInsertRowid));
}

function hydrateHistoryRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category,
    preferences: JSON.parse(row.preferences_json || '{}'),
    freeText: row.free_text,
    recommendations: JSON.parse(row.recommendations_json || '[]'),
    retrievalFallback: Boolean(row.retrieval_fallback),
    retrievalFallbackReason: row.retrieval_fallback_reason || null,
    createdAt: row.created_at,
  };
}

export function getHistoryEntryById(db, userId, id) {
  const row = db
    .prepare('SELECT * FROM history WHERE id = ? AND user_id = ?')
    .get(Number(id), Number(userId));
  return hydrateHistoryRow(row);
}

export function listHistory(db, userId, { category, dateFrom, dateTo, limit = 50 } = {}) {
  const clauses = ['user_id = ?'];
  const params = [Number(userId)];

  if (category && category !== 'all') {
    clauses.push('category = ?');
    params.push(String(category));
  }
  if (dateFrom) {
    clauses.push('date(created_at) >= date(?)');
    params.push(String(dateFrom));
  }
  if (dateTo) {
    clauses.push('date(created_at) <= date(?)');
    params.push(String(dateTo));
  }

  params.push(Math.min(200, Math.max(1, Number(limit) || 50)));

  const rows = db
    .prepare(`SELECT * FROM history WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ?`)
    .all(...params);
  return rows.map(hydrateHistoryRow);
}

export function deleteHistoryEntry(db, userId, id) {
  const info = db
    .prepare('DELETE FROM history WHERE id = ? AND user_id = ?')
    .run(Number(id), Number(userId));
  return info.changes > 0;
}

export function getDashboardAnalytics(db, userId) {
  const uid = Number(userId);
  const totalRow = db
    .prepare('SELECT COUNT(*) AS cnt, MAX(created_at) AS last_at FROM history WHERE user_id = ?')
    .get(uid);
  const favRow = db.prepare('SELECT COUNT(*) AS cnt FROM favorites WHERE user_id = ?').get(uid);

  const catRows = db
    .prepare('SELECT category, COUNT(*) AS cnt FROM history WHERE user_id = ? GROUP BY category')
    .all(uid);

  const byCategory = { recipes: 0, fashion: 0, travel: 0 };
  let mostUsedCategory = null;
  let maxCnt = 0;
  for (const row of catRows) {
    if (row.category in byCategory) {
      byCategory[row.category] = row.cnt;
    }
    if (row.cnt > maxCnt) {
      maxCnt = row.cnt;
      mostUsedCategory = row.category;
    }
  }

  // Last 7 days counts (UTC dates YYYY-MM-DD)
  const dayRows = db
    .prepare(
      `SELECT date(created_at) AS d, COUNT(*) AS cnt
       FROM history
       WHERE user_id = ? AND date(created_at) >= date('now', '-6 days')
       GROUP BY date(created_at)
       ORDER BY d ASC`
    )
    .all(uid);
  const dayMap = new Map(dayRows.map((r) => [r.d, r.cnt]));

  const last7Days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(Date.now() - offset * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    last7Days.push({
      date: iso,
      label: dt.toLocaleDateString('en-US', { weekday: 'short' }),
      count: dayMap.get(iso) || 0,
    });
  }

  const recent = listHistory(db, uid, { limit: 5 });

  return {
    totalRecommendations: totalRow?.cnt || 0,
    savedFavorites: favRow?.cnt || 0,
    mostUsedCategory,
    lastActivity: totalRow?.last_at || null,
    byCategory,
    last7Days,
    recent,
  };
}
