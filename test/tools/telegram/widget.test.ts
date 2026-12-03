import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { sendWidgetTool } from '../../../src/tools/telegram/widget.ts';
import { expectGoldenTool } from '../../golden/tools.ts';
import { call, messageRow, toolContext } from './harness.ts';

const HTML = '<!doctype html><style>body{margin:0}</style><div>Noyabr: 9 377 500</div>';

describe('telegram_send_widget', () => {
  it('matches the tools/list snapshot', () => {
    expectGoldenTool(sendWidgetTool(toolContext().ctx));
  });

  it('sends the html with its caption, records it, and reports the compressed size', async () => {
    const t = toolContext();
    const out = await call(sendWidgetTool(t.ctx), { chat_id: 111, html: HTML, caption: 'Noyabr xarajatlari', reply_to_message_id: 42 });
    const payload = t.fake.sent('sendWidget')[0]?.payload ?? {};
    expect(Object.keys(payload).filter((k) => payload[k] !== undefined).sort()).toEqual(['caption', 'chat_id', 'html', 'reply_parameters']);
    expect(payload).toMatchObject({ chat_id: 111, html: HTML, caption: 'Noyabr xarajatlari', reply_parameters: { message_id: 42 } });
    expect(out.content).toMatch(/^sent widget message_id=5001 \(\d+ of 4096 compressed bytes\)$/);
    expect(messageRow(t.db, 111, 5001)).toMatchObject({ direction: 'out', text: '[widget] Noyabr xarajatlari', reply_to_id: 42 });
    expect(t.log.text()).toContain('[TX] DM Ali[111] m5001 →m42 | [widget] Noyabr xarajatlari');
    expect(t.replied).toEqual([111]);
  });

  it('passes a fixed height', async () => {
    const t = toolContext();
    await call(sendWidgetTool(t.ctx), { chat_id: 111, html: HTML, caption: 'c', height: 320 });
    expect(t.fake.sent('sendWidget')[0]?.payload.height).toBe(320);
  });

  it('refuses html over the compressed limit without calling Telegram', async () => {
    const t = toolContext();
    // Random bytes barely compress: 6000 of them base64-encoded stay well over 4096 after zlib.
    const html = `<div>${randomBytes(6000).toString('base64')}</div>`;
    const out = await call(sendWidgetTool(t.ctx), { chat_id: 111, html, caption: 'c' });
    expect(out.isError).toBe(true);
    expect(out.content).toMatch(/^widget too big: 8011 bytes \(max 32768\), \d+ compressed \(max 4096\)/);
    expect(t.fake.sent('sendWidget')).toEqual([]);
  });

  it('refuses html over the raw byte limit', async () => {
    const t = toolContext();
    const out = await call(sendWidgetTool(t.ctx), { chat_id: 111, html: 'a'.repeat(32769), caption: 'c' });
    expect(out.content).toMatch(/^widget too big: 32769 bytes/);
    expect(t.fake.sent('sendWidget')).toEqual([]);
  });
});
