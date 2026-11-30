import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  type BusinessMessage,
  businessChatMessages,
  fetchConnection,
  listBusinessChats,
  markBusinessDeleted,
  openBusinessDatabase,
  saveBusinessMessage,
  saveConnection,
  searchBusinessMessages,
} from '../../src/db/business.ts';
import { memoryLogger } from '../helpers/log.ts';
import { tempDir } from '../helpers/tmp.ts';

let next = 1;
const msg = (o: Partial<BusinessMessage>): BusinessMessage => ({
  connectionId: 'c1', chatId: 50, messageId: next++, chatName: 'Aziz', chatUsername: 'aziz', fromOwner: false,
  timestamp: new Date(Date.UTC(2026, 10, 30, 9, 0, next)), text: 'salom', edited: false, ...o,
});

function setup() {
  return openBusinessDatabase(join(tempDir(), 'b.db'), memoryLogger());
}

describe('business chats database', () => {
  it('keeps each connection, updated in place', () => {
    const db = setup();
    saveConnection(db, { id: 'c1', userId: 7, enabled: true });
    saveConnection(db, { id: 'c1', userId: 7, enabled: false });
    expect(fetchConnection(db, 'c1')).toEqual({ id: 'c1', userId: 7, enabled: false });
    expect(fetchConnection(db, 'nope')).toBeUndefined();
  });

  it('an edit replaces the text, a deletion keeps the row marked', () => {
    const db = setup();
    saveBusinessMessage(db, msg({ messageId: 1, text: 'first' }));
    saveBusinessMessage(db, msg({ messageId: 1, text: 'fixed', edited: true }));
    saveBusinessMessage(db, msg({ messageId: 2, text: 'gone' }));
    markBusinessDeleted(db, 'c1', 50, [2]);
    expect(businessChatMessages(db, 50, 10)).toMatchObject([
      { message_id: 1, text: 'fixed', edited: 1, deleted: 0 },
      { message_id: 2, text: 'gone', deleted: 1 },
    ]);
  });

  it('lists chats by latest activity, with who wrote last', () => {
    const db = setup();
    saveBusinessMessage(db, msg({ chatId: 50, text: 'old' }));
    saveBusinessMessage(db, msg({ chatId: 60, chatName: 'Vali', text: 'hi' }));
    saveBusinessMessage(db, msg({ chatId: 50, fromOwner: true, text: 'latest' }));
    expect(listBusinessChats(db, 10)).toMatchObject([
      { chat_id: 50, chat_name: 'Aziz', messages: 2, last_from_owner: 1, last_text: 'latest' },
      { chat_id: 60, chat_name: 'Vali', messages: 1, last_text: 'hi' },
    ]);
  });

  it('returns a chat oldest first, its latest rows only', () => {
    const db = setup();
    for (const text of ['a', 'b', 'c']) saveBusinessMessage(db, msg({ text }));
    expect(businessChatMessages(db, 50, 2).map((r) => r.text)).toEqual(['b', 'c']);
  });

  it('searches text literally: % and _ are not wildcards', () => {
    const db = setup();
    saveBusinessMessage(db, msg({ text: 'chegirma 50% bugun' }));
    saveBusinessMessage(db, msg({ text: 'chegirma 500 bugun' }));
    expect(searchBusinessMessages(db, '50%', 10).map((r) => r.text)).toEqual(['chegirma 50% bugun']);
    expect(searchBusinessMessages(db, 'CHEGIRMA', 10)).toHaveLength(2);
  });
});
