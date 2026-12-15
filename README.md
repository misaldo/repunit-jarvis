# REPUNIT JARVIS

A Telegram-first assistant hosted on Cloudflare Workers.

## Current capabilities

- Telegram webhook with a server-side bot token.
- Cloudflare Workers AI binding using `@cf/google/gemma-4-26b-a4b-it`.
- Role prompts: JARVIS, Developer, QA, UI/UX, Backend and Research.
- Health and status endpoints.
- Optional Telegram account allowlist.
- GitHub Actions checks for syntax and Worker route tests.

**Important:** The role prompts are not six independent autonomous agents. GitHub repository editing, pull-request creation and remote test execution are not implemented yet. The assistant must not claim otherwise.

## Required Cloudflare bindings and secrets

Workers AI binding:
- `AI` (configured in `wrangler.jsonc`).

Secrets:
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_WEBHOOK_SECRET`
- `SETUP_KEY`
- `TELEGRAM_ALLOWED_USER_ID` (strongly recommended; use the numeric ID returned by the bot's `/whoami` command).

Never commit secrets or paste them into source files.

## Setup

1. Deploy the Worker from the connected GitHub repository.
2. Add the secrets above in Cloudflare Worker settings.
3. Open `/setup` and enter the `SETUP_KEY` to configure the Telegram webhook.
4. Send `/whoami` to the bot and save the numeric ID as `TELEGRAM_ALLOWED_USER_ID` in Cloudflare Secrets.
5. Redeploy after changing bindings or secrets if the dashboard requires it.
6. Send `/start`, then `/status`.

## Endpoints

- `/` — simple uptime response.
- `/health` — non-sensitive configuration status.
- `/setup` — webhook setup page.
- `/configure-webhook` — authenticated webhook setup endpoint.
- `/telegram` — Telegram webhook endpoint.

## Local checks

Requires Node.js 22 or newer:

```sh
npm run check
npm test
```

Workers AI requests execute on Cloudflare infrastructure. They are not locally simulated and may consume the account's Workers AI allowance.
