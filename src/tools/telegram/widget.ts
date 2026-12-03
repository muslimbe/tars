import { deflateSync } from 'node:zlib';

import { z } from 'zod';

import { defineTool, type Tool, type ToolResult } from '../../mcp/tool.ts';
import type { ToolContext } from '../context.ts';
import { type DeliveryContext, recordDelivery } from './delivery.ts';

type WidgetContext = DeliveryContext & Pick<ToolContext, 'api' | 'log'>;

// Telegram's limits: raw bytes, and bytes after zlib at level 9.
const MAX_BYTES = 32768;
const MAX_COMPRESSED = 4096;

const widgetArgs = z.object({
  chat_id: z.int().describe('Numeric Telegram chat id of a private chat (a positive int). Widgets are refused in groups.'),
  html: z.string().min(1).describe('The whole widget as one self-contained HTML document: inline <style> and <script>, data baked in. At most 32768 bytes, and at most 4096 bytes after zlib compression.'),
  caption: z.string().min(1).max(1024).describe('Plain-text caption under the widget (1–1024 chars). Shown instead of the widget by apps that can\'t render one, so say what it shows.'),
  height: z.int().min(50).max(600).nullable().default(null).describe('Optional fixed height in pixels (50–600). Omit to fit the content.'),
  reply_to_message_id: z.int().nullable().default(null).describe('Optional. Quote-reply the widget to this message id; omit for a standalone send.'),
});

type WidgetArgs = z.output<typeof widgetArgs>;

/** Sends a Telegram widget: a small interactive HTML page living inside the message. */
export function sendWidgetTool(ctx: WidgetContext): Tool {
  return defineTool({
    name: 'telegram_send_widget',
    description: 'Send an interactive widget — a small self-contained HTML/CSS/JS page that runs inside the message (tap-to-expand lists, tabs, charts, checklists). Private chats only. It runs sandboxed: no network, no forms or inputs, no external scripts, fonts or images; all data goes inside the HTML. Read the `widgets` skill before writing one. Limits: 32768 bytes, 4096 bytes after zlib compression — the tool reports both sizes when over. For a static picture use render_html + telegram_send_photo instead.',
    args: widgetArgs,
    run: (args) => sendWidget(ctx, args),
  });
}

async function sendWidget(ctx: WidgetContext, args: WidgetArgs): Promise<ToolResult> {
  const bytes = Buffer.byteLength(args.html);
  const compressed = deflateSync(args.html, { level: 9 }).length;
  if (bytes > MAX_BYTES || compressed > MAX_COMPRESSED) {
    return { content: `widget too big: ${bytes} bytes (max ${MAX_BYTES}), ${compressed} compressed (max ${MAX_COMPRESSED}); shorten the code or send less data`, isError: true };
  }
  const sent = await ctx.api.sendWidget(args.chat_id, args.html, {
    caption: args.caption,
    height: args.height ?? undefined,
    reply_parameters: args.reply_to_message_id === null ? undefined : { message_id: args.reply_to_message_id },
  });
  ctx.log.info(`hot-path stage=delivered chat=${args.chat_id} msg=${sent.message_id} widget bytes=${bytes} compressed=${compressed}`);
  recordDelivery(ctx, { chatId: args.chat_id, messageId: sent.message_id, replyToId: args.reply_to_message_id, text: `[widget] ${args.caption}` });
  return { content: `sent widget message_id=${sent.message_id} (${compressed} of ${MAX_COMPRESSED} compressed bytes)`, data: { message_id: sent.message_id, chat_id: args.chat_id, bytes, compressed } };
}
