# Built by an AI Factory: sharexp

This repository is a showcase for the open-source **[AI Factory](https://github.com/FarukValjevac/AI_Factory)**: a small team of AI agents that turns a written product
request into a tested, working app, efficiently and under full control.

The app it built, **sharexp**, is the proof of concept: a web app for sharing expenses in a group and settling up
with as few transfers as possible. Every line of code, every test and every document here was written by agents. No
person edited the code by hand.

> sharexp is a demo, not a product: it runs locally only, sends no real email and is not hosted.

![Group overview](docs/screenshots/group-overview.png)

## What the Factory is built for

**Low token usage.** Each agent gets only the context its task needs, and the instructions shared by all of them stay
the same from run to run, so the model can reuse them instead of reading them again: over 95% of what the agents read
came from the cache. Work is split into small tasks that never overlap, and helpers stop as soon as their task is
done. Every change to how the agents work is measured on a fixed test set before it is accepted. The whole app was built on
a regular Claude subscription, with no pay-per-use API costs on top.

**A controlled environment.** Agents work in isolated copies of the repository, with a fixed list of what they may
run, and secrets stay out of reach. Every change goes through an independent reviewer agent and the full test suite,
and each milestone is checked again on a fresh copy before it reaches the main branch.

**The owner decides, from anywhere.** Product and design questions reached the owner's phone over Telegram as short
cards with options. The visual direction, for example, was picked from three screenshot mock-ups. Without an answer,
work paused; nothing was decided on the owner's behalf.

## What it produced

Seven milestones, from an empty repository to a finished app: accounts and groups, four ways to split expenses exact
to the cent, the fewest transfers to settle up, several currencies at ECB rates, data export and account deletion,
and a full visual redesign. About 620 unit tests and 70 browser tests, including accessibility checks on every page,
in English and German, light and dark.

## Follow the work

The history shows how the agents worked: each milestone is one commit on `main`, and the `pr/…` branches hold the
individual task commits with their review fixes. The issues are copies of the original issues and pull requests,
with the same numbers, descriptions, reviews and checked acceptance criteria.

The Factory is open source under the MIT licence: [FarukValjevac/AI_Factory](https://github.com/FarukValjevac/AI_Factory), with its [roadmap](https://github.com/FarukValjevac/AI_Factory/blob/main/ROADMAP.md), its [current limitations](https://github.com/FarukValjevac/AI_Factory/blob/main/LIMITATIONS.md) and a [guide for contributors](https://github.com/FarukValjevac/AI_Factory/blob/main/CONTRIBUTING.md). This repository contains only the app it produced.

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

For something to look at, run `npm run db:seed` once the database is up and migrated (`npm run dev` does both): it
creates an example group and prints which address to sign in with.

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
- `TRUST_PROXY` must be `1` or `0` (or `true`, `false`) in production, or the server does not start. `1`:
  the app runs behind a proxy that appends the client address to `X-Forwarded-For`, and sign-in links are also
  limited per client address. `0`: no such proxy, for local use only. Links are then limited per email
  only, so the server starts only when `APP_URL` points at `localhost`, `127.0.0.1` or `[::1]` (the default does).
  The check looks at `APP_URL` only, and `npm run start` listens on all network interfaces;
  `npm run start -- -H 127.0.0.1` keeps it on this machine.
  `npm run build` and `npm run dev` do not need `TRUST_PROXY`.
- `INVITE_KEY` must be set in production, or the server does not start: 32 bytes in base64, e.g. from
  `openssl rand -base64 32`. It encrypts the invite links in the database, and the page to open after
  sign-in. Keep it: with another key, the current links stop working and every group gets a new one.
  `npm run build`, `npm run dev` and `npm run db:seed` do not need it.
- `npm run dev` and the database scripts read `.env.development*`, `.env.local` and `.env`; the end-to-end tests
  run a production build that skips `.env.development*`. Put your own `DATABASE_URL` in `.env.local` or `.env`.

Working on the code: the commands and conventions are in [AGENTS.md](AGENTS.md), the stack rules in
[skills/sharexp-stack/SKILL.md](skills/sharexp-stack/SKILL.md) (`.claude/skills` links to `skills/`).

## Licence

[MIT](LICENSE)
