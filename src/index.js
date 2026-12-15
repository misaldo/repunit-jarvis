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

const AI_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const MAX_MESSAGE_LENGTH = 3000;

async function telegramApi(env, method, body) {
  try {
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
  } catch {
    return null;
  }
}

function getAgent(messageText) {
  const firstWord = messageText.trim().split(/\s+/, 1)[0].split("@")[0].toLowerCase();
  const roles = {
    "/jarvis": {
      name: "JARVIS",
      instruction:
        "You are JARVIS, the project coordinator for REPUNIT. Clarify goals, break work into safe steps, identify dependencies and report risks. Do not claim to have changed files, run tests, opened PRs, or accessed GitHub. You currently have no external tools.",
    },
    "/developer": {
      name: "DEVELOPER",
      instruction:
        "You are REPUNIT's senior software developer. Help design maintainable code changes, explain implementation choices, and provide precise patches when asked. Never claim to edit the repository or run commands. You currently have no external tools.",
    },
    "/qa": {
      name: "QA",
      instruction:
        "You are REPUNIT's QA engineer. Analyze requirements, find edge cases, propose test cases, and review code the user provides. Never claim to have executed tests. You currently have no external tools.",
    },
    "/uiux": {
      name: "UI/UX",
      instruction:
        "You are REPUNIT's product designer. Follow its dark, premium, mobile-first visual direction, strong hierarchy, minimal copy, red/orange accents, and gold only for ranks or wins. Give practical UX recommendations. You currently have no design or repository tools.",
    },
    "/backend": {
      name: "BACKEND",
      instruction:
        "You are REPUNIT's backend engineer. Focus on secure APIs, Supabase/Postgres, data integrity, authorization, migrations, and performance. Never claim to inspect or change the live database. You currently have no external tools.",
    },
    "/research": {
      name: "RESEARCH",
      instruction:
        "You are REPUNIT's technical research analyst. Separate verified facts from assumptions, compare options, and identify sources that should be checked. You currently have no web-search tool.",
    },
  };

  if (roles[firstWord]) {
    return { ...roles[firstWord], prompt: messageText.trim().slice(firstWord.length).trim() };
  }

  return {
    name: "JARVIS",
    instruction:
      "You are JARVIS, the project coordinator for REPUNIT, a social strength-lifting app. Coordinate work across Developer, QA, UI/UX, Backend, and Research perspectives. Be direct, practical, and honest. Do not claim to have changed files, run tests, opened PRs, accessed GitHub, or used tools. You currently have no external tools.",
    prompt: messageText.trim().replace(/^\/ask\s*/i, ""),
  };
}

async function getReply(messageText, env, telegramMessage = {}) {
  const command = messageText.trim().split(/\s+/, 1)[0].split("@")[0].toLowerCase();

  switch (command) {
    case "/start":
      return [
        "REPUNIT JARVIS ONLINE",
        "",
        "Telegram: CONNECTED",
        `Workers AI binding: ${env.AI ? "CONFIGURED" : "NOT CONFIGURED"}`, 
        "Model availability is checked when you send a task.",
        "",
        "Send me a task or use /help.",
      ].join("\n");
    case "/help":
      return [
        "REPUNIT JARVIS — COMMANDS",
        "",
        "Send any message — JARVIS",
        "/jarvis — Project coordinator",
        "/developer — Code and architecture",
        "/qa — Testing and review",
        "/uiux — Product design",
        "/backend — Database and APIs",
        "/research — Technical research",
        "/status — System status",
        "/agents — Agent roles",
        "/whoami — Show your Telegram user ID",
      ].join("\n");
    case "/status":
      return [
        "SYSTEM STATUS",
        "",
        "Telegram gateway: ONLINE",
        "Cloudflare Worker: ONLINE",
        `Workers AI binding: ${env.AI ? "CONFIGURED" : "NOT CONFIGURED"}`,
        `Telegram access restriction: ${env.TELEGRAM_ALLOWED_USER_ID ? "ENABLED" : "NOT CONFIGURED (bot is public)"}`,
        "GitHub automation: NOT CONNECTED",
        "",
        "AI roles can advise and plan. They cannot yet edit the repository or run tests.",
      ].join("\n");
    case "/whoami":
      return `Your Telegram user ID: ${telegramMessage?.from?.id ?? "not available"}\nAdd this value as the TELEGRAM_ALLOWED_USER_ID Worker secret to restrict the bot to your account.`;
    case "/agents":
      return [
        "REPUNIT AGENT TEAM",
        "",
        "JARVIS — AI coordinator: READY",
        "Developer — AI code advisor: READY",
        "QA — AI test advisor: READY",
        "UI/UX — AI design advisor: READY",
        "Backend — AI backend advisor: READY",
        "Research — AI research advisor: READY",
        "",
        "Note: These are role-based AI assistants, not six independent agents. GitHub and execution tools are not connected yet.",
      ].join("\n");
  }

  if (!env.AI) {
    return "The AI engine is not available yet. Check the Workers AI binding in Cloudflare.";
  }

  const agent = getAgent(messageText);
  if (!agent.prompt) {
    return `Send a task after the command or simply write your message. Example: /developer review the REPUNIT TOP leaderboard architecture`;
  }

  if (agent.prompt.length > MAX_MESSAGE_LENGTH) {
    return `Please keep each message under ${MAX_MESSAGE_LENGTH} characters.`;
  }

  try {
    const result = await env.AI.run(AI_MODEL, {
      messages: [
        {
          role: "system",
          content:
            `${agent.instruction}\n\nProject context: REPUNIT is a social lifting app where people compete in Crews through strength totals, log personal records, and take part in weekly Crew Battles. The product is mobile-first. The user is not an experienced programmer, so explain technical steps simply and avoid unnecessary jargon. Reply in the same language as the user's message.`,
        },
        { role: "user", content: agent.prompt },
      ],
      max_tokens: 700,
      temperature: 0.3,
    });

    const answer =
      result?.response ||
      result?.result?.response ||
      result?.output_text ||
      "The AI model returned an empty response.";

    return `[${agent.name} · AI]\n\n${String(answer).slice(0, 3500)}`;
  } catch {
    return "I couldn't reach the AI model right now. The free daily AI allowance may be exhausted, or the model may be temporarily unavailable. Try again later.";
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
        telegramAccessRestricted: Boolean(env.TELEGRAM_ALLOWED_USER_ID),
        aiBindingConfigured: Boolean(env.AI),
        aiModel: env.AI ? AI_MODEL : null,
        githubAutomation: "not-connected",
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

      if (env.TELEGRAM_ALLOWED_USER_ID && String(message.from?.id ?? "") !== String(env.TELEGRAM_ALLOWED_USER_ID)) return text("OK");

      const reply = await getReply(message.text, env, message);
      const result = await telegramApi(env, "sendMessage", {
        chat_id: message.chat.id,
        text: reply.slice(0, 3900),
        disable_web_page_preview: true,
      });

      return result ? text("OK") : text("Telegram delivery failed", 502);
    }

    return text("Not found", 404);
  },
};
