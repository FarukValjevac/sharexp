---
name: sharexp-stack
description: Stack rules for the sharexp repo (Next.js 16 App Router, TypeScript, Drizzle + Postgres, next-intl EN/DE, Playwright). Use before changing any code, route, component, message, migration or test in this repo, and whenever the change touches money amounts, splits, translations, accessibility or the database.
---

# sharexp stack

Next.js 16 (App Router, React 19), TypeScript strict, Tailwind 4 + shadcn/ui, Drizzle ORM on Postgres 16 via
`postgres` (postgres.js), next-intl, Vitest, Playwright. Product scope and milestones: `docs/product.md`.

## Layout

- `src/app/`: pages, `layout.tsx`, route handlers (`api/health/route.ts`). Keep logic in a plain file beside the
  route (`health.ts`) so Vitest can test it without Next.
- `src/components/`: app components. `src/components/ui/` is shadcn/ui output; add with the shadcn CLI, don't restyle.
- `src/db/`: `client.ts` (one pool per process, `db`, `pingDb`), `schema.ts` (tables), `url.ts`, `load-env.ts`.
- `drizzle/`: generated SQL migrations and `meta/`. `scripts/seed.ts`: seed data.
- `src/i18n/`: `locales.ts`, `request.ts` (next-intl config), `actions.ts` (`setLocale`). `messages/en.json`, `de.json`.
- `e2e/`: Playwright specs. Unit tests sit next to the code as `*.test.ts`. Import from `src/` with `@/`.

## Commands

| Task                        | Command                                                   |
| --------------------------- | --------------------------------------------------------- |
| Dev (db up, migrate, :3000) | `npm run dev`                                             |
| All gates                   | `npm run check` (lint, format:check, typecheck, test)     |
| Unit tests                  | `npm run test` (one file: `npx vitest run <path>`)        |
| Lint / fix formatting       | `npm run lint` / `npm run format`                         |
| Types                       | `npm run typecheck`                                       |
| Postgres up / stop          | `npm run db:up` / `npm run db:down`                       |
| New migration from schema   | `npm run db:generate`                                     |
| Apply migrations / seed     | `npm run db:migrate` / `npm run db:seed`                  |
| End-to-end                  | `npm run db:up && npm run db:migrate && npm run test:e2e` |

Every `npm run <x>` in this file must exist in `package.json`; `src/docs-commands.test.ts` enforces it.

## Server and client code

- Components are Server Components by default. Add `"use client"` only for state, effects, event handlers or
  browser APIs, and keep that component small (see `language-switcher.tsx`, `theme-toggle.tsx`).
- Never import `@/db/client` or read secrets in a client component. Load data on the server and pass it down.
- Mutations from our own UI are server actions (`"use server"`, like `src/i18n/actions.ts`). Route handlers
  (`route.ts`) are for HTTP callers outside the UI: health checks and webhooks.
- Server actions and route handlers are public endpoints: treat every argument as `unknown`, validate it, check
  the user's rights, and throw fixed error messages (never echo the raw input).
- Validation uses zod schemas at every boundary (form data, action arguments, request bodies). zod is not
  installed yet; M0's only input (`setLocale`) uses a type guard. Add zod with the first M1 form, then use it.
- Responses that must never be cached: `export const dynamic = "force-dynamic"` and `cache-control: no-store`.

## Database

- Tables live in `src/db/schema.ts` (empty in M0). Change the schema, run `npm run db:generate` and commit the
  SQL in `drizzle/` with the schema change. Never edit or delete an applied migration; add a new one.
- Apply with `npm run db:migrate`. Query only through Drizzle (`db` from `@/db/client`); raw SQL only via the
  `sql` template tag, never by string concatenation.
- Config: `DATABASE_URL` and `DB_PORT` (host port 5433) are named in `.env.example`. `dev`, `db:migrate` and
  `db:seed` read `.env.development*`, `.env.local`, `.env`; the e2e production build reads `.env.production*`,
  `.env.local`, `.env`. Put a custom `DATABASE_URL` in `.env.local` or `.env`. Docker Compose reads `DB_PORT`
  only from `.env` or the shell, never from `.env.local`, so a custom `DB_PORT` goes in `.env`.
- `scripts/seed.ts` (nothing to seed in M0) must stay safe to run twice once it inserts data.

## Money

- Store and compute amounts as integers in minor units (cents) together with an ISO 4217 currency code, e.g.
  `{ amountMinor: 10000, currency: "EUR" }`. Postgres: an `integer`/`bigint` column plus a `char(3)` currency.
- Never use floats for money. Parse user input to minor units once at the boundary; format for display only with
  `Intl.NumberFormat` in the active locale.
- Never add or compare amounts of different currencies.
- Every split sums to the expense amount to the cent. Divide in minor units, then hand out the leftover cents one
  each to participants in a fixed, documented order: 100.00 / 3 = 33.34 + 33.33 + 33.33.
- The exact order that gets the leftover cents (for example payer first, join order, or sorted by id) is a product
  decision for M2. Ask the owner; do not invent it. Document the chosen order here and in the code.
- Every split function gets unit tests asserting the parts sum to the amount, including leftovers and 1 cent.

## i18n (EN/DE)

- Languages: `en` (default) and `de`, from `src/i18n/locales.ts`. The locale lives in the `NEXT_LOCALE` cookie,
  never in the URL. Unknown cookie values fall back to English.
- Every UI string goes in `messages/en.json` and `messages/de.json` with the same keys and no empty values
  (`src/i18n/messages.test.ts`). Only the brand `APP_NAME` from `src/lib/site.ts` stays untranslated.
- Server: `getTranslations("Namespace")`. Client: `useTranslations("Namespace")`. Format dates, numbers and money
  with next-intl / `Intl` in the active locale; never build them by hand.
- `<html lang>` follows the locale; text in another language gets its own `lang` (see the language switcher).

## Accessibility (WCAG 2.2 AA)

- Use real elements: `button` for actions, `a` for navigation, `label` for every input. One `h1` per page.
- Everything works by keyboard in a sensible Tab order with a visible focus ring; never remove outlines.
- Icon-only buttons need a translated `aria-label`; decorative icons get `aria-hidden`. Toggles use `aria-pressed`.
- Text contrast at least 4.5:1 (3:1 for large text and UI parts), in light and dark mode.
- Errors are shown as text next to the field and announced, not signalled by colour alone.

## Playwright

- Specs in `e2e/*.spec.ts`, Chromium only. `npm run test:e2e` runs a production build on `E2E_PORT` (default 3947) but does not start Postgres: run `npm run db:up` and `npm run db:migrate` first. That build does not read
  `.env.development*` while `db:migrate` does, so a custom `DATABASE_URL` belongs in `.env.local` or `.env`.
- Locate by role and accessible name (`getByRole("button", { name: "Dark mode" })`), then by text; CSS selectors
  or test ids only when nothing else works. Use web-first `expect(...)` assertions, never fixed waits.
- Wait for hydration before clicking client controls (the smoke spec waits for `aria-pressed`).
- Drive key flows by keyboard at least once (Tab, Enter, Space) and assert focus.
- `colorScheme: "light"` is pinned in `playwright.config.ts`; tests must not depend on the OS theme.

## Done

`npm run check` passes; when UI, routes or the database changed, `npm run test:e2e` passes too.
