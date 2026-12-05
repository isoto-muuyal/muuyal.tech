# AGENTS.md

Project context for coding agents. Keep this file up to date when architecture, conventions or workflows change. (`replit.md` has been retired; do not recreate it.)

## Overview

Portfolio/business site for muuyal.tech (software development, Chihuahua, Mexico): services, projects, team, contact form. It also has a private admin portal with first-party analytics and visual editors for front page content and EN/ES translations.

## Stack

- **Client**: React 18 + TypeScript, Vite, Wouter (routing), TanStack Query, shadcn/ui (Radix) + Tailwind.
- **Server**: Express (TypeScript, ESM). In development, Vite runs as middleware. In production, it serves `dist/public`.
- **Database**: PostgreSQL via Drizzle ORM (`shared/schema.ts`). Only `users` and `contact_submissions` live there.
- **File storage** (`data/`, mounted as a Docker volume): analytics CSV and site content overrides.
- **Email**: MailerSend for contact form notifications.
- **Deploy**: GitHub Actions builds a Docker image, pushes it to ECR and runs it on EC2 (`.github/workflows/deploy.yml`, `docker-compose.yml`). The container runs `db:push` on start.

## Layout

```
client/src/
  App.tsx                      routes (admin editors are lazy-loaded)
  components/                  front page sections (hero, services, portfolio, about, contact, footer)
  contexts/site-content-context.tsx  effective content + translations (injected by server, bundled fallback)
  contexts/language-context.tsx      EN/ES selection, `t` translations
  data/content.json            DEFAULT front page content
  locales/{en,es}.json         DEFAULT translations
  pages/admin/                 Front page + Translations editors, live preview
server/
  index.ts                     Express bootstrap
  routes.ts                    API + admin routes, Basic auth
  analytics.ts                 analytics CSV storage, bot filter, aggregation, dashboard HTML
  site-content.ts              content overrides storage, validation, index.html injection
  vite.ts                      dev middleware / static serving (injects site content)
shared/
  schema.ts                    Drizzle tables
  analytics.ts                 analytics event types, click classification
  site-content.ts              zod schema for content, translation validation/merge
```

## Commands

The repo uses npm (`package-lock.json`, Dockerfile).

- `npm run dev`: dev server on `PORT` (default 5000)
- `npm run build`: client build plus server bundle into `dist/`
- `npm run check`: `tsc`
- `npm test`: unit tests (Node's built-in `node:test` via `tsx`; no extra test dependencies)
- `npm run db:push`: apply the Drizzle schema

Local macOS caveat: `server/index.ts` listens with `reusePort: true`, which fails on macOS with `ENOTSUP`. It works on Linux/Docker.

## Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection (required at startup) |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Basic auth for `/admin*` (admin returns 503 if unset) |
| `MAILERSEND_API_KEY`, `FROM_EMAIL`, `TO_EMAIL`, `FROM_NAME` | Contact notifications |
| `ANALYTICS_CSV_PATH` | Default `data/visits.csv` |
| `SITE_CONTENT_PATH` | Default `data/site-content.json` |
| `PORT` | Default 5000 |

Never commit secrets; `.env` is supplied at deploy time.

## Admin portal

All routes are behind Basic auth (`adminAuth` in `server/routes.ts`). The tabs are shared across pages.

| Tab | Route | Rendering |
|---|---|---|
| Analytics | `/admin?days=7\|30\|90`, CSV at `/admin/export` | Server-rendered HTML (`renderAdminHtml`) |
| Front page | `/admin/content` | React (lazy chunk) |
| Translations | `/admin/translations` | React (lazy chunk) |

## Editable content

- **Defaults** are the bundled JSON files (`client/src/data/content.json`, `client/src/locales/*.json`). Edit them in code for permanent changes.
- **Overrides** saved from the admin go to `data/site-content.json`, written atomically. The previous version is kept as `site-content.json.bak`.
- **Delivery**: the server injects the effective content into `index.html` as `window.__SITE_CONTENT__`, so there is no extra request and no flicker. `GET /api/site-content` returns the same payload. Components read it through `useSiteContent()` / `useLanguage()`; never import `content.json` directly in components.
- **API**:
  - `PUT /admin/api/site-content/content|locales` saves a section. It requires `application/json`, is validated server-side and returns 400 with `issues[]`.
  - `DELETE /admin/api/site-content/content|locales` resets that section to the defaults.
- **Content** is validated by `siteContentSchema` (`shared/site-content.ts`), which checks unique slug IDs and http(s) or site-path URLs only. Invalid or corrupt saved content falls back to the defaults.
- **Translations** are merged onto the default shape (`mergeLocaleTree`). Keys added in code appear automatically, removed keys are dropped and mistyped values are ignored. To add a translatable string, add it to both `locales/en.json` and `locales/es.json`.
- **Services** text comes from `t.services[<service id>]`. Services created in the admin have no translation entry, so they fall back to their own `title`, `description` and `features` fields.
- **Service icons and colors** in the editor come from `SERVICE_ICONS` / `SERVICE_COLORS`. Keep them in sync with `iconMap` / `colorMap` in `services-section.tsx`.
- **Live preview** renders the real `Home` page inside `SiteContentProvider` + `LanguageProvider language=...` with the draft data. A CSS transform keeps the fixed nav inside the frame, and pointer events are disabled.

## Analytics

First-party, cookie-free, CSV-backed. No third-party services.

- **Tracker**: `client/src/components/analytics-tracker.tsx` sends events to `POST /api/analytics` via `sendBeacon`. It is disabled on `/admin*` and when `navigator.webdriver` is set.
- **CSV columns**: `timestamp,event_type,session_id,page_path,section_id,button_id,button_label,target_url,referrer,country`.

### Events

| Event | Source | Notes |
|---|---|---|
| `page_entered` | client | Path without query string. The first view of a visit carries the source. |
| `section_visited` | client | Home sections scrolled into view |
| `button_clicked` | client | Any other click |
| `resume_download` | client | `data-track="resume"`, or a link path containing resume / curriculum / cv |
| `github_click` | client | `data-track="github"`, or a link to github.com |
| `demo_click` | client | `data-track="demo"`, or an external link whose label contains demo / live |
| `contact_submitted` | server | Recorded after a contact submission succeeds. Clients cannot send it. |

Blog articles are paths starting with `/blog/` (`BLOG_PATH_PREFIX`).

### Privacy

- No IPs, user agents, cookies or city data are stored. Country comes only from CDN headers.
- The session ID is a random UUID in `sessionStorage` (per tab) and rotates after 30 minutes of inactivity.
- The referrer is reduced to its hostname; `utm_source` wins. Self-referrals are dropped.

### Bots and legacy data

- **Bots**: the server drops empty user agents and known crawlers, previewers, monitors, headless browsers and HTTP libraries (`isBotUserAgent`).
- **Legacy CSV**: a file with the old header (`ip_address`, `location`, `user_agent`) is migrated in place on first start. Bot rows are dropped and IPs and user agents are stripped.

## Conventions

- Strict TypeScript, no `any` in new code. Shared types and validation go in `shared/`.
- Keep pure logic separate from I/O so it can be unit tested. Put tests next to the code as `*.test.ts` and add new test globs to `npm test`.
- Do not add services or dependencies for analytics or content editing; extend the existing file-backed modules.
- Conventional Commits (`feat:`, `fix:`, ...).
