# Pyinnyar (`pyinnyar.app`) — Shared Agent Guidelines

**Pyinnyar** (https://pyinnyar.app) connects students and teachers in Myanmar with schools and school services.

This repository (`https://github.com/imfrancisss/pyinnyar-site`) is managed jointly from **both Claude Code and Google Antigravity**.

## Mandatory Sync Workflow (Claude Code + Antigravity)

Because the owner gives prompts in both **Claude Code** and **Antigravity** interchangeably:

1. **Pull First (Always):** Before reading or editing any file, run `git pull --rebase origin main` so you always start from the latest changes made by the other agent.
2. **Never Deploy Dirty State:** Never deploy uncommitted local changes without pushing them to `origin/main`. Everything live on `pyinnyar.app` must be committed and pushed to `main` on GitHub.
3. **Push to Deploy:** Commit your changes and run `git push origin main`.
   - Pushing to `main` automatically triggers GitHub Actions (`.github/workflows/deploy.yml`), which:
     1. Applies any new D1 SQL migrations (`npx wrangler d1 migrations apply pyinnyar --remote`).
     2. Deploys `site/` and `functions/` live to Cloudflare Pages (`pyinnyar` -> `https://pyinnyar.app`) in ~30 seconds.

## Codebase Structure

- `site/` — Static HTML pages (`index.html`, `School.html`, `MySchool.html`, `RegisterSchool.html`, `SchoolSpace.html`, `Class.html`, `Apply.html`, `Message.html`, `Profile.html`, `Login.html`, `Admin.html`, `About.html`, `Contact.html`, `Privacy.html`), clean URLs (no `.html` suffix in links), and `site/runtime.js` (`window.DC` / `DCLogic`, `<sc-if>` and `<sc-for>` templates).
- `functions/api/` & `src/lib.js` — Cloudflare Pages Functions API routes backed by Cloudflare D1 (`env.DB`, database `pyinnyar`) and Brevo transactional email (`BREVO_API_KEY`, `MAIL_FROM`).
- `migrations/` — Numbered D1 SQL migrations (`0001_init.sql`, `0002_ads.sql`, ...). Add new database changes as a new sequentially numbered `.sql` file; never rewrite already-applied migrations.
- `wrangler.toml` — Cloudflare Pages + D1 configuration (`pages_build_output_dir = "site"`).
