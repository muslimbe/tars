import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { openBusinessDatabase, saveBusinessMessage } from '../../src/db/business.ts';
import type { ChatMessage } from '../../src/message.ts';
import { ownerChatsTool, ownerOnlyTurn } from '../../src/tools/owner-chats.ts';
import { memoryLogger } from '../helpers/log.ts';
import { tempDir } from '../helpers/tmp.ts';

const OWNERS = [1, 2];
const from = (userId: number, chatId = userId): ChatMessage => ({ chatId, messageId: 9, userId, direction: 'in', timestamp: new Date(), text: 'x' });

describe('owner_chats_read', () => {
  it('answers only a turn made entirely of owner messages in their private chats', () => {
    expect(ownerOnlyTurn([from(1)], OWNERS)).toBe(true);
    expect(ownerOnlyTurn([from(1), from(2)], OWNERS)).toBe(true);
    expect(ownerOnlyTurn([], OWNERS)).toBe(false);
    expect(ownerOnlyTurn([from(3)], OWNERS)).toBe(false);
    expect(ownerOnlyTurn([from(1, -100)], OWNERS)).toBe(false);
    expect(ownerOnlyTurn([from(1), from(3)], OWNERS)).toBe(false);
  });

  it('refuses outside such a turn, and reads chats inside one', async () => {
    const db = openBusinessDatabase(join(tempDir(), 'b.db'), memoryLogger());
    let askers = [from(3)];
    const tool = ownerChatsTool({ db, ownerIds: OWNERS, askers: () => askers });
    const run = (args: object) => tool.run(tool.args.parse(args));
    expect(await run({})).toMatchObject({ isError: true });

    askers = [from(1)];
    expect(String((await run({})).content)).toContain('no chats yet');
    saveBusinessMessage(db, {
      connectionId: 'c', chatId: 50, messageId: 1, chatName: 'Aziz', chatUsername: undefined, fromOwner: false,
      timestamp: new Date(Date.UTC(2026, 10, 30, 9)), text: 'pul tushdimi?', edited: false,
    });
    expect((await run({})).content).toBe('chat_id\tname\tusername\tlast_at\tmessages\tlast_from_owner\tlast_text\n50\tAziz\t\t2026-11-30 09:00:00\t1\t0\tpul tushdimi?');
    expect(String((await run({ chat_id: 50 })).content)).toContain('2026-11-30 09:00:00\t50\tAziz\t1\t0\t0\t0\tpul tushdimi?');
    expect(String((await run({ query: 'tushdi' })).content)).toContain('pul tushdimi?');
  });
});
