# AGENTS.md

sharexp is a web app for sharing expenses in a group and settling up (Next.js 16, TypeScript, Postgres). What to
build and in which order is in [docs/product.md](docs/product.md).

This file has the commands, the map, the conventions and the traps. The rules and the detail per area (UI, database,
auth, groups, money, i18n, accessibility, Playwright) are in the project skill
[skills/sharexp-stack/SKILL.md](skills/sharexp-stack/SKILL.md) (`.claude/skills` links to `skills/`, so Claude
Code loads it). Read it before changing code. Each fact stands in one of the two files only: change it there and link
to it from the other.

## Commands

Node 22 (`.nvmrc`) and a running Docker are required.

| Task                                         | Command                                                     |
| -------------------------------------------- | ----------------------------------------------------------- |
| Install                                      | `npm ci`                                                    |
| Dev server (db up + migrate, localhost:3000) | `npm run dev`                                               |
| All gates: lint, format, types, unit tests   | `npm run check`                                             |
| One gate                                     | `npm run lint`, `npm run format:check`, `npm run typecheck` |
| Unit tests / one file                        | `npm run test` / `npx vitest run src/lib/site.test.ts`      |
| Fix formatting                               | `npm run format`                                            |
| Database and mail catcher up / stop          | `npm run db:up` / `npm run db:down`                         |
| Migration from `src/db/schema.ts`            | `npm run db:generate`                                       |
| Apply migrations / create an example group   | `npm run db:migrate` / `npm run db:seed`                    |
| End-to-end (Playwright, Chromium)            | `npm run db:up && npm run db:migrate && npm run test:e2e`   |
| Production build                             | `npm run build`                                             |

First Playwright run on a machine: `npx playwright install chromium`.

## Layout

In brackets: the section of the skill with the rules and the detail.

- `src/app/`: App Router pages, layouts and route handlers (Server and client code).
- `src/app/groups/`: the group pages: overview, expenses, payments, settle, activity, leaving, members, CSV export.
- `src/app/sign-in/`, `src/app/invite/`, `src/app/account/`, `src/app/privacy/`: the pages outside a group.
- `src/components/`: app components and the shell; `ui/` is shadcn/ui output (UI and app shell).
- `src/db/`: Drizzle client, schema, database URL and env loading (Database).
- `drizzle/`: SQL migrations and `meta/`, written by `npm run db:generate` (Database).
- `src/i18n/`, `messages/`: locales and the language cookie; every UI string in English and German (i18n).
- `src/lib/auth/`: magic-link sign-in, sessions, rate limits (Auth). `src/instrumentation.ts`: the check at server
  start.
- `src/lib/mail.ts`, `src/lib/mail-config.ts`: sending mail and its settings (Mail).
- `src/lib/groups/`: groups, membership, invites, leaving and removal (Groups and membership, Invites, Leaving and
  removal).
- `src/lib/money.ts`, `src/lib/amount.ts`, `src/lib/currencies.ts`: parsing and showing amounts, the currency list
  (Money).
- `src/lib/expenses/`: splits, balances, conversion, search filters, expense queries and actions (Expenses and
  splitting).
- `src/lib/rates/`: ECB exchange rates and their cache (Currencies and rates).
- `src/lib/payments/`: payments between members (Payments).
- `src/lib/settle/`: the fewest transfers that settle a group (Settling up).
- `src/lib/activity/`: the group's activity feed (Activity feed).
- `src/lib/export/`: CSV export of a group (CSV export).
- `src/lib/account/`: the user's data export and account deletion (Account and data export).
- `src/lib/users/`: how a user is shown (Deleting an account and showing users).
- `e2e/`: Playwright specs and their helpers (Playwright).
- `scripts/`: `tsx` scripts (`seed.ts`).
- `docs/`: the product request and the data export format.
- `.github/workflows/ci.yml`: CI on every pull request and on pushes to `main`, or started by hand: job `check` (the
  gates of `npm run check`) and job `e2e` (sharded, see Playwright).
- `.github/workflows/release.yml`: keeps a release pull request open with the next version and `CHANGELOG.md`, built from
  the commit prefixes on `main`. Merging it publishes the GitHub release and its tag. Never edit `CHANGELOG.md`, the
  version in `package.json` or `.release-please-manifest.json` by hand. Settings: `release-please-config.json`.
- Reviewing a pull request: before merging it, the release pull request included, an agent posts its real review on
  GitHub as a pull request review of type "comment". It starts with "Automated review", then gives the findings and what
  was fixed, or says that nothing was found. Never word it as the owner's review or post a review that didn't happen.
- Merging the release pull request: an agent squash-merges it once it has been reviewed (the version and the changelog
  match what was merged since the last release) and every check on its newest commit is green. Never merge it on a red
  or running check. The push to `main` starts `release.yml`, which publishes; nobody pushes a tag by hand.
- `.github/workflows/release-approval.yml`: the other way to release: the owner approves the release pull request, and it
  merges once CI has passed on the approved commit. A new commit on it needs a new approval.
- `.claude/`: Claude Code configuration. Prettier skips it.

## Conventions

- TypeScript strict. Import from `src/` with `@/`.
- Unit tests (Vitest) sit next to the code as `*.test.ts`.
- Commit prefixes: `feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `ci:`, `chore:`.
- Config comes from environment variables named in `.env.example`; `.env*` files are gitignored.
- Every `npm run <script>` named in this file, `README.md` and the skill must exist in `package.json`
  (`src/docs-commands.test.ts` checks it).

## Traps

- `npm run test:e2e` does not start Postgres or the mail catcher: run `npm run db:up` and `npm run db:migrate`
  first.
- `npm run test:e2e` builds and starts the app on `E2E_PORT` (default 3947) and fails if the port is taken; set
  another `E2E_PORT` then. `npm run dev` uses port 3000, Postgres host port 5433 (`DB_PORT`), the Mailpit mail catcher
  SMTP 1025 (`MAIL_SMTP_PORT`) and web UI/API http://localhost:8025 (`MAIL_UI_PORT`); the containers listen on
  127.0.0.1 only. Changing a Mailpit port means changing `SMTP_URL` (app) or `MAILPIT_URL` (e2e, in the shell:
  Playwright reads env files only when the run includes a spec that imports `e2e/db.ts`) to match.
- Mail never leaves the machine in development: `SMTP_URL` defaults to the catcher. The e2e run sets `APP_URL` to
  its own server so links in mails point there. Use a unique address per test (`<uuid>@example.test`); never
  delete all mail in the catcher, other runs may share it.
- `npm run start` fails until `TRUST_PROXY` and `INVITE_KEY` are set (values: Auth and Invites in the skill); whether
  `TRUST_PROXY=0` is accepted depends on `APP_URL` (Auth). `TRUST_PROXY` also decides whether sign-in links are
  limited per client address. The e2e server sets `TRUST_PROXY=1` and the development `INVITE_KEY`.
- Exchange rates in e2e come from `ECB_RATES_FILE` (set in `playwright.config.ts` to the recorded feed,
  2026-11-30 to 2026-12-18): use expense dates in that range. Tests never call the ECB.
- The e2e app is a production build: it reads `.env.production*`, `.env.local` and `.env`, while `npm run dev`,
  `db:migrate` and `db:seed` read `.env.development*`, `.env.local` and `.env`. Put a custom `DATABASE_URL` in
  `.env.local` or `.env`. Docker Compose reads its ports (`DB_PORT`, `MAIL_SMTP_PORT`, `MAIL_UI_PORT`) only from
  `.env` or the shell, never from `.env.local`, so a custom `DB_PORT` goes in `.env` (with a matching `DATABASE_URL`).
- A `loading.tsx` streams the page, so a `notFound()` below it answers 200 instead of 404. The group layout
  (`src/app/groups/[id]/layout.tsx`) checks membership above every loading boundary, so non-members get a real 404. Put
  a `loading.tsx` only in a route group holding pages that never call `notFound()` themselves (today `(overview)/`,
  `expenses/(list)/` and `activity/` under `groups/[id]/`; not above edit, delete or remove pages), and never in
  `src/app/`.
- `next dev` would write its own blocks into this file; `agentRules: false` and `experimental.agentUpgrade: false`
  in `next.config.ts` prevent that.

## Definition of done

1. `npm run check` passes.
2. When UI, routes or the database changed: `npm run test:e2e` passes (database up and migrated).

If one fails and you cannot fix it, say which and paste the error. Do not report the task as done.
