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

## 3. Accounts, schools and display rules (added in Claude Code, Dec 2026)

- **Sign-up / edit profile / Settings → Account** all use the same account fields: full name, `username` (unique, `[a-z0-9_]{3,24}`, **changeable once every 30 days**, enforced in `functions/api/me/profile.js` via `username_changed_at`), optional birthday with a "show on my profile" switch, phone (never verified), email (verified by a 6-digit Brevo code). Settings → Account shows only username, email and phone. Migration `0010_account_fields.sql`.
- **Schools and tuition:** every submission gets automatic checks (`verifyListing` in `src/lib.js`: verified teacher email, phone shape, address, photo or working website, duplicate name). Admin sees them and can "Approve all ready". Setting the Pages variable `AUTO_APPROVE=on` publishes a listing at once only when a signed-in, email-verified teacher passes every check (off by default). Approved listings appear automatically on Home (filters for owner type and level, tuition rows by grade/subject) and get a public page: `School?id=<id>` / `Class?id=<id>` (data from `/api/listings/get`, pictures from `/api/listings/photo`).
- **Burmese first:** pages open in Burmese unless the visitor chose English (`localStorage['kyaung.lang']`). **Light mode first:** new visitors get light mode; the dark/light choice is remembered in `localStorage['pyinnyar.theme']` and applied on every page (same for the language, `kyaung.lang`).
- Any edit must be checked in Burmese too (line wrapping, button heights, dark mode). English sidebar/Admin strings are translated by the table at the top of `site/runtime.js` (`applyI18n`); add new English-only strings there.

## 4. Classes and roles (school space)

- **Classes and roles:** a school or tuition centre has **classes** (grades, subjects, groups; table `classes`, keys like `10`, `chess`). Roles in the UI are **Owner / Manager / Teacher / Student**. **Careful with the stored values in `listing_members.role`: `manager` = Teacher (historic), `secretary` = Manager (new), `student`.** Use `isLead(role)` (owner or manager) and `isStaffRole(role)` from `src/lib.js`, never a bare string check. Owner: everything; only the owner can add/remove managers and teachers, delete a class, or delete the school. Manager: the school's secretary: all classes, students, posts, calendar, adding classes, assigning teachers, school profile + pictures, public comments, messages. Teacher: only classes assigned in `class_teachers`; posts/events only to those classes, manages students of those classes, can never delete a class or post school-wide. Student: only classes in `class_students` (status `active`), can belong to many schools and ask to join more classes. Announcements and events carry an `audience` (JSON list of class keys or `["*"]`); `src/lib.js` has `classCtx`, `checkAudience`, `audVisible`. Tuition centres use the same engine with subject classes (chess, violin...). The same rules are written for users on the About page (section 4, both languages); keep them in sync.
- Admin appears only on the Profile page (button between the ID status and Edit profile) for accounts in `ADMIN_EMAILS`.

## 5. Profile, phone privacy, timetable, fonts (added in Claude Code, Dec 2026)

- **Edit profile is its own page:** `site/EditProfile.html` (opened from the Profile page). Profile no longer edits inline.
- **Phone privacy:** `users.phone_public` (migration `0013_timetable_phone.sql`), default off. `/api/profile` hides the phone from other students and visitors, but always shows it to the person themselves, to the owner and active teachers of a school the person belongs to, and to a teacher whose school the person owns. The switch lives in Edit profile and Settings → Account.
- **Weekly timetable:** table `timetable` (migration 0013), endpoint `functions/api/space/timetable.js` (owner: every class; teacher: only their classes; students read only their classes via `/api/space/get` → `timetable`). UI = Calendar tab "Calendar | Weekly" switch in `site/Space.html`.
- **School space top buttons:** Details, Photos and Share (public school link) sit above the tabs. Students never see a role tag in the header or on their My Schools card; owners and teachers keep their Owner / Teacher tag.
- **Fonts:** Latin text uses self-hosted Inter (`site/fonts/inter-latin.woff2`); Burmese keeps Noto Sans Myanmar. Never link Google Fonts.
- **Home:** the hero says "Connect with every school across Myanmar"; logged-out visitors see a Log in button beside the flag (mobile, in the `lang-mob` header) and at the top of the hero (desktop). Subject chips include Japanese, Burmese and Chinese.
- **Admins:** the list lives only in the Cloudflare Pages secret `ADMIN_EMAILS` (comma separated). Never write admin emails into the repo.

## 6. Profiles, comments, wording rules (added in Claude Code, Dec 2026)

- **School profile = the public page** `School?id=` / `Class?id=`: logo (optional, `listings.logo`, served by `/api/listings/photo?id=&n=logo`), name, up to **10** pictures (table `listing_photos`, one row per picture, each under 1 MB; `listings.photos` is no longer used; picture URLs carry `&v=<updatedAt>`). After approval the owner or a manager edits details, logo and pictures on `site/EditSchool.html` (`/api/space/profile`). **No star ratings or reviews, on purpose** (Kenji: they can ruin a school's reputation); never add them back. **Public comments** (`school_comments`, `functions/api/listings/comments.js`): any signed-in person can comment, everyone can read; only the owner or a manager can reply; the writer, owner, managers and admins can delete. The public page only shows announcements and events sent to the whole school.
- **Inside a school (Space):** a 3-dots menu in the green header opens the school profile or shares its public link. Students see no role tag; owners/teachers see Owner/Teacher.
- **Wording:** the school type key `public` is shown as **Government** (never "Public school"). There is no matriculation/university-entrance category anywhere. The Add school form has one required email (the sign-in email) and no teacher-names field.
- **Home categories:** subject chips = English, Maths, Science, Burmese, Geography, History, Chinese, Japanese. Add form languages = Chinese, Japanese, Thai. Hobby row = Chess, Computer & coding, Music, Art, Dance, Sports, Life & job skills.
- **Page colours (phone and desktop):** `body` stays the header green (that is what colours the status bar / Safari toolbar at the top). Every page wrapper `#root > div[lang]` is at least `100lvh + 60px` tall in the page's own colour and covers the body completely, so the page can always be pulled. The canvas behind the page (`html`, one rule in `theme.css`) repeats a tall tile: upper half = the colour of the page end (`--py-end`: page colour, footer colour on pages with a footer, dark equivalents in `dark.css`), lower half = header green. So pulling past the top shows green and pulling past the bottom shows the page/footer colour. Pages with a footer: the footer is short, holds the clearance for the bottom tab bar inside itself, and a huge box-shadow in its own colour fills anything below it. The old separate `height:78px` spacers are hidden. Do not turn the page bounce off and do not put another colour on `html`/`body`.
- **Marks:** tables `exams` + `exam_marks` (migration 0018), endpoint `functions/api/space/marks.js`. Teachers enter marks for their own classes, owner and managers for every class. Numbers (out of N) or grades (A, B+). A draft is invisible to students; "Send" shows it and writes each student an automatic message (`dm_messages.exam_id`); changing a sent mark sends a new message; deleting the exam removes its messages. A student only ever gets their own marks. No class ranking, on purpose.
- **Messages:** School tabs are News (announcements), Calendar, Marks, Messages, People. A conversation is always ONE student with ONE staff member (owner, manager, or a teacher of the student's class). Student to student is never possible (`dmPartners` in `src/lib.js` decides). People are addressed by an opaque `pid`; never send emails to students. `dm_reads` drives the unread number.
- **ID verification:** ID card **or passport** (`id_cards`), plus an optional second photo for a **parent or guardian** (`id_cards_parent`); one of the two is enough. Admins see both, both are deleted after the decision. A school's owner and managers can see the student's own photo while it is under review, teachers cannot, and nobody at a school ever sees the parent's.
- **Add your school card** sits at the very bottom of Home, right above the footer.
- **Corners:** shapes inside rounded cards use concentric radii (`theme.css` bottom rules): inner radius = card radius - padding, never less than half the card radius.
- **School tabs on phones** float as a pill (`.py-space-bar` in `theme.css`), like on desktop.
- **Navigation on phones:** the main bottom bar (Home / School / Profile) is the original full-width bar. ONLY the school tabs (News / Calendar / Marks / Messages / People) float as an Instagram-style pill (`.py-space-bar` in `theme.css`), with the active section in a soft green pill (translucent green in dark mode).
- **People tab:** pencil buttons (top right of Teachers and Classes) switch edit mode on; add/remove/assign controls only exist while editing. Teacher assignment and student removal update instantly (optimistic) and sync in the background. Students and teachers only see the teachers of the classes they are in (plus the owner); class teacher emails are never sent to students.
- **Company name:** the text brand is "VICTORIA'S EMPEROR CO., LTD" (also redrawn inside the two logo images in `site/assets`). **QR code:** `site/qr.svg` / `qr.png` open https://pyinnyar.app/ ; shown on the About page.
- **Download pages** (`Download`, `DownloadAndroid`) are built on the same shell as Contact/About (header, desktop sidebar, bottom bar, light/dark from the saved theme). They have NO theme toggle: light/dark only comes from the site-wide setting. Keep them in sync with the other pages.
- **Android app:** `android/` is a thin WebView that opens https://pyinnyar.app/ live, so every website deploy reaches the app automatically (nothing to rebuild). The APK is only rebuilt by `.github/workflows/android-apk.yml` when `android/**` changes (or by hand), and is published at the `android-latest` GitHub release; the Download > Android button links to that file. Inside the app (user agent contains `PyinNyarApp` or `; wv)`, or installed/standalone) the Download buttons on Home are hidden.
- **Blank-page safety net:** every page ends with a small inline script that, if `#root` is still empty after 5 s, reloads once with a cache-busting `?r=` and then shows a Reload message instead of an empty green screen. Keep it when adding pages. (A bare green screen can also be Cloudflare's brief 5xx right after a deploy; that page has no script.)
- **Asset URLs are absolute** (`/runtime.js`, `/theme.css`, `/fonts/...`, `/assets/...`) and each page starts with a tiny script that sends odd addresses (extra folders, quote marks) to the real page. Reason: Cloudflare serves the home page for any unknown path, and relative file names then broke (blank green screen at `pyinnyar.app/"/`). Keep new files absolute.
- **Home header on phones** uses exactly the same flag box (42 px high, 16 px from the right edge) as every other page; below 430 px the Log in button shows only its icon so everything fits.
