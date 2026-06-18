const fs = require("fs");
const crypto = require("crypto");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const defaultDbPath = path.join(__dirname, "data", "notes.db");
const dbPath = process.env.DB_PATH || defaultDbPath;

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      avatar_url TEXT,
      created_at TEXT NOT NULL
    )
  `);

  db.all("PRAGMA table_info(users)", (error, columns) => {
    if (error) return;
    const hasAvatarUrl = columns.some((column) => column.name === "avatar_url");
    if (!hasAvatarUrl) {
      db.run("ALTER TABLE users ADD COLUMN avatar_url TEXT");
    }
  });

  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.all("PRAGMA table_info(notes)", (error, columns) => {
    if (error) return;
    const hasUserId = columns.some((column) => column.name === "user_id");
    if (!hasUserId) {
      db.run("ALTER TABLE notes ADD COLUMN user_id TEXT");
    }
  });
});

function rowToNote(row) {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) reject(error);
      else resolve(rows);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) reject(error);
      else resolve(row);
    });
  });
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) reject(error);
      else resolve(this);
    });
  });
}

async function listNotes() {
  const rows = await all("SELECT * FROM notes ORDER BY updated_at DESC");
  return rows.map(rowToNote);
}

async function listNotesForUser(userId) {
  const rows = await all("SELECT * FROM notes WHERE user_id = ? ORDER BY updated_at DESC", [userId]);
  return rows.map(rowToNote);
}

async function getNote(id, userId) {
  const row = userId
    ? await get("SELECT * FROM notes WHERE id = ? AND user_id = ?", [id, userId])
    : await get("SELECT * FROM notes WHERE id = ?", [id]);
  return row ? rowToNote(row) : null;
}

async function createNote(note) {
  const now = new Date().toISOString();
  const next = {
    id: note.id,
    userId: note.userId,
    title: note.title || "",
    content: note.content || "",
    createdAt: note.createdAt || now,
    updatedAt: note.updatedAt || now,
  };

  await run(
    `INSERT INTO notes (id, user_id, title, content, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [next.id, next.userId, next.title, next.content, next.createdAt, next.updatedAt]
  );
  return next;
}

async function updateNote(id, userId, changes) {
  const existing = await getNote(id, userId);
  if (!existing) return null;

  const updated = {
    ...existing,
    title: changes.title ?? existing.title,
    content: changes.content ?? existing.content,
    updatedAt: new Date().toISOString(),
  };

  await run("UPDATE notes SET title = ?, content = ?, updated_at = ? WHERE id = ? AND user_id = ?", [
    updated.title,
    updated.content,
    updated.updatedAt,
    id,
    userId,
  ]);
  return updated;
}

async function deleteNote(id, userId) {
  const result = userId
    ? await run("DELETE FROM notes WHERE id = ? AND user_id = ?", [id, userId])
    : await run("DELETE FROM notes WHERE id = ?", [id]);
  return result.changes > 0;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 64, "sha512").toString("hex");
  return { hash, salt };
}

function verifyPassword(password, user) {
  const { hash } = hashPassword(password, user.password_salt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(user.password_hash, "hex"));
}

async function createUser(username, password) {
  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(password);
  const user = {
    id: crypto.randomUUID(),
    username,
    avatarUrl: null,
    createdAt: now,
  };
  await run(
    "INSERT INTO users (id, username, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?)",
    [user.id, username, hash, salt, now]
  );
  return user;
}

async function getUserByUsername(username) {
  return get("SELECT * FROM users WHERE username = ?", [username]);
}

async function getUserById(id) {
  const row = await get("SELECT id, username, avatar_url, created_at FROM users WHERE id = ?", [id]);
  return row ? {
    id: row.id,
    username: row.username,
    avatarUrl: row.avatar_url || null,
    createdAt: row.created_at,
  } : null;
}

async function updateUsername(id, username) {
  await run("UPDATE users SET username = ? WHERE id = ?", [username, id]);
  return getUserById(id);
}

async function updateAvatar(id, avatarUrl) {
  await run("UPDATE users SET avatar_url = ? WHERE id = ?", [avatarUrl, id]);
  return getUserById(id);
}

async function resetPassword(username, password) {
  const user = await getUserByUsername(username);
  if (!user) return false;
  const { hash, salt } = hashPassword(password);
  await run("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?", [hash, salt, user.id]);
  await run("DELETE FROM sessions WHERE user_id = ?", [user.id]);
  return true;
}

async function authenticateUser(username, password) {
  const row = await getUserByUsername(username);
  if (!row || !verifyPassword(password, row)) return null;
  return {
    id: row.id,
    username: row.username,
    avatarUrl: row.avatar_url || null,
    createdAt: row.created_at,
  };
}

async function createSession(userId) {
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const token = crypto.randomBytes(32).toString("hex");
  await run("INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)", [
    token,
    userId,
    now.toISOString(),
    expires.toISOString(),
  ]);
  return { token, expiresAt: expires };
}

async function getSessionUser(token) {
  if (!token) return null;
  const row = await get(
    `SELECT users.id, users.username, users.avatar_url, users.created_at
     FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.token = ? AND sessions.expires_at > ?`,
    [token, new Date().toISOString()]
  );
  return row ? {
    id: row.id,
    username: row.username,
    avatarUrl: row.avatar_url || null,
    createdAt: row.created_at,
  } : null;
}

async function deleteSession(token) {
  if (!token) return false;
  const result = await run("DELETE FROM sessions WHERE token = ?", [token]);
  return result.changes > 0;
}

function close() {
  return new Promise((resolve, reject) => {
    db.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

module.exports = {
  close,
  createNote,
  createSession,
  createUser,
  deleteNote,
  deleteSession,
  authenticateUser,
  getNote,
  getSessionUser,
  getUserById,
  getUserByUsername,
  listNotes,
  listNotesForUser,
  resetPassword,
  updateNote,
  updateAvatar,
  updateUsername,
};
