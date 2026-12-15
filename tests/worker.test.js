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
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("build does not attempt GitHub writes without a token", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error("unexpected request");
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
