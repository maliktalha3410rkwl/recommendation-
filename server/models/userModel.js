export function findUserByEmail(db, email) {
  return db
    .prepare('SELECT id, name, email, password_hash, onboarding_completed, theme, created_at FROM users WHERE lower(email) = lower(?)')
    .get(String(email || '').trim());
}

export function findUserById(db, id) {
  return db
    .prepare('SELECT id, name, email, onboarding_completed, theme, created_at FROM users WHERE id = ?')
    .get(Number(id));
}

export function findUserWithHashById(db, id) {
  return db
    .prepare('SELECT id, name, email, password_hash, onboarding_completed, theme, created_at FROM users WHERE id = ?')
    .get(Number(id));
}

export function createUser(db, { name, email, passwordHash }) {
  db.exec('BEGIN');
  try {
    const info = db
      .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run(name.trim(), email.trim().toLowerCase(), passwordHash);
    const userId = Number(info.lastInsertRowid);
    db.prepare('INSERT INTO preferences (user_id) VALUES (?)').run(userId);
    db.exec('COMMIT');
    return findUserById(db, userId);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function updateUserFields(db, userId, { name, onboardingCompleted, theme }) {
  const current = findUserById(db, userId);
  if (!current) return null;
  const nextName = typeof name === 'string' && name.trim() ? name.trim() : current.name;
  const nextOnboard =
    onboardingCompleted !== undefined
      ? onboardingCompleted
        ? 1
        : 0
      : current.onboarding_completed;
  const nextTheme = theme === 'dark' || theme === 'light' ? theme : current.theme;

  db.prepare(
    "UPDATE users SET name = ?, onboarding_completed = ?, theme = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(nextName, nextOnboard, nextTheme, Number(userId));

  return findUserById(db, userId);
}

export function updateUserPassword(db, userId, passwordHash) {
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    passwordHash,
    Number(userId)
  );
}

export function deleteUserAccount(db, userId) {
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(Number(userId));
  return info.changes > 0;
}

export function createPasswordReset(db, userId, tokenHash, expiresAtIso) {
  db.prepare('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    Number(userId),
    tokenHash,
    expiresAtIso
  );
}

export function findValidPasswordReset(db, tokenHash) {
  return db
    .prepare(
      'SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ? AND used_at IS NULL'
    )
    .get(tokenHash);
}

export function markPasswordResetUsed(db, resetId) {
  db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?").run(Number(resetId));
}
