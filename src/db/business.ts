import type { Logger } from '../log/logger.ts';
import { type Db, openDatabase, sqliteTime } from './database.ts';

/**
 * The owner's private chats with other people, as a Telegram Business
 * connection delivers them. Their own file, apart from tars.db, so
 * `database_query` can't reach them (see business-migrations/001).
 */
export const openBusinessDatabase = (path: string, log: Logger): Db => openDatabase(path, log, new URL('./business-migrations/', import.meta.url));

export interface BusinessConnectionRow {
  id: string;
  userId: number;
  enabled: boolean;
}

export function saveConnection(db: Db, c: BusinessConnectionRow): void {
  db.prepare(
    `INSERT INTO connections (id, user_id, enabled, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id, enabled=excluded.enabled, updated_at=excluded.updated_at`,
  ).run(c.id, c.userId, c.enabled ? 1 : 0, sqliteTime(new Date()));
}

export function fetchConnection(db: Db, id: string): BusinessConnectionRow | undefined {
  const row = db.prepare('SELECT id, user_id, enabled FROM connections WHERE id = ?').get(id) as { id: string; user_id: number; enabled: number } | undefined;
  return row && { id: row.id, userId: row.user_id, enabled: row.enabled === 1 };
}

export interface BusinessMessage {
  connectionId: string;
  chatId: number;
  messageId: number;
  chatName: string | undefined;
  chatUsername: string | undefined;
  fromOwner: boolean;
  timestamp: Date;
  text: string;
  edited: boolean;
}

/** Idempotent: an edit re-sends the message and replaces its text. */
export function saveBusinessMessage(db: Db, m: BusinessMessage): void {
  db.prepare(
    `INSERT INTO messages (connection_id, chat_id, message_id, chat_name, chat_username, from_owner, timestamp, text, edited)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(connection_id, chat_id, message_id) DO UPDATE SET
       chat_name=excluded.chat_name, chat_username=excluded.chat_username, text=excluded.text, edited=excluded.edited`,
  ).run(m.connectionId, m.chatId, m.messageId, m.chatName ?? null, m.chatUsername ?? null, m.fromOwner ? 1 : 0, sqliteTime(m.timestamp), m.text, m.edited ? 1 : 0);
}

export function markBusinessDeleted(db: Db, connectionId: string, chatId: number, messageIds: readonly number[]): void {
  if (!messageIds.length) return;
  const ids = messageIds.map(() => '?').join(',');
  db.prepare(`UPDATE messages SET deleted = 1 WHERE connection_id = ? AND chat_id = ? AND message_id IN (${ids})`).run(connectionId, chatId, ...messageIds);
}

export interface ChatSummary {
  chat_id: number;
  chat_name: string | null;
  chat_username: string | null;
  last_at: string;
  messages: number;
  last_from_owner: number;
  last_text: string;
}

/** Chats by latest activity: who wrote last, and what. */
export function listBusinessChats(db: Db, limit: number): ChatSummary[] {
  return db
    .prepare(
      `SELECT m.chat_id, m.chat_name, m.chat_username, m.timestamp AS last_at, c.messages, m.from_owner AS last_from_owner, m.text AS last_text
       FROM (SELECT chat_id, COUNT(*) AS messages, MAX(rowid) AS last FROM messages WHERE deleted = 0 GROUP BY chat_id) c
       JOIN messages m ON m.rowid = c.last
       ORDER BY m.timestamp DESC, m.rowid DESC LIMIT ?`,
    )
    .all(limit) as ChatSummary[];
}

export interface BusinessMessageRow {
  chat_id: number;
  chat_name: string | null;
  message_id: number;
  from_owner: number;
  timestamp: string;
  text: string;
  edited: number;
  deleted: number;
}

const COLUMNS = 'chat_id, chat_name, message_id, from_owner, timestamp, text, edited, deleted';

/** One chat's latest messages, oldest first; deleted ones stay, marked. */
export function businessChatMessages(db: Db, chatId: number, limit: number): BusinessMessageRow[] {
  const rows = db.prepare(`SELECT ${COLUMNS} FROM messages WHERE chat_id = ? ORDER BY timestamp DESC, rowid DESC LIMIT ?`).all(chatId, limit) as BusinessMessageRow[];
  return rows.reverse();
}

/** Messages containing `text` (case-insensitive for ASCII), newest first. */
export function searchBusinessMessages(db: Db, text: string, limit: number): BusinessMessageRow[] {
  const pattern = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return db.prepare(`SELECT ${COLUMNS} FROM messages WHERE text LIKE ? ESCAPE '\\' ORDER BY timestamp DESC, rowid DESC LIMIT ?`).all(pattern, limit) as BusinessMessageRow[];
}
