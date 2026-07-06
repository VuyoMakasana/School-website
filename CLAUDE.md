# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A static multi-page marketing/admissions website for "Prestige High School" backed by a small Express server that handles application submissions (with file uploads) and an admin dashboard to view them.

## Commands

```bash
npm install       # install dependencies
npm start         # run the server (node server.js)
npm run dev       # run with nodemon (auto-restart on changes)
```

There is no build step, bundler, linter, or test suite — `public/` is served as-is by Express, and `server.js` is plain Node/CommonJS.

The server reads config from a `.env` file (via `dotenv`): `ADMIN_USER`, `ADMIN_PASS` (protect `/admin`), `SMTP_HOST`/`SMTP_PORT`/`SMTP_SECURE`/`SMTP_USER`/`SMTP_PASS`/`SMTP_FROM` (optional — application-received emails only send if `SMTP_HOST` is set), and `PORT` (default 3000).

## Architecture

**Backend (`server.js`)** — a single-file Express app:
- Serves `public/` statically at `/` and `uploads/` at `/uploads`.
- `POST /api/apply` — accepts the multi-step admissions form via `multipart/form-data` (Multer, 12MB limit, fields `studentIdFile`/`guardianIdFile`/`reportFile`). Saves the whole submission (form fields + file metadata) as one JSON blob in a single SQLite table `applications (id, data, created_at)` — there's no relational schema for applicant fields, everything lives in the `data` JSON column. Fires an optional confirmation email via `nodemailer` if `SMTP_HOST` and an applicant email are present.
- `GET /admin` — protected by `express-basic-auth` using `ADMIN_USER`/`ADMIN_PASS`; renders the last 200 applications (and links to their uploaded files) as server-generated HTML directly in the route handler (no template engine/views directory).
- `uploads/` and `db.sqlite` are created/used at the repo root and are gitignored — they're runtime state, not source.

**Frontend (`public/`)** — plain HTML/CSS/JS, no framework or bundler:
- `index.html` is the homepage and has its own header/footer/apply-modal markup hardcoded inline (it does **not** load `nav.js`).
- Every page under `public/pages/*.html` is a "bare" content page (hero + sections) that relies on `public/assets/nav.js` to inject the shared header, mobile nav, footer, and the "Apply Now" modal/form at runtime via `insertAdjacentHTML`. When editing the site nav, footer links, or the apply form fields, **the source of truth is `nav.js`**, not the individual page files — `index.html`'s inline copies of that same markup must be updated in parallel by hand since they're not generated from `nav.js`.
- `public/assets/app.js` is the single shared behavior script included on every page (`index.html` and all `pages/*.html`): hamburger/mobile nav toggling, sticky header, hero slider, apply-modal open/close, the multi-step apply form (steps 1–3, submits to `/api/apply` via `fetch`), FAQ-style accordions, active-nav highlighting, and the gallery lightbox. It defensively no-ops (`if (el) ...`) for elements that don't exist on a given page, so it's safe to include everywhere.
- `public/assets/style.css` is the single global stylesheet for the whole site (CSS custom properties for theme colors/shadows/fonts — see `:root` — plus component styles for header, nav, modal, hero, cards, accordion, forms, etc). There's a stray `style.css.bak` backup file alongside it.
- `history.html`/`history.js`/`history.css` are a legacy/older variant of the history page's fade-in effect that predates the shared `app.js`/`nav.js` pattern — check whether `history.html` actually references them before assuming they're live.
- Icons: Font Awesome is loaded from a CDN (`cdnjs.cloudflare.com`) in each page's `<head>`; there's no local icon asset pipeline.

## Conventions to follow when adding pages

- New content pages go in `public/pages/`, include `/assets/style.css` + the Font Awesome CDN link in `<head>`, and `/assets/nav.js` then `/assets/app.js` at the end of `<body>` (in that order — `app.js` queries elements that `nav.js` injects).
- Keep nav/footer/apply-form structural changes in `nav.js` as the canonical copy, then mirror them into `index.html`'s inline markup.
