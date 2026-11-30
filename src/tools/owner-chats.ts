import { z } from 'zod';

import { businessChatMessages, type BusinessMessageRow, listBusinessChats, searchBusinessMessages } from '../db/business.ts';
import type { Db } from '../db/database.ts';
import { capText } from '../db/query.ts';
import { defineTool, type Tool } from '../mcp/tool.ts';
import type { ChatMessage } from '../message.ts';
import { tsv } from './database.ts';

export interface OwnerChatsDeps {
  /** The Business chats' own database. */
  db: Db;
  ownerIds: readonly number[];
  /** The human messages of the current turn (the engine's `askers`). */
  askers(): readonly ChatMessage[];
}

/**
 * The owner's private chats are his alone. The prompt says so, but the check
 * is here: the tool answers only in a turn whose every message is an owner's
 * own, in his private chat with the bot, so nobody else's message can talk
 * the model into reading them.
 */
export const ownerOnlyTurn = (askers: readonly ChatMessage[], ownerIds: readonly number[]): boolean =>
  askers.length > 0 && askers.every((m) => ownerIds.includes(m.userId) && m.chatId === m.userId);

const ARGS = z.object({
  chat_id: z.int().nullable().default(null).describe("One chat's latest messages, oldest first: the other person's user id, from the chat list."),
  query: z.string().min(1).max(100).nullable().default(null).describe('Messages containing this text, newest first, across all chats.'),
  limit: z.int().default(50).describe('How many rows; clamped to 1–200.'),
});

/** `owner_chats_read`: the owner's own private chats, through Telegram Business; read-only, owner's DM only. */
export function ownerChatsTool(deps: OwnerChatsDeps): Tool {
  return defineTool({
    name: 'owner_chats_read',
    description:
      "Read the owner's own private Telegram chats with other people, which tars receives through Telegram Business: only the chats he chose, only messages since he connected the bot. " +
      "OWNER ONLY, checked in code: it works only in a turn where every message is the owner's, in his private chat with you. Never repeat what you read here anywhere else, and don't mention these chats to anyone but him. " +
      'With neither chat_id nor query: the chats by latest activity (who wrote last, and what). chat_id: that chat. query: a text search. In the rows, `owner` 1 means he wrote it. Read only: you cannot write in these chats.',
    args: ARGS,
    run: ({ chat_id, query, limit }) => {
      if (!ownerOnlyTurn(deps.askers(), deps.ownerIds)) {
        return Promise.resolve({ content: "owner_chats_read works only in a turn where every message is the owner's own, in his private chat with you", isError: true });
      }
      const n = Math.max(1, Math.min(limit, 200));
      if (chat_id === null && query === null) return Promise.resolve(chatList(deps.db, n));
      const rows = chat_id === null ? searchBusinessMessages(deps.db, query ?? '', n) : businessChatMessages(deps.db, chat_id, n);
      return Promise.resolve(messages(rows));
    },
  });
}

function chatList(db: Db, limit: number) {
  const rows = listBusinessChats(db, limit);
  if (!rows.length) return { content: '(no chats yet: the owner has not connected the bot in Telegram Business, or nothing has arrived since)' };
  const header = ['chat_id', 'name', 'username', 'last_at', 'messages', 'last_from_owner', 'last_text'];
  const lines = rows.map((r) => [r.chat_id, r.chat_name ?? '', r.chat_username ?? '', r.last_at, r.messages, r.last_from_owner, capText(r.last_text)]);
  return { content: tsv([header, ...lines]), data: { row_count: rows.length } };
}

function messages(rows: BusinessMessageRow[]) {
  if (!rows.length) return { content: '(no rows)' };
  const header = ['timestamp', 'chat_id', 'name', 'message_id', 'owner', 'edited', 'deleted', 'text'];
  const lines = rows.map((r) => [r.timestamp, r.chat_id, r.chat_name ?? '', r.message_id, r.from_owner, r.edited, r.deleted, capText(r.text)]);
  return { content: tsv([header, ...lines]), data: { row_count: rows.length } };
}
