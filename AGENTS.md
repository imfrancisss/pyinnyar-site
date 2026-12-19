# Pyinnyar (`pyinnyar.app`) — Shared Agent Guidelines

**Pyinnyar ပညာ — "by Victoria"** (https://pyinnyar.app) is a mobile-first bilingual (Burmese + English) platform for finding schools and tuition classes in Myanmar and managing approved institutional workspaces.

This repository (`https://github.com/imfrancisss/pyinnyar-site`) is a **public** repository managed jointly from **Claude Code** and **Google Antigravity**.

## 0. Standing Working Rules

- **Owner:** Kenji (`they/them`). **Start every reply to Kenji with the word "Kenji".**
- Explain everything in plain, non-technical language. Report honestly what you tested and what you could not test (e.g. native Burmese speaker review, physical iPhone testing, live email inbox).
- **Public repo — zero secrets:** Never commit tokens, API keys, peppers, or admin email addresses into this repository.
- **Never** touch DNS records or custom domains, and never delete or recreate the Cloudflare Pages project `pyinnyar`.
- **Direct `main` workflow:** Do not open pull requests unless asked. Always `git pull --rebase origin main` before editing, then commit and `git push origin main`. GitHub Actions (`.github/workflows/deploy.yml`) applies remote D1 migrations and deploys live to `pyinnyar.app`.

## 1. Front-End Architecture (`site/`)

- `site/*.html` are the **source of truth** (edit directly). Each page includes `runtime.js?v=<hash>`, a `<script type="text/x-template" id="tpl">` template, and an inline `class Component extends DCLogic`.
- Keep `<sc-if>` / `</sc-if>` and `<sc-for>` / `</sc-for>` tags strictly balanced.
- **Typing latency rule:** `onInput` handlers run in quiet mode (`setState` does not re-render per keystroke). Keep `onInput` handlers trivial.
- **Bilingual (`my` / `en`):** Every user-facing page supports Burmese and English (`?lang=my|en` and `localStorage['kyaung.lang']`).
- **Clean URLs:** Link to `/`, `About`, `Privacy`, `Contact`, `Login`, `Profile`, `MySchool`, `RegisterSchool`, etc. (without `.html`, to avoid Cloudflare Pages 308 redirects).
- **Self-hosted fonts & immutable runtime:** Fonts live in `site/fonts/` (never link Google Fonts). If `site/runtime.js` ever changes, update `runtime.js?v=<new8charhash>` across all `site/*.html`.
- **No ads:** Keep dormant advertising routes/tables hidden unless Kenji explicitly requests ads again.

## 2. Backend & Database (`functions/api/**`, `src/lib.js`, `migrations/`)

- Cloudflare Pages Functions backed by Cloudflare D1 (`env.DB`, database `pyinnyar`) and Brevo transactional email.
- All `POST` endpoints check `sameOrigin(request)` and return `{ ok, ... }` JSON.
- Add database schema changes **only** as a new sequentially numbered file in `migrations/` (never modify already-applied migrations).
