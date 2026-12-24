import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export const dataDir = path.resolve(/*turbopackIgnore: true*/ process.env.CICERO_DATA_DIR || "./data");

const schema = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS audits (
  id TEXT PRIMARY KEY, framework TEXT NOT NULL, audit_type TEXT NOT NULL, company TEXT NOT NULL,
  profile TEXT NOT NULL, run TEXT NOT NULL, conclusion TEXT, logo_body TEXT, logo_company TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS findings (
  id INTEGER PRIMARY KEY, audit_id TEXT NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  document_id TEXT, ref TEXT NOT NULL, section TEXT NOT NULL, title TEXT NOT NULL, question TEXT NOT NULL,
  verdict TEXT NOT NULL DEFAULT 'PENDING', agent_verdict TEXT NOT NULL DEFAULT 'PENDING',
  comment TEXT NOT NULL DEFAULT '', gap TEXT NOT NULL DEFAULT '', recommendation TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '[]', source TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS findings_audit ON findings(audit_id);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, audit_id TEXT NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  name TEXT NOT NULL, kind TEXT NOT NULL, size INTEGER NOT NULL, path TEXT NOT NULL,
  status TEXT NOT NULL, error TEXT NOT NULL DEFAULT '', pages INTEGER NOT NULL DEFAULT 0, chars INTEGER NOT NULL DEFAULT 0,
  doc_type TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY, audit_id TEXT NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, locator TEXT NOT NULL, text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chunks_doc ON chunks(document_id);
CREATE INDEX IF NOT EXISTS chunks_audit ON chunks(audit_id);
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(text, content='chunks', content_rowid='id', tokenize='porter unicode61');
CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN INSERT INTO chunks_fts(rowid, text) VALUES (new.id, new.text); END;
CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES ('delete', old.id, old.text); END;
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY, audit_id TEXT NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, sheet TEXT NOT NULL, row INTEGER NOT NULL,
  answer_col INTEGER, ref TEXT NOT NULL, question TEXT NOT NULL, given TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '', evidence TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, audit_id TEXT NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  at TEXT NOT NULL, actor TEXT NOT NULL, text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const store = globalThis as unknown as { __ciceroDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!store.__ciceroDb) {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const file = path.join(dataDir, "cicero.db");
    const d = new DatabaseSync(file);
    fs.chmodSync(file, 0o600);
    d.exec(schema);
    store.__ciceroDb = d;
  }
  return store.__ciceroDb;
}

type Param = string | number | null;
export const all = <T>(sql: string, ...p: Param[]) => db().prepare(sql).all(...p) as T[];
export const get = <T>(sql: string, ...p: Param[]) => db().prepare(sql).get(...p) as T | undefined;
export const run = (sql: string, ...p: Param[]) => db().prepare(sql).run(...p);

export function transaction<T>(fn: () => T): T {
  db().exec("BEGIN");
  try {
    const result = fn();
    db().exec("COMMIT");
    return result;
  } catch (e) {
    db().exec("ROLLBACK");
    throw e;
  }
}
