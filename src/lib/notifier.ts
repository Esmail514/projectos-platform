export function isTelegramToken(token: string) {
  return /^\d+:[\w-]{1,128}$/.test(token);
}

export function isDiscordWebhook(webhook: string) {
  try {
    const url = new URL(webhook);
    return url.protocol === "https:" && !url.port && !url.username && !url.password &&
      ["discord.com", "discordapp.com"].includes(url.hostname) &&
      /^\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/.test(url.pathname) && !url.search && !url.hash;
  } catch {
    return false;
  }
}

async function postAlert(url: string, payload: object) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function sendTelegramAlert(token: string, chatId: string, message: string) {
  if (!isTelegramToken(token)) return false;
  return postAlert(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: chatId, text: message });
}

export async function sendDiscordAlert(webhook: string, title: string, description: string) {
  if (!isDiscordWebhook(webhook)) return false;
  return postAlert(webhook, {
    embeds: [{ title, description, color: 3447003, timestamp: new Date().toISOString() }],
  });
}
