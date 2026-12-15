import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = {
  TELEGRAM_BOT_TOKEN: "test-token",
  TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret",
  SETUP_KEY: "test-setup-key",
  TELEGRAM_ALLOWED_USER_ID: "456",
  AI: { run: async () => ({ response: "REPUNIT test answer" }) },
};

function request(path, options = {}) {
  return worker.fetch(new Request("https://jarvis.example" + path, options), env);
}

test("root health endpoint responds", async () => {
  const response = await request("/");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "REPUNIT JARVIS ONLINE");
});

test("health reports configuration without claiming GitHub is connected", async () => {
  const response = await request("/health");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.telegramConfigured, true);
  assert.equal(body.aiBindingConfigured, true);
  assert.equal(body.githubAutomation, "not-connected");
  assert.equal(body.telegramAccessRestricted, true);
});

test("setup page is not cached and blocks framing", async () => {
  const response = await request("/setup");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
});

test("webhook setup rejects a missing setup key", async () => {
  const response = await request("/configure-webhook", { method: "POST" });
  assert.equal(response.status, 401);
});

test("Telegram webhook rejects an invalid secret", async () => {
  const response = await request("/telegram", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "wrong" },
    body: JSON.stringify({ message: { text: "/start", chat: { id: 1 } } }),
  });
  assert.equal(response.status, 401);
});

test("Telegram webhook rejects malformed JSON", async () => {
  const response = await request("/telegram", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": env.TELEGRAM_WEBHOOK_SECRET },
    body: "{",
  });
  assert.equal(response.status, 400);
});

test("Telegram webhook sends a JARVIS response", async () => {
  const originalFetch = globalThis.fetch;
  let sentMessage;
  globalThis.fetch = async (_url, options) => {
    sentMessage = JSON.parse(options.body);
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
  };
  try {
    const response = await request("/telegram", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({ message: { text: "/developer write a test", chat: { id: 123 }, from: { id: 456 } } }),
    });
    assert.equal(response.status, 200);
    assert.equal(sentMessage.chat_id, 123);
    assert.match(sentMessage.text, /REPUNIT test answer/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("whoami is available before the owner allowlist is configured", async () => {
  const originalFetch = globalThis.fetch;
  let sentMessage;
  globalThis.fetch = async (_url, options) => {
    sentMessage = JSON.parse(options.body);
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
  };
  try {
    const openEnv = { ...env, TELEGRAM_ALLOWED_USER_ID: undefined };
    const response = await worker.fetch(new Request("https://jarvis.example/telegram", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({ message: { text: "/whoami", chat: { id: 123 }, from: { id: 456 } } }),
    }), openEnv);
    assert.equal(response.status, 200);
    assert.match(sentMessage.text, /456/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GitHub command explains when the token is missing", async () => {
  const originalFetch = globalThis.fetch;
  let githubCalled = false;
  globalThis.fetch = async (url) => {
    if (String(url).startsWith("https://api.github.com/")) githubCalled = true;
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request("https://jarvis.example/telegram", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({ message: { text: "/github", chat: { id: 123 }, from: { id: 456 } } }),
    }), { ...env, GITHUB_TOKEN: undefined });
    assert.equal(response.status, 200);
    assert.equal(githubCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("build does not attempt GitHub writes without a token", async () => {
  const originalFetch = globalThis.fetch;
  let githubCalled = false;
  globalThis.fetch = async (url) => {
    if (String(url).startsWith("https://api.github.com/")) githubCalled = true;
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request("https://jarvis.example/telegram", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({ message: { text: "/build fix a bug", chat: { id: 123 }, from: { id: 456 } } }),
    }), { ...env, GITHUB_TOKEN: undefined });
    assert.equal(response.status, 200);
    assert.equal(githubCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("build creates a scoped branch and pull request instead of writing to main", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  let aiCall = 0;
  const buildEnv = {
    ...env,
    GITHUB_TOKEN: "fake-token",
    AI: {
      run: async () => {
        aiCall += 1;
        if (aiCall === 1) return { response: "{\"paths\":[\"src/index.tsx\"]}" };
        return { response: JSON.stringify({
          title: "Improve REPUNIT screen",
          summary: "A tested example change.",
          files: [{ path: "src/index.tsx", content: "export const example = true;" }],
        }) };
      },
    },
  };
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    calls.push({ url: target, method: options.method || "GET", body: options.body ? JSON.parse(options.body) : null });
    if (target.includes("/git/trees/main?recursive=1")) {
      return new Response(JSON.stringify({ truncated: false, tree: [{ type: "blob", path: "src/index.tsx" }] }), { status: 200 });
    }
    if (target.includes("/contents/src/index.tsx?ref=main")) {
      return new Response(JSON.stringify({ content: btoa("export const example = false;"), encoding: "base64", sha: "old-blob-sha" }), { status: 200 });
    }
    if (target.endsWith("/git/ref/heads/main")) {
      return new Response(JSON.stringify({ object: { sha: "main-commit-sha" } }), { status: 200 });
    }
    if (target.endsWith("/git/refs") && options.method === "POST") {
      return new Response(JSON.stringify({ ref: "refs/heads/jarvis/test" }), { status: 201 });
    }
    if (target.endsWith("/contents/src/index.tsx") && options.method === "PUT") {
      assert.equal(JSON.parse(options.body).sha, "old-blob-sha");
      return new Response(JSON.stringify({ commit: { sha: "new-commit" } }), { status: 200 });
    }
    if (target.endsWith("/pulls") && options.method === "POST") {
      const body = JSON.parse(options.body);
      assert.equal(body.base, "main");
      assert.match(body.head, /^jarvis\//);
      return new Response(JSON.stringify({ html_url: "https://github.com/misaldo/repunit/pull/999", title: body.title }), { status: 201 });
    }
    if (target.includes("api.telegram.org")) {
      const body = JSON.parse(options.body);
      calls.push({ telegramText: body.text });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }
    throw new Error("Unexpected request: " + target);
  };
  try {
    const response = await worker.fetch(new Request("https://jarvis.example/telegram", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({ message: { text: "/build improve the REPUNIT screen", chat: { id: 123 }, from: { id: 456 } } }),
    }), buildEnv);
    assert.equal(response.status, 200);
    assert.equal(aiCall, 2);
    assert.equal(calls.some((call) => call.method === "PUT" && call.url.includes("/contents/")), true);
    assert.equal(calls.some((call) => call.method === "POST" && call.url.endsWith("/pulls")), true);
    assert.equal(calls.some((call) => call.method === "PUT" && call.url.endsWith("/main")), false);
    assert.equal(calls.some((call) => call.telegramText?.includes("https://github.com/misaldo/repunit/pull/999")), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("optional Telegram allowlist blocks other accounts before AI use", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    const restrictedEnv = { ...env, TELEGRAM_ALLOWED_USER_ID: "999" };
    const response = await worker.fetch(new Request("https://jarvis.example/telegram", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({ message: { text: "hello", chat: { id: 123 }, from: { id: 456 } } }),
    }), restrictedEnv);
    assert.equal(response.status, 200);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GitHub requests always send a User-Agent and health exposes the deployed build", async () => {
  const healthResponse = await request("/health");
  const health = await healthResponse.json();
  assert.equal(health.buildVersion, "github-ua-verification-2026-12-15");
  assert.equal(health.githubUserAgentConfigured, true);

  const originalFetch = globalThis.fetch;
  let githubUserAgent = null;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).startsWith("https://api.github.com/")) {
      const headers = new Headers(options.headers);
      githubUserAgent = headers.get("user-agent");
      return new Response(JSON.stringify({ full_name: "misaldo/repunit", default_branch: "main", private: false }), { status: 200 });
    }
    if (String(url).startsWith("https://api.telegram.org/")) {
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }
    throw new Error("Unexpected request: " + String(url));
  };
  try {
    const response = await worker.fetch(new Request("https://jarvis.example/telegram", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({ message: { text: "/github", chat: { id: 123 }, from: { id: 456 } } }),
    }), { ...env, GITHUB_TOKEN: "test-github-token" });
    assert.equal(response.status, 200);
    assert.equal(githubUserAgent, "REPUNIT-JARVIS");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
