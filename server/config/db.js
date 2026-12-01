import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { enrichRecipes } from '../rag/enrich.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_DB_PATH = path.join(ROOT, 'data/app.db');
const RECIPES_PATH = path.join(ROOT, 'data/pakistani_recipes.json');

let dbInstance = null;

function runMigrations(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      theme TEXT NOT NULL DEFAULT 'light',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      food_diet TEXT NOT NULL DEFAULT 'Any Diet',
      food_spice TEXT NOT NULL DEFAULT 'Medium',
      food_allergies TEXT NOT NULL DEFAULT 'None',
      food_cooking_time TEXT NOT NULL DEFAULT '20 - 30 minutes',
      fashion_style TEXT NOT NULL DEFAULT 'Modern Eastern & Smart Casual',
      fashion_colors TEXT NOT NULL DEFAULT 'Neutral & Earth Tones',
      fashion_size TEXT NOT NULL DEFAULT 'M',
      fashion_budget TEXT NOT NULL DEFAULT 'Mid-range (Rs)',
      travel_budget TEXT NOT NULL DEFAULT 'Mid-range (Rs)',
      travel_days TEXT NOT NULL DEFAULT '5 - 7 Days (1 Week)',
      travel_interests TEXT NOT NULL DEFAULT '["mountains","heritage","food"]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      recipe_name TEXT NOT NULL,
      category TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      region TEXT NOT NULL DEFAULT 'Pan-Pakistani',
      servings INTEGER NOT NULL DEFAULT 4,
      preparation_time TEXT NOT NULL,
      cooking_time TEXT NOT NULL,
      total_minutes INTEGER NOT NULL DEFAULT 30,
      diet TEXT NOT NULL,
      spice_level TEXT NOT NULL DEFAULT 'Medium',
      difficulty TEXT NOT NULL DEFAULT 'Medium',
      main_protein TEXT NOT NULL DEFAULT '',
      is_no_cook INTEGER NOT NULL DEFAULT 0,
      allergens_json TEXT NOT NULL DEFAULT '[]',
      ingredients_json TEXT NOT NULL DEFAULT '[]',
      instructions_json TEXT NOT NULL DEFAULT '[]',
      serving_suggestions_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      source TEXT
    );

    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      preferences_json TEXT NOT NULL,
      free_text TEXT NOT NULL DEFAULT '',
      recommendations_json TEXT NOT NULL,
      retrieval_fallback INTEGER NOT NULL DEFAULT 0,
      retrieval_fallback_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_history_user_created ON history(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      item_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, category, title)
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      sentiment TEXT NOT NULL CHECK(sentiment IN ('like', 'dislike')),
      tags_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, category, title)
    );

    CREATE TABLE IF NOT EXISTS shopping_list (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipe_title TEXT NOT NULL DEFAULT '',
      item_name TEXT NOT NULL,
      quantity TEXT NOT NULL DEFAULT '',
      checked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT 'Lifestyle Chat',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export function seedRecipesIfNeeded(db, recipesPath = RECIPES_PATH) {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM recipes').get();
  if (countRow && countRow.cnt > 0) return countRow.cnt;

  if (!fs.existsSync(recipesPath)) return 0;
  const raw = JSON.parse(fs.readFileSync(recipesPath, 'utf8'));
  const enriched = enrichRecipes(raw);

  const insert = db.prepare(`
    INSERT OR REPLACE INTO recipes (
      id, recipe_name, category, cuisine, region, servings,
      preparation_time, cooking_time, total_minutes, diet,
      spice_level, difficulty, main_protein, is_no_cook,
      allergens_json, ingredients_json, instructions_json,
      serving_suggestions_json, tags_json, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const r of enriched) {
      insert.run(
        r.id,
        r.recipe_name,
        r.category,
        r.cuisine,
        r.region || 'Pan-Pakistani',
        Number(r.servings) || 4,
        r.preparation_time,
        r.cooking_time,
        Number(r.totalMinutes) || 0,
        r.diet,
        r.spiceLevel || 'Medium',
        r.difficulty || 'Medium',
        r.mainProtein || '',
        r.isNoCook ? 1 : 0,
        JSON.stringify(r.allergens || []),
        JSON.stringify(r.ingredients || []),
        JSON.stringify(r.instructions || []),
        JSON.stringify(r.serving_suggestions || []),
        JSON.stringify(r.tags || []),
        r.source || null
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return enriched.length;
}

export function seedDemoUserIfNeeded(db) {
  const row = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@pakrecommend.pk');
  if (row) return row.id;

  const hash = bcrypt.hashSync('DemoPass123!', 10);
  const info = db.prepare(`
    INSERT INTO users (email, name, password_hash, onboarding_completed)
    VALUES (?, ?, ?, 1)
  `).run('demo@pakrecommend.pk', 'Demo User', hash);

  const userId = Number(info.lastInsertRowid);
  db.prepare(`INSERT OR IGNORE INTO preferences (user_id) VALUES (?)`).run(userId);
  return userId;
}

export function initDb(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  runMigrations(db);
  seedRecipesIfNeeded(db);
  seedDemoUserIfNeeded(db);
  return db;
}

export function getDb() {
  if (!dbInstance) {
    dbInstance = initDb();
  }
  return dbInstance;
}

export function setDbForTesting(db) {
  dbInstance = db;
}
