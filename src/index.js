
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/") {
      return new Response("REPUNIT JARVIS ONLINE");
    }

    if (url.pathname === "/telegram" && request.method === "POST") {
      const secret = request.headers.get(
        "X-Telegram-Bot-Api-Secret-Token"
      );

      if (secret !== env.TELEGRAM_WEBHOOK_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }

      const update = await request.json();
      const message = update.message;

      if (!message?.text) return new Response("OK");

      let reply = "JARVIS online. AI engine is not connected yet.";

      if (message.text.trim() === "/start") {
        reply = "REPUNIT JARVIS ONLINE.\n\nYour AI team is preparing for duty.";
      }

      if (message.text.trim() === "/help") {
        reply = "Commands:\n/start - Start JARVIS\n/help - Help";
      }

      await fetch(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: message.chat.id,
            text: reply
          })
        }
      );

      return new Response("OK");
    }

    return new Response("Not found", { status: 404 });
  }
};
