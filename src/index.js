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


const DEFAULT_GITHUB_REPOSITORY = "misaldo/repunit";
async function githubRequest(env, path, options = {}) {
  if (!env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN is not configured in Cloudflare.");
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/vnd.github+json");
  headers.set("User-Agent", "REPUNIT-JARVIS");
  headers.set("Authorization", "Bearer " + env.GITHUB_TOKEN);
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  headers.set("Content-Type", "application/json");
  const response = await fetch("https://api.github.com" + path, {
    ...options,
    headers,
  });
  const responseText = await response.text();
  let data = {};
  try { data = responseText ? JSON.parse(responseText) : {}; } catch { data = {}; }
  if (!response.ok) {
    const details = [
      data.message || responseText.slice(0, 500) || "No response details",
      "HTTP " + response.status,
      response.headers.get("x-github-request-id") ? "Request ID " + response.headers.get("x-github-request-id") : "",
      response.headers.get("x-ratelimit-remaining") !== null ? "Rate limit remaining " + response.headers.get("x-ratelimit-remaining") : "",
      response.headers.get("x-accepted-github-permissions") ? "Required permissions " + response.headers.get("x-accepted-github-permissions") : "",
      response.headers.get("x-github-sso") ? "SSO " + response.headers.get("x-github-sso") : "",
    ].filter(Boolean).join(" | ");
    throw new Error(details);
  }
  return data;
}
function safeRepoPath(path) {
  return typeof path === "string" && /^(src|tests|supabase\/tests)\/[A-Za-z0-9._/-]+\.(js|mjs|ts|tsx|css|json|md)$/.test(path) && !path.split("/").some((part) => part === "." || part === "..") && !path.toLowerCase().includes("secret") && !path.toLowerCase().includes(".env");
}
function encodeBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}
function decodeBase64(value) {
  const binary = atob(value.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
}
function parseModelJson(value) {
  const cleaned = String(value || "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI did not return valid JSON.");
  return JSON.parse(cleaned.slice(start, end + 1));
}
function modelText(result) {
  return result?.response || result?.result?.response || result?.output_text || "";
}
async function getGithubStatus(env) {
  if (!env.GITHUB_TOKEN) return "GitHub automation is not configured yet. Add a fine-grained GITHUB_TOKEN secret in Cloudflare.";
  try {
    const repository = env.GITHUB_REPOSITORY || DEFAULT_GITHUB_REPOSITORY;
    const data = await githubRequest(env, "/repos/" + repository);
    return ["GITHUB CONNECTION: ONLINE", "", "Repository: " + data.full_name, "Default branch: " + data.default_branch, "Visibility: " + (data.private ? "private" : "public"), "", "Use /build followed by a specific task to prepare a pull request."].join("\n");
  } catch (error) {
    return "GitHub connection failed: " + error.message;
  }
}
async function createGithubPullRequest(task, env) {
  if (!env.GITHUB_TOKEN) return "GitHub is not connected yet. Add a fine-grained GITHUB_TOKEN secret in Cloudflare, limited to misaldo/repunit with Contents: Read and write, Pull requests: Read and write, and Metadata: Read.";
  if (!env.AI) return "Workers AI is not configured, so I cannot prepare a code change.";
  if (!task || task.length > 2000) return "Send /build followed by a task of up to 2,000 characters.";
  const repository = env.GITHUB_REPOSITORY || DEFAULT_GITHUB_REPOSITORY;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) return "GITHUB_REPOSITORY must use owner/repository format.";
  let createdBranch = null;
  try {
    const tree = await githubRequest(env, "/repos/" + repository + "/git/trees/main?recursive=1");
    if (tree.truncated) throw new Error("The repository file tree is too large to safely inspect in one request.");
    const availablePaths = (tree.tree || []).filter((entry) => entry.type === "blob" && safeRepoPath(entry.path)).map((entry) => entry.path).slice(0, 120);
    if (!availablePaths.length) throw new Error("No eligible source files were found in the repository.");
    const planResult = await env.AI.run(AI_MODEL, {
      messages: [
        { role: "system", content: "You are a senior engineer working on REPUNIT. Select only the minimum 1 to 3 existing source or test files needed for the task. Return ONLY JSON: {\"paths\":[\"existing/path\"]}. Never select migrations, secrets, environment files, lockfiles, deployment configuration, or files outside the supplied list." },
        { role: "user", content: JSON.stringify({ task, availablePaths }) },
      ],
      max_tokens: 800,
      temperature: 0.1,
    });
    const plan = parseModelJson(modelText(planResult));
    if (!Array.isArray(plan.paths) || plan.paths.length < 1 || plan.paths.length > 3) throw new Error("The AI did not select between one and three source files.");
    const selectedPaths = [...new Set(plan.paths)];
    if (selectedPaths.length !== plan.paths.length || selectedPaths.some((path) => !safeRepoPath(path) || !availablePaths.includes(path))) throw new Error("The AI selected an unsafe or unknown repository path. No files were changed.");
    const sourceFiles = [];
    for (const path of selectedPaths) {
      const file = await githubRequest(env, "/repos/" + repository + "/contents/" + path.split("/").map(encodeURIComponent).join("/") + "?ref=main");
      if (!file.content || file.encoding !== "base64") throw new Error("Could not read " + path + " as a text file.");
      const content = decodeBase64(file.content);
      if (content.length > 18000) throw new Error(path + " is too large for a safe AI edit.");
      sourceFiles.push({ path, sha: file.sha, content });
    }
    const changeResult = await env.AI.run(AI_MODEL, {
      messages: [
        { role: "system", content: "You are a careful REPUNIT software engineer. Implement the task using only supplied files. Return ONLY valid JSON: {\"title\":\"short PR title\",\"summary\":\"brief summary\",\"files\":[{\"path\":\"one supplied path\",\"content\":\"complete replacement file content\"}]}. Include 1 to 3 changed files, no markdown fences. Do not invent test results. Never edit migrations, secrets, .env files, lockfiles, or deployment configuration. Preserve unrelated behavior. Add or update tests when appropriate. Keep each file under 25,000 characters." },
        { role: "user", content: JSON.stringify({ task, files: sourceFiles }) },
      ],
      max_tokens: 6000,
      temperature: 0.15,
    });
    const change = parseModelJson(modelText(changeResult));
    if (!Array.isArray(change.files) || change.files.length < 1 || change.files.length > 3) throw new Error("The AI did not return between one and three changed files.");
    const originals = new Map(sourceFiles.map((file) => [file.path, file]));
    const changed = [];
    for (const file of change.files) {
      const original = originals.get(file.path);
      if (!original || !safeRepoPath(file.path) || typeof file.content !== "string" || file.content.length > 25000) throw new Error("The AI returned an unsafe path or invalid file content. No changes were pushed.");
      if (changed.some((item) => item.path === file.path)) throw new Error("The AI returned a duplicate file path.");
      changed.push({ ...file, sha: original.sha });
    }
    const baseRef = await githubRequest(env, "/repos/" + repository + "/git/ref/heads/main");
    const slug = task.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "task";
    const branchName = "jarvis/" + Date.now() + "-" + slug;
    await githubRequest(env, "/repos/" + repository + "/git/refs", { method: "POST", body: JSON.stringify({ ref: "refs/heads/" + branchName, sha: baseRef.object.sha }) });
    createdBranch = branchName;
    for (const file of changed) {
      await githubRequest(env, "/repos/" + repository + "/contents/" + file.path.split("/").map(encodeURIComponent).join("/"), {
        method: "PUT",
        body: JSON.stringify({ message: "JARVIS: update " + file.path, content: encodeBase64(file.content), branch: branchName, sha: file.sha }),
      });
    }
    const pull = await githubRequest(env, "/repos/" + repository + "/pulls", {
      method: "POST",
      body: JSON.stringify({
        title: String(change.title || "JARVIS code update").slice(0, 120),
        body: "## JARVIS summary\n" + String(change.summary || task).slice(0, 3000) + "\n\nGenerated from task: " + task + "\n\nGitHub Actions must pass and the diff must be reviewed before merging.",
        head: branchName,
        base: "main",
      }),
    });
    return ["PULL REQUEST CREATED", "", String(change.title || pull.title), pull.html_url, "", "Files changed: " + changed.map((file) => file.path).join(", "), "", "Automated checks will run on GitHub. I have not merged this change."].join("\n");
  } catch (error) {
    if (createdBranch) await githubRequest(env, "/repos/" + repository + "/git/refs/heads/" + createdBranch, { method: "DELETE" }).catch(() => null);
    return "I could not create the pull request: " + error.message + ". No change was merged into main.";
  }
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
        "/github — Check GitHub connection",
        "/build <task> — Prepare a code-change pull request",
      ].join("\n");
    case "/status":
      return [
        "SYSTEM STATUS",
        "",
        "Telegram gateway: ONLINE",
        "Cloudflare Worker: ONLINE",
        `Workers AI binding: ${env.AI ? "CONFIGURED" : "NOT CONFIGURED"}`,
        `Telegram access restriction: ${env.TELEGRAM_ALLOWED_USER_ID ? "ENABLED" : "NOT CONFIGURED (bot is public)"}`,
        `GitHub token: ${env.GITHUB_TOKEN ? "PRESENT" : "NOT CONFIGURED"}`,
        "",
        "Use /github to check the connection or /build <task> to prepare a pull request.",
      ].join("\n");
    case "/github":
      return await getGithubStatus(env);
    case "/build":
      return await createGithubPullRequest(messageText.trim().slice(command.length).trim(), env);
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
        "These are focused role prompts, not six independent models. Use /build for a GitHub pull request when the GitHub token is configured.",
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
        buildVersion: "github-ua-verification-2026-12-15",
        githubUserAgentConfigured: true,
        telegramConfigured: Boolean(
          env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_WEBHOOK_SECRET,
        ),
        telegramAccessRestricted: Boolean(env.TELEGRAM_ALLOWED_USER_ID),
        aiBindingConfigured: Boolean(env.AI),
        aiModel: env.AI ? AI_MODEL : null,
        githubAutomation: env.GITHUB_TOKEN ? "configured" : "not-connected",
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

      const telegramUserId = String(message.from?.id ?? "");
      const isWhoami = message.text.trim().split(/\s+/, 1)[0].split("@")[0].toLowerCase() === "/whoami";
      if (!env.TELEGRAM_ALLOWED_USER_ID && !isWhoami) {
        const setupReply = "Access is locked until you configure TELEGRAM_ALLOWED_USER_ID. Send /whoami to get your numeric Telegram ID, then save it as a Cloudflare Worker secret.";
        const sent = await telegramApi(env, "sendMessage", { chat_id: message.chat.id, text: setupReply });
        return sent ? text("OK") : text("Telegram delivery failed", 502);
      }
      if (env.TELEGRAM_ALLOWED_USER_ID && telegramUserId !== String(env.TELEGRAM_ALLOWED_USER_ID)) return text("OK");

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
