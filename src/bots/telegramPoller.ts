import { handleProductChat } from './productChatFlow';

interface TelegramUpdate {
  update_id: number;
  message?: {
    chat: { id: number };
    text?: string;
    from?: { id: number; username?: string; first_name?: string; last_name?: string };
  };
}

const telegramApi = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`;

const allowedChatIds = (): Set<string> => {
  const raw = process.env.TELEGRAM_ADMIN_CHAT_IDS || '';
  return new Set(
    raw
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
  );
};

const sendTelegramMessage = async (token: string, chatId: number, text: string) => {
  await fetch(telegramApi(token, 'sendMessage'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
};

export const startTelegramPoller = () => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('ℹ️ Telegram bot skipped: TELEGRAM_BOT_TOKEN is not set');
    return;
  }

  const allowAll = process.env.TELEGRAM_ALLOW_ALL === 'true' || process.env.NODE_ENV !== 'production';
  let offset = 0;
  let stopped = false;

  const loop = async () => {
    console.log('🤖 Telegram bot polling started');
    while (!stopped) {
      try {
        const response = await fetch(
          `${telegramApi(token, 'getUpdates')}?timeout=25&offset=${offset}`
        );
        const payload = (await response.json()) as { ok: boolean; result?: TelegramUpdate[] };
        if (!payload.ok || !payload.result) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          continue;
        }

        for (const update of payload.result) {
          offset = update.update_id + 1;
          const chatId = update.message?.chat.id;
          const text = update.message?.text;
          if (!chatId || !text) continue;

          const allowed = allowedChatIds();
          if (!allowAll && allowed.size > 0 && !allowed.has(String(chatId))) {
            await sendTelegramMessage(token, chatId, 'Bác không có quyền tạo sản phẩm.');
            continue;
          }
          if (!allowAll && allowed.size === 0) {
            await sendTelegramMessage(
              token,
              chatId,
              `Chat ID của bạn là ${chatId}. Thêm ID này vào TELEGRAM_ADMIN_CHAT_IDS để được tạo sản phẩm.`
            );
            continue;
          }

          const reply = await handleProductChat('telegram', String(chatId), text, {
            firstName: update.message?.from?.first_name,
            lastName: update.message?.from?.last_name,
          });
          await sendTelegramMessage(token, chatId, reply);
        }
      } catch (error) {
        console.error('Telegram polling error:', error);
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }
  };

  void loop();

  return () => {
    stopped = true;
  };
};
