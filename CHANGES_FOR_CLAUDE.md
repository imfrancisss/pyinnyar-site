# Pyin Nyar — Summary of Tonight's Changes (20–21 Dec 2026)

This document summarizes all changes made to `pyinnyar-site` (`https://pyinnyar.app`) on `main` (commits `4aba51b` through `31c9e65`) for Claude Code handoff.

---

## 1. Image Upload Limit Raised to < 1 MB Everywhere + High-Quality Compression
- **Backend (`src/lib.js`, `functions/api/space/announce.js`, `functions/api/space/comment.js`, `functions/api/listings/submit.js`, `functions/api/me/avatar.js`, `functions/api/me/id-card.js`)**:
  - Updated `dataImage(v, max = 1400000)` to enforce decoded image byte size `< 1048576` (1 MB) and raised `readJson(request, 1600000)` (`6000000` for multi-photo `listings/submit.js`).
  - Fixed the bug where `announce.js` used the default `20000`-byte `readJson` limit, which caused announcement image uploads to fail.
- **Frontend (`site/Space.html`, `site/RegisterSchool.html`, `site/Login.html`, `site/Profile.html`, `site/EditProfile.html`, `site/Settings.html`, `site/Comments.html`)**:
  - Updated `_img(file, max, q)` to start at high JPEG quality (`0.85`–`0.90`) and only step down gently (`0.72` minimum quality) to fit under 1 MB.
  - If an image still cannot fit under 1 MB, an alert popup informs the user (`This image is over 1 MB...`) instead of over-compressing it.

---

## 2. School Space: Student Profile Modal, Yes/No Confirm Box, Rejected Status, & Real-Time Polling
- **New endpoint: `functions/api/space/student.js`**:
  - `GET /api/space/student?id=<listingId>&email=<studentEmail>` (restricted strictly to `owner` or `manager` via `spaceRole`).
  - Returns the student's profile (`name`, `username`, `email`, `phone`, `city`, `grades`, `subjects`, `learnOther`, `goal`, `avatar`, `idStatus`) and `id_cards` image if present.
- **Clickable Student Profile + Confirmation Modal (`site/Space.html`)**:
  - In **Requests to join**, tapping a student opens a profile modal showing their personal details and ID card photo.
  - Clicking **Approve** or **Decline (`✕`)** opens an in-page **Yes / No** confirmation dialog before applying the action.
  - Optimistic UI updates immediately on announcements, pending approvals/declines, and class actions, backed by 2.5-second silent polling on `Space.html` and 4-second polling on `MySchool.html`.
- **Rejected Status Red Tag (`functions/api/space/classes.js`, `functions/api/space/mine.js`, `functions/api/space/get.js`, `src/lib.js`, `site/MySchool.html`, `site/Space.html`)**:
  - `classes.js` (`action: 'reject'`) now marks `class_students.status = 'rejected'` (and `listing_members.status = 'rejected'` if no active/pending classes remain) instead of deleting the row.
  - `spaceAccess` returns `role: 'rejected'` when `listing_members.status === 'rejected'`.
  - Students now see a red **Rejected** (`ငြင်းပယ်ခံရသည်`) badge on `MySchool.html` and a red Rejected banner/class tag in `Space.html`.

---

## 3. Separate Comments Page with Facebook-Style Nested Replies
- **D1 Migration: `migrations/0016_comment_parent.sql`**:
  - `ALTER TABLE ann_comments ADD COLUMN parent_id TEXT NOT NULL DEFAULT '';`
- **Backend (`functions/api/space/comment.js`, `functions/api/space/get.js`)**:
  - `comment.js` accepts optional `parentId` (`AD_ID`) when adding a comment; `get.js` selects and returns `parentId` on each comment.
- **New page: `site/Comments.html`**:
  - Clicking the comments button on an announcement in `Space.html` navigates to `Comments?id=<schoolId>&aid=<annId>&lang=...`.
  - Top-level comments have a **Reply** button underneath; clicking **Reply** sets `replyTo` above the fixed bottom input bar.
  - Replies render indented to the right (`margin-left: 38px; border-left: 2px solid #D5E6DA; padding-left: 10px`) with 2.5-second live polling and < 1 MB image attachment support.

---

## 4. Admin Portal Enhancements (`site/Admin.html`, New Delete Endpoints)
- **New endpoints**:
  - `functions/api/admin/user-delete.js` (`POST { user }` — blocks self-deletion, cleans `sessions`, `id_cards`, `users`).
  - `functions/api/admin/listing-delete.js` (`POST { id }` — deletes a listing).
- **UI (`site/Admin.html`)**:
  - Added **Delete** button on school/tuition cards and **Delete account** button on user cards (with confirmation).
  - Added search bar for both **Schools & tuition** and **Accounts**.
  - Added optimistic UI updates on listing approve/reject/reopen and ID card approve/reject.

---

## 5. Emails, Brand Name (`Pyin Nyar`), & Legal Copy (`About.html`, `Privacy.html`)
- **Sender Name & Bilingual Emails (`wrangler.toml`, `src/lib.js`, `functions/api/admin/listings-update.js`)**:
  - Changed `MAIL_FROM_NAME` and default sender name from `Pyinnyar` to **`Pyin Nyar`**.
  - Updated `sendCodeEmail` and school approval/rejection emails so **Burmese appears at the top** and **English appears below**.
- **About & Privacy (`site/About.html`, `site/Privacy.html`)**:
  - Rewrote both pages (EN + MY) in formal, direct legal/institutional prose without AI-style em-dash bullet formatting.
  - Role permissions (`Owner`, `Teacher / Manager`, `Student`) are documented in `About.html` (Section 4) and removed from `Space.html` and `Privacy.html`.

---

## 6. RegisterSchool Sticky Bar Fix (`site/RegisterSchool.html`)
- Replaced the `position:sticky` transparent-gradient Apply wrapper with normal inline flow at the bottom of the form so it no longer floats over `Levels (pick any)`.

---

## 7. Mobile App Integration & Download Pages (`site/index.html`, `site/Download.html`, `site/DownloadAndroid.html`, `android/`)
- **Homepage Header (`site/index.html`)**:
  - Restored `72px` logo height on mobile.
  - Mobile (`< 900px`): compact `38x38` Download icon button beside the language flag and `Log in`.
  - Desktop (`>= 900px`): top-right **Download** button beside **Profile / Log in** (always visible; shows **Profile** when signed in, **Log in** when signed out).
  - **Hidden inside the app**: `.py-mob-dl` and `.py-dl-desk` are automatically hidden when opened inside the Android WebView (`PyinNyarApp/1.0` added in `android/app/src/main/java/com/pyinnyar/app/MainActivity.java`, or `; wv)`) or standalone PWA mode.
- **New pages: `site/Download.html` & `site/DownloadAndroid.html`**:
  - Full-width 2-column desktop layout (no sidebar) with full-width green top bar.
  - Top-right controls: **Light/Dark mode toggle** (synced with `pyinnyar.theme` + `site/dark.css` across all pages) and **flag-only language dropdown** (`မြန်မာ` / `English`).
  - `Download.html` displays **Android (.apk)** (links to `DownloadAndroid`) and **iOS** (with **Coming Soon** badge at bottom right).
  - `DownloadAndroid.html` links to `/downloads/pyinnyar.apk` with 3-step install instructions *(note: the `.apk` binary itself has not yet been placed at `site/downloads/pyinnyar.apk`)*.

---

## Commit History (Newest First)
- `31c9e65` — Add synchronized Light/Dark mode toggle to Download pages and polish dark.css
- `e361ced` — Make Download and DownloadAndroid full-width 2-column layout on desktop without sidebar
- `4d9a585` — Always show Profile/Log in button beside Download on desktop
- `ee5677e` — Use flag selector and full-width top bar on Download and DownloadAndroid pages
- `6e275b3` — Hide Download button inside Android/PWA app while keeping it on web browsers
- `d752d8b` — Restore 72px logo size and add desktop top-right Download + Login buttons
- `2140543` — Inline mobile header logo sizing and download icon centering
- `5ee0bd1` — Polish mobile header download icon centering and spacing
- `f391e6e` — Raise image limit to 1MB, add student profile/ID modal, confirm box, rejected tag, Comments page with replies, and mobile download pages
- `8f87567` — Fix announcement image upload, optimistic approvals, apply bar, bilingual emails, admin delete/search, and About/Privacy legal copy
- `4aba51b` — Add instant optimistic messaging & 2.5s real-time polling on Space/MySchool; move role permissions from Space to About
