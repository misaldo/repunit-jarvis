const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

const text = (value, status = 200) =>
  new Response(value, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

async function telegramApi(env, method, body) {
  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );

  if (!response.ok) return null;
  const result = await response.json();
  return result?.ok ? result : null;
}

function getReply(messageText) {
  const command = messageText.trim().split(/\s+/, 1)[0].split("@")[0].toLowerCase();

  switch (command) {
    case "/start":
      return [
        "REPUNIT JARVIS ONLINE",
        "",
        "Telegram gateway connected.",
        "The AI engine is not connected yet.",
        "",
        "Send /help to see available commands.",
      ].join("\n");
    case "/help":
      return [
        "REPUNIT JARVIS — COMMANDS",
        "",
        "/start — Start JARVIS",
        "/help — Show commands",
        "/status — System status",
        "/agents — Agent team status",
      ].join("\n");
    case "/status":
      return [
        "SYSTEM STATUS",
        "",
        "Telegram gateway: ONLINE",
        "Cloudflare Worker: ONLINE",
        "AI engine: NOT CONNECTED",
        "GitHub repository: CONNECTED",
        "",
        "Automated code changes are not enabled yet.",
      ].join("\n");
    case "/agents":
      return [
        "REPUNIT AGENT TEAM",
        "",
        "JARVIS — Orchestration: planned",
        "Developer — Code changes: planned",
        "QA — Testing and review: planned",
        "UI/UX — Product design: planned",
        "Backend — Database and APIs: planned",
        "Research — Technical research: planned",
        "",
        "Agents will activate after the AI engine is connected.",
      ].join("\n");
    default:
      return "Message received. Use /help to see available commands.";
  }
}

const setupPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>REPUNIT JARVIS Setup</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#090909;color:#f5f5f5;font:16px system-ui;padding:24px}.panel{width:min(100%,420px);border:1px solid #292929;border-radius:18px;padding:26px;background:#111}h1{font-size:23px;margin:0 0 8px}p{color:#aaa;line-height:1.5}input,button{width:100%;padding:14px;border-radius:10px;font:inherit}input{background:#080808;border:1px solid #444;color:white;margin:12px 0}button{background:#e34b35;border:0;color:white;font-weight:700}#result{overflow-wrap:anywhere;min-height:24px;font-size:14px}
</style>
</head>
<body><main class="panel">
<h1>REPUNIT JARVIS</h1>
<p>Securely connect your Telegram bot to this Worker. Enter the SETUP_KEY you saved in Cloudflare Secrets. Never enter your Telegram bot token here.</p>
<form id="setup"><input id="key" type="password" autocomplete="current-password" placeholder="SETUP_KEY" required><button type="submit">Connect Telegram</button></form>
<p id="result" role="status"></p>
</main>
<script>
document.getElementById("setup").addEventListener("submit",async function(event){
 event.preventDefault();
 const result=document.getElementById("result");
 const button=this.querySelector("button");
 button.disabled=true;result.textContent="Connecting…";
 try{
  const response=await fetch("/configure-webhook",{method:"POST",headers:{"Authorization":"Bearer "+document.getElementById("key").value}});
  const data=await response.json();
  result.textContent=response.ok?"Telegram webhook connected. Open Telegram and send /start.":(data.error||"Setup failed. Check your Cloudflare secrets.");
 }catch{result.textContent="Connection failed. Please try again."}
 finally{button.disabled=false}
});
</script></body></html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/" && request.method === "GET") {
      return text("REPUNIT JARVIS ONLINE");
    }

    if (url.pathname === "/setup" && request.method === "GET") {
      return new Response(setupPage, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        },
      });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        ok: true,
        service: "repunit-jarvis",
        telegramConfigured: Boolean(
          env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_WEBHOOK_SECRET,
        ),
        aiEngine: "not-connected",
      });
    }

    if (url.pathname === "/configure-webhook" && request.method === "POST") {
      if (
        !env.SETUP_KEY ||
        request.headers.get("Authorization") !== `Bearer ${env.SETUP_KEY}`
      ) {
        return json({ error: "Unauthorized" }, 401);
      }

      if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) {
        return json({ error: "Telegram secrets are missing in Worker settings" }, 503);
      }

      if (!/^[A-Za-z0-9_-]{1,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET)) {
        return json({ error: "TELEGRAM_WEBHOOK_SECRET has an invalid format" }, 500);
      }

      const result = await telegramApi(env, "setWebhook", {
        url: `${url.origin}/telegram`,
        secret_token: env.TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: ["message"],
        drop_pending_updates: false,
      });

      if (!result) {
        return json({ error: "Telegram rejected the webhook setup. Check the bot token and try again." }, 502);
      }

      return json({ ok: true, message: "Telegram webhook connected" });
    }

    if (url.pathname === "/telegram" && request.method === "POST") {
      if (
        !env.TELEGRAM_WEBHOOK_SECRET ||
        request.headers.get("X-Telegram-Bot-Api-Secret-Token") !==
          env.TELEGRAM_WEBHOOK_SECRET
      ) {
        return text("Unauthorized", 401);
      }

      let update;
      try {
        update = await request.json();
      } catch {
        return text("Bad Request", 400);
      }

      const message = update?.message;
      if (!message?.text || !message?.chat?.id) return text("OK");

      const result = await telegramApi(env, "sendMessage", {
        chat_id: message.chat.id,
        text: getReply(message.text),
        disable_web_page_preview: true,
      });

      return result ? text("OK") : text("Telegram delivery failed", 502);
    }

    return text("Not found", 404);
  },
};
