# sharexp

Share expenses with a group and settle up with as few transfers as possible.

> **Proof of concept.** sharexp was built end to end by a private AI Factory, a team of AI agents, to test how far
> that approach goes. It is a demo, not a product: it runs locally only, sends no real email and is not hosted.

![Group overview](docs/screenshots/group-overview.png)

## How it was built

Every line of code, every test and every document in this repository was written by AI agents. No person edited
the code by hand.

- **A product request in, a working app out.** The owner wrote down the request and answered a short kickoff
  (stack, languages, budget, quality bar). The Factory planned it as milestones and built them one after another.
- **Controlled remotely over Telegram.** The owner was not at a computer during most of the work. Product and
  design questions arrived on the phone as short cards with options, for example the visual direction, picked
  from three screenshot mock-ups. Progress updates and links to pull requests came the same way.
- **A team with checks.** For each milestone, agents split the work into small tasks, built them in parallel and
  had every change reviewed by an independent reviewer agent. Each milestone was then checked again on a fresh
  copy before it was merged.
- **Seven milestones**, M0 to M6, from an empty repository to the app below: about 620 unit tests and 70
  browser tests, including automated accessibility checks on every page.

The Factory itself is private; this repository contains only the app it produced.

## Screenshots

| Your groups                                 | Add an expense                                        |
| ------------------------------------------- | ----------------------------------------------------- |
| ![Groups list](docs/screenshots/groups.png) | ![Add expense form](docs/screenshots/add-expense.png) |

| Settle up (phone)                                          | Dark mode (phone)                                                                   |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ![Settle up on a phone](docs/screenshots/settle-phone.png) | ![Group overview in dark mode on a phone](docs/screenshots/overview-phone-dark.png) |

## The app

A web app for trips, flatmates and couples who share costs:

- Groups with invites; only members see a group.
- Expenses split evenly, by shares, by exact amounts or by percentage, exact to the cent.
- Several currencies, converted at the expense date's European Central Bank rate.
- Settling up with the fewest transfers.
- English and German, light and dark mode, accessible (WCAG AA), GDPR basics.

Stack: Next.js, TypeScript, Postgres, Playwright. Runs locally with Docker Compose.

The full request and the milestones are in [docs/product.md](docs/product.md).

**Status:** proof of concept, complete. All milestones (M0 to M6, including the visual redesign) are done.

## Run it locally

You need Node 22 (see `.nvmrc`) and Docker running.

```sh
npm ci
npm run dev
```

`npm run dev` starts Postgres and the Mailpit mail catcher in Docker, applies the migrations and serves the app on
http://localhost:3000. The health check is http://localhost:3000/api/health. Mail the app sends (sign-in links)
lands in Mailpit at http://localhost:8025 instead of a real inbox. Stop both with `npm run db:down`.

Tests:

```sh
npm run check                 # lint, format check, type check, unit tests
npx playwright install chromium   # once per machine
npm run db:up && npm run db:migrate && npm run test:e2e
```

Ports and settings:

- The app runs on 3000 with `npm run dev`. The end-to-end tests build and start their own copy on port 3947;
  if that port is taken, set another one, e.g. `E2E_PORT=4100 npm run test:e2e`.
- Postgres listens on localhost port 5433, so it does not clash with a local Postgres on 5432. To change it, copy
  `.env.example` to `.env` and set `DB_PORT` and `DATABASE_URL` to match.
- Mailpit listens on localhost ports 1025 (SMTP) and 8025 (web UI). To change them, set `MAIL_SMTP_PORT` and
  `MAIL_UI_PORT` in `.env` and adjust `SMTP_URL` (and `MAILPIT_URL` in the shell for the end-to-end tests).
  `SMTP_URL`, `MAIL_FROM` and `APP_URL` configure outgoing mail; see `.env.example`.
- `TRUST_PROXY=1` makes the sign-in rate limit read the client address from `X-Forwarded-For`. Set it only
  behind a proxy that appends that header; without it all clients share one per-IP limit.
- `npm run dev` and the database scripts read `.env.development*`, `.env.local` and `.env`; the end-to-end tests
  run a production build that skips `.env.development*`. Put your own `DATABASE_URL` in `.env.local` or `.env`.

Working on the code: the commands and conventions are in [AGENTS.md](AGENTS.md), the stack rules in
[skills/sharexp-stack/SKILL.md](skills/sharexp-stack/SKILL.md) (`.claude/skills` links to `skills/`).

## License

None. Private, all rights reserved.
