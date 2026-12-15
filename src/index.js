const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

async function sendTelegramMessage(env, chatId, text) {
  if (!env.TELEGRAM_BOT_TOKEN) {
    return json({ error: "Telegram bot is not configured" }, 503);
  }

  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
    },
  );

  if (!response.ok) {
    // Do not expose Telegram's response or the bot token to the caller.
    return json({ error: "Telegram delivery failed" }, 502);
  }

  return json({ ok: true });
}

function getReply(text) {
  const command = text.trim().split(/\\s+/, 1)[0].split("@")[0].toLowerCase();

  switch (command) {
    case "/start":
      return [
        "REPUNIT JARVIS ONLINE",
        "",
        "Your command center is connected.",
        "The AI agent engine is not connected yet.",
        "",
        "Send /help to see available commands.",
      ].join("\\n");

    case "/help":
      return [
        "REPUNIT JARVIS — COMMANDS",
        "",
        "/start — Start JARVIS",
        "/help — Show commands",
        "/status — System status",
        "/agents — Agent team status",
      ].join("\\n");

    case "/status":
      return [
        "SYSTEM STATUS",
        "",
        "Telegram gateway: ONLINE",
        "Cloudflare Worker: ONLINE",
        "AI engine: NOT CONNECTED",
        "GitHub automation: CONNECTED (repository access)",
        "",
        "No code changes or deployments are made from Telegram yet.",
      ].join("\\n");

    case "/agents":
      return [
        "REPUNIT AGENT TEAM",
        "",
        "JARVIS — Project orchestration: planned",
        "Developer — Code changes: planned",
        "QA — Tests and review: planned",
        "UI/UX — Product design: planned",
        "Backend — Database and APIs: planned",
        "Research — Technical research: planned",
        "",
        "Agents are not active until the AI engine is connected.",
      ].join("\\n");

    default:
      return "I received your message. Use /help to see the available commands.";
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/" && request.method === "GET") {
      return new Response("REPUNIT JARVIS ONLINE", {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        ok: true,
        service: "repunit-jarvis",
        telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_WEBHOOK_SECRET),
        aiEngine: "not-connected",
      });
    }

    if (url.pathname !== "/telegram" || request.method !== "POST") {
      return new Response("Not found", { status: 404 });
    }

    if (
      !env.TELEGRAM_WEBHOOK_SECRET ||
      request.headers.get("X-Telegram-Bot-Api-Secret-Token") !==
        env.TELEGRAM_WEBHOOK_SECRET
    ) {
      return new Response("Unauthorized", { status: 401 });
    }

    let update;
    try {
      update = await request.json();
    } catch {
      return new Response("Bad Request", { status: 400 });
    }

    const message = update?.message;
    if (!message?.text || !message?.chat?.id) {
      return new Response("OK");
    }

    const result = await sendTelegramMessage(
      env,
      message.chat.id,
      getReply(message.text),
    );

    return result;
  },
};
