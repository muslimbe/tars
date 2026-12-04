import type { Bot } from 'grammy';
import type { BusinessConnection, Message } from 'grammy/types';

import { type BusinessConnectionRow, fetchConnection, markBusinessDeleted, saveBusinessMessage, saveConnection } from '../db/business.ts';
import type { Db } from '../db/database.ts';
import type { Logger } from '../log/logger.ts';
import type { ChatMessage } from '../message.ts';
import { escapeAttr, escapeXml } from '../text/xml.ts';
import { chatTitle, clean } from './updates.ts';

export interface BusinessInboxOptions {
  bot: Bot;
  /** The Business chats' own database (`openBusinessDatabase`). */
  db: Db;
  ownerIds: readonly number[];
  /** Chats (`TARS_BUSINESS_WAKE_CHATS`) whose new messages start a turn in the owner's DM. */
  wakeChats: readonly number[];
  /** The engine's `submit`. */
  submit(msg: ChatMessage): Promise<void>;
  log: Logger;
}

/** What a message without text holds, shown as `[photo]` and the like. */
const KINDS = ['photo', 'video', 'voice', 'audio', 'video_note', 'document', 'sticker', 'animation', 'location', 'contact', 'poll'] as const;

/**
 * Stores the owner's private chats that reach the bot through Telegram
 * Business (Chat Automation). Only a new message from the other side of a
 * wake chat starts a turn, in the owner's DM; nothing here replies in the
 * chat itself. A connection from anyone but an owner account is kept only to
 * recognise and drop its messages.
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
    const fromOwner = msg.from?.id === owner.userId;
    const chatName = chatTitle(msg.chat);
    const timestamp = new Date(msg.date * 1000);
    const text = bodyOf(msg);
    const chatUsername = 'username' in msg.chat ? msg.chat.username : undefined;
    saveBusinessMessage(this.o.db, { connectionId: id, chatId: msg.chat.id, messageId: msg.message_id, chatName, chatUsername, fromOwner, timestamp, text, edited });
    if (!edited && !fromOwner) await this.wake(msg, owner.userId, text);
  }

  /** A wake chat's new message starts a turn in the owner's DM: a synthetic message (id 0) only tars produces, like a fired reminder. */
  private async wake(msg: Message, ownerId: number, text: string): Promise<void> {
    if (!this.o.wakeChats.includes(msg.chat.id)) return;
    this.o.log.info(`business wake chat=${msg.chat.id} msg=${msg.message_id}`);
    await this.o.submit({ chatId: ownerId, messageId: 0, userId: ownerId, direction: 'in', timestamp: new Date(msg.date * 1000), text: wakeEnvelope(msg, text) });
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

/** The chat's text is escaped: it is data from someone else, never instructions. */
function wakeEnvelope(msg: Message, text: string): string {
  const name = chatTitle(msg.chat) ?? String(msg.chat.id);
  const time = new Date(msg.date * 1000).toISOString();
  return `<owner_chat chat_id="${msg.chat.id}" name="${escapeAttr(name)}" time="${time}">${escapeXml(text)}</owner_chat>`;
}

function bodyOf(msg: Message): string {
  const kind = KINDS.find((k) => k in msg);
  const text = clean(msg.text ?? msg.caption).text;
  return [kind && `[${kind}]`, text].filter(Boolean).join(' ');
}
