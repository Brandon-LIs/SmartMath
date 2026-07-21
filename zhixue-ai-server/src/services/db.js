import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import dotenv from 'dotenv';
dotenv.config();

const dbPath = process.env.DB_PATH || './data/zhixue.db';
mkdirSync(dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password TEXT,
  level TEXT DEFAULT 'L2',
  track TEXT DEFAULT 'exam',
  score_target INTEGER DEFAULT 0,
  bili_sessdata TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS learning_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  video_id TEXT NOT NULL,
  knowledge_id TEXT,
  watched_seconds INTEGER DEFAULT 0,
  watched_ratio REAL DEFAULT 0,
  started_at INTEGER,
  last_play_at INTEGER,
  status TEXT DEFAULT 'in_progress'
);

CREATE TABLE IF NOT EXISTS knowledge_mastery (
  user_id INTEGER NOT NULL,
  knowledge_id TEXT NOT NULL,
  mastery REAL DEFAULT 0,
  correct_count INTEGER DEFAULT 0,
  wrong_count INTEGER DEFAULT 0,
  last_assessed_at INTEGER,
  PRIMARY KEY(user_id, knowledge_id)
);

CREATE TABLE IF NOT EXISTS wrong_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  knowledge_id TEXT,
  video_id TEXT,
  reason TEXT,
  question_md TEXT NOT NULL,
  answer_md TEXT,
  analysis_md TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS video_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  video_id TEXT NOT NULL,
  knowledge_id TEXT,
  note_md TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS papers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  knowledge_ids TEXT,
  level TEXT,
  question_md TEXT NOT NULL,
  answer_md TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS watch_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  bvid TEXT NOT NULL,
  video_title TEXT DEFAULT '',
  watched_seconds INTEGER DEFAULT 0,
  duration INTEGER DEFAULT 0,
  last_watch_at INTEGER,
  UNIQUE(user_id, bvid)
);

CREATE TABLE IF NOT EXISTS favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  bvid TEXT NOT NULL,
  video_title TEXT DEFAULT '',
  added_at INTEGER,
  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS watch_later (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  bvid TEXT NOT NULL,
  video_title TEXT DEFAULT '',
  added_at INTEGER,
  FOREIGN KEY(user_id) REFERENCES users(id)
);
`);

export const stmts = {};
stmts.registerUser = db.prepare("INSERT INTO users(name, email, password, level, track, created_at) VALUES(?,?,?,?,?,?)");
stmts.getUserByName = db.prepare("SELECT * FROM users WHERE name = ?");
stmts.getUserByEmail = db.prepare("SELECT * FROM users WHERE email = ?");
stmts.getUser = db.prepare("SELECT * FROM users WHERE id = ?");
stmts.listUsers = db.prepare("SELECT * FROM users ORDER BY id DESC");
stmts.updateUser = db.prepare("UPDATE users SET level=?, track=?, score_target=?, bili_sessdata=? WHERE id=?");

stmts.upsertMastery = db.prepare("INSERT INTO knowledge_mastery(user_id, knowledge_id, mastery, correct_count, wrong_count, last_assessed_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id, knowledge_id) DO UPDATE SET mastery=excluded.mastery, correct_count=excluded.correct_count, wrong_count=excluded.wrong_count, last_assessed_at=excluded.last_assessed_at");
stmts.listMastery = db.prepare("SELECT * FROM knowledge_mastery WHERE user_id = ?");

stmts.recordWatch = db.prepare("INSERT INTO learning_records(user_id, video_id, knowledge_id, watched_seconds, watched_ratio, started_at, last_play_at, status) VALUES(?,?,?,?,?,?,?,?)");
stmts.listWatch = db.prepare("SELECT * FROM learning_records WHERE user_id = ? ORDER BY last_play_at DESC");

stmts.insertWrong = db.prepare("INSERT INTO wrong_questions(user_id, knowledge_id, video_id, reason, question_md, answer_md, analysis_md, created_at) VALUES(?,?,?,?,?,?,?,?)");
stmts.listWrong = db.prepare("SELECT * FROM wrong_questions WHERE user_id = ? ORDER BY created_at DESC");
stmts.delWrong = db.prepare("DELETE FROM wrong_questions WHERE id = ?");

stmts.saveNote = db.prepare("INSERT INTO video_notes(user_id, video_id, knowledge_id, note_md, created_at, updated_at) VALUES(?,?,?,?,?,?)");
stmts.listNotes = db.prepare("SELECT * FROM video_notes WHERE user_id = ? ORDER BY updated_at DESC");
stmts.getNote = db.prepare("SELECT * FROM video_notes WHERE user_id = ? AND video_id = ?");

stmts.savePaper = db.prepare("INSERT INTO papers(user_id, title, knowledge_ids, level, question_md, answer_md, created_at) VALUES(?,?,?,?,?,?,?)");
stmts.listPapers = db.prepare("SELECT * FROM papers WHERE user_id = ? ORDER BY created_at DESC");
stmts.getPaper = db.prepare("SELECT * FROM papers WHERE id = ? AND user_id = ?");

// 观看历史
stmts.upsertHistory = db.prepare("INSERT INTO watch_history(user_id, bvid, video_title, watched_seconds, duration, last_watch_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id, bvid) DO UPDATE SET watched_seconds=excluded.watched_seconds, duration=excluded.duration, video_title=excluded.video_title, last_watch_at=excluded.last_watch_at");
stmts.listHistory = db.prepare("SELECT * FROM watch_history WHERE user_id = ? ORDER BY last_watch_at DESC");
stmts.getHistoryItem = db.prepare("SELECT * FROM watch_history WHERE user_id = ? AND bvid = ?");

stmts.addFavorite = db.prepare("INSERT OR IGNORE INTO favorites(user_id, bvid, video_title, added_at) VALUES(?,?,?,?)");
stmts.removeFavorite = db.prepare("DELETE FROM favorites WHERE user_id = ? AND bvid = ?");
stmts.listFavorites = db.prepare("SELECT * FROM favorites WHERE user_id = ? ORDER BY added_at DESC");
stmts.isFavorite = db.prepare("SELECT 1 FROM favorites WHERE user_id = ? AND bvid = ?");

stmts.addWatchLater = db.prepare("INSERT OR IGNORE INTO watch_later(user_id, bvid, video_title, added_at) VALUES(?,?,?,?)");
stmts.removeWatchLater = db.prepare("DELETE FROM watch_later WHERE user_id = ? AND bvid = ?");
stmts.listWatchLater = db.prepare("SELECT * FROM watch_later WHERE user_id = ? ORDER BY added_at DESC");
stmts.isInWatchLater = db.prepare("SELECT 1 FROM watch_later WHERE user_id = ? AND bvid = ?");

// 确保默认用户存在
const defaultUser = stmts.getUser.get(1);
if (!defaultUser) {
  stmts.registerUser.run('同学', null, null, 'L2', 'exam', Date.now());
}
