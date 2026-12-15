# REPUNIT JARVIS

A Telegram-first REPUNIT assistant hosted on Cloudflare Workers.

## Current capabilities

- Telegram webhook with a server-side bot token.
- Cloudflare Workers AI using @cf/google/gemma-4-26b-a4b-it.
- Role prompts for JARVIS, Developer, QA, UI/UX, Backend and Research.
- Telegram account allowlist; once enabled, only the configured Telegram user can use the bot.
- GitHub repository inspection and AI-generated pull requests through /github and /build.
- GitHub Actions syntax checks and automated Worker route/security tests.

The role prompts are focused roles, not six independent models. JARVIS creates a separate branch and pull request; it never pushes AI-generated code directly to main and does not auto-merge. GitHub Actions and a human review must pass before merge.

## Cloudflare bindings and secrets

Workers AI binding:
- AI (configured in wrangler.jsonc).

Required secrets:
- TELEGRAM_BOT_TOKEN
- TELEGRAM_WEBHOOK_SECRET
- SETUP_KEY
- TELEGRAM_ALLOWED_USER_ID — required to unlock normal bot commands.

GitHub automation secret:
- GITHUB_TOKEN — fine-grained token restricted to the misaldo/repunit repository, with Contents: Read and write, Pull requests: Read and write, and Metadata: Read.

Never commit secrets or paste them into source files or Telegram.

## First-time setup

1. Deploy the Worker from the connected GitHub repository.
2. Add the Telegram secrets in Cloudflare Worker settings.
3. Open /setup and enter SETUP_KEY to configure the Telegram webhook.
4. Send /whoami to the bot. This command is the only command available before the account allowlist is set.
5. Add the returned numeric ID as the TELEGRAM_ALLOWED_USER_ID Cloudflare secret and redeploy if required.
6. Create a fine-grained GitHub token for only misaldo/repunit with the permissions above. Add it to Cloudflare as GITHUB_TOKEN.
7. Send /start, /status, then /github in Telegram.

## Telegram commands

- /jarvis — project coordinator.
- /developer — code and architecture advisor.
- /qa — testing and review advisor.
- /uiux — product design advisor.
- /backend — database and API advisor.
- /research — technical research advisor.
- /github — verify the GitHub connection.
- /build <task> — inspect the repository, select up to three existing source/test files, prepare a patch, and open a pull request.
- /status — system configuration.
- /agents — available role prompts.
- /whoami — show the Telegram account ID.

The build agent is restricted to existing files under src/, tests/, and supabase/tests/. It cannot change migrations, environment files, deployment configuration, lockfiles, or files outside the allowlist. Every generated change is opened as a pull request.

## Endpoints

- / — uptime response.
- /health — non-sensitive configuration status.
- /setup — webhook setup page.
- /configure-webhook — authenticated webhook setup endpoint.
- /telegram — Telegram webhook endpoint.

## Local checks

Requires Node.js 22 or newer:
- npm run check
- npm test

Workers AI calls execute on Cloudflare infrastructure and may consume the account's daily allowance.
