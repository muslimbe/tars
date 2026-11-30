import type { Bot } from 'grammy';
import type { BusinessConnection, Message } from 'grammy/types';

import { type BusinessConnectionRow, fetchConnection, markBusinessDeleted, saveBusinessMessage, saveConnection } from '../db/business.ts';
import type { Db } from '../db/database.ts';
import type { Logger } from '../log/logger.ts';
import { chatTitle, clean } from './updates.ts';

export interface BusinessInboxOptions {
  bot: Bot;
  /** The Business chats' own database (`openBusinessDatabase`). */
  db: Db;
  ownerIds: readonly number[];
  log: Logger;
}

/** What a message without text holds, shown as `[photo]` and the like. */
const KINDS = ['photo', 'video', 'voice', 'audio', 'video_note', 'document', 'sticker', 'animation', 'location', 'contact', 'poll'] as const;

/**
 * Stores the owner's private chats that reach the bot through Telegram
 * Business (Chat Automation). It only records them: nothing here starts a
 * turn or replies. A connection from anyone but an owner account is kept
 * only to recognise and drop its messages.
 */
export class BusinessInbox {
  private readonly o: BusinessInboxOptions;

  constructor(options: BusinessInboxOptions) {
    this.o = options;
    // Registered before the dispatcher: Business messages never reach the bot's own message handlers.
    options.bot.on('business_connection', (ctx) => this.connected(ctx.update.business_connection));
    options.bot.on('business_message', (ctx) => this.received(ctx.update.business_message, false));
    options.bot.on('edited_business_message', (ctx) => this.received(ctx.update.edited_business_message, true));
    options.bot.on('deleted_business_messages', async (ctx) => {
      const { business_connection_id: id, chat, message_ids } = ctx.update.deleted_business_messages;
      if (await this.owner(id)) markBusinessDeleted(this.o.db, id, chat.id, message_ids);
    });
  }

  private connected(c: BusinessConnection | undefined): void {
    if (!c) return;
    saveConnection(this.o.db, rowOf(c));
    const who = this.o.ownerIds.includes(c.user.id) ? 'owner account' : 'non-owner account, its messages are dropped:';
    this.o.log.info(`business connection ${c.is_enabled ? 'enabled' : 'disabled'} by ${who} ${c.user.id}`);
  }

  private async received(msg: Message | undefined, edited: boolean): Promise<void> {
    const id = msg?.business_connection_id;
    if (!msg || !id) return;
    const owner = await this.owner(id);
    if (!owner) return;
    saveBusinessMessage(this.o.db, {
      connectionId: id,
      chatId: msg.chat.id,
      messageId: msg.message_id,
      chatName: chatTitle(msg.chat),
      chatUsername: 'username' in msg.chat ? msg.chat.username : undefined,
      fromOwner: msg.from?.id === owner.userId,
      timestamp: new Date(msg.date * 1000),
      text: bodyOf(msg),
      edited,
    });
  }

  /** The enabled owner connection behind an id, asking Telegram about one this database hasn't seen. */
  private async owner(id: string): Promise<BusinessConnectionRow | undefined> {
    let row = fetchConnection(this.o.db, id);
    if (!row) {
      row = rowOf(await this.o.bot.api.getBusinessConnection(id));
      saveConnection(this.o.db, row);
    }
    return row.enabled && this.o.ownerIds.includes(row.userId) ? row : undefined;
  }
}

const rowOf = (c: BusinessConnection): BusinessConnectionRow => ({ id: c.id, userId: c.user.id, enabled: c.is_enabled });

function bodyOf(msg: Message): string {
  const kind = KINDS.find((k) => k in msg);
  const text = clean(msg.text ?? msg.caption).text;
  return [kind && `[${kind}]`, text].filter(Boolean).join(' ');
}
