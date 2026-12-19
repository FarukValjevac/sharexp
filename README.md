# sharexp

Share expenses with a group and settle up with as few transfers as possible.

## The app

A web app for trips, flatmates and couples who share costs:

- Groups with invites; only members see a group.
- Expenses split evenly, by shares, by exact amounts or by percentage, exact to the cent.
- Several currencies, converted at the expense date's European Central Bank rate.
- Settling up with the fewest transfers.
- English and German, light and dark mode, accessible (WCAG AA), GDPR basics.

Stack: Next.js, TypeScript, Postgres, Playwright. Runs locally with Docker Compose.

The full request and the milestones are in [docs/product.md](docs/product.md).

**Status:** milestone M0 (foundation) done; M1 (accounts and groups) next.

## Run it locally

You need Node 22 (see `.nvmrc`) and Docker running.

```sh
npm ci
npm run dev
```

`npm run dev` starts Postgres in Docker, applies the migrations and serves the app on
http://localhost:3000. The health check is http://localhost:3000/api/health. Stop the database with
`npm run db:down`.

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
- `npm run dev` and the database scripts read `.env.development*`, `.env.local` and `.env`; the end-to-end tests
  run a production build that skips `.env.development*`. Put your own `DATABASE_URL` in `.env.local` or `.env`.

Working on the code: the commands and conventions are in [AGENTS.md](AGENTS.md), the stack rules in
[skills/sharexp-stack/SKILL.md](skills/sharexp-stack/SKILL.md) (`.claude/skills` links to `skills/`).

## License

None. Private, all rights reserved.
