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
  The look comes from the tokens in `src/app/globals.css` (colours for light and dark incl. `positive`,
  `negative`, `warning`, the violet `band` and yellow `highlight`, avatar colours, type scale `text-display`,
  `text-title`, `text-heading`, radius, hard offset shadows, `max-w-shell` and `px-gutter`, the `phone:`
  variant for ≤ 640 px). Use `Amount` for signed money (sign and optional word, never colour alone),
  `UserAvatar` for a user's initials, `EmptyState` for an empty list, `PageSkeleton` in `loading.tsx`.
- App shell: `SiteHeader` (logo, `AccountMenu` or, signed out, language and theme), `SiteFooter` (privacy
  link), `Toaster` (sonner) in the root layout; `src/app/groups/[id]/layout.tsx` adds `GroupNav` (overview,
  expenses, activity, settle up = `/groups/[id]#settle-up`; `aria-current="page"` from `activeGroupNavItem` in
  `src/lib/groups/nav.ts`), a bar fixed to the bottom on phones; it also calls `requireMembership`, above every
  loading boundary, so non-members get a real 404. `error.tsx` (`ErrorPanel`) sits in `src/app/` and
  `src/app/groups/[id]/`. `loading.tsx` streams the page and turns a later `notFound()` into a 200, so it
  lives only in route groups whose pages never call `notFound()` themselves: `groups/[id]/(overview)/`,
  `groups/[id]/expenses/(list)/`, `groups/[id]/activity/`.
- `src/db/`: `client.ts` (one pool per process, `db`, `pingDb`), `schema.ts` (tables), `url.ts`, `load-env.ts`.
- `drizzle/`: generated SQL migrations and `meta/`. `scripts/seed.ts`: seed data.
- `src/i18n/`: `locales.ts`, `request.ts` (next-intl config), `actions.ts` (`setLocale`). `messages/en.json`, `de.json`.
- `src/lib/mail.ts`: `sendMail` (server only); `src/lib/mail-config.ts`: `mailConfig`, `appUrl` from the env.
- `src/lib/groups/`: groups, the membership gate, invites, leaving and removal; `src/lib/currencies.ts`: ISO 4217 codes and labels.
- `src/lib/money.ts`: parsing and formatting amounts and percentages; `src/lib/expenses/`: splits, balances,
  expense queries, actions and the form check (see Money and Expenses and splitting).
- `src/lib/rates/`: ECB exchange rates, exact conversion and the rate cache (see Currencies and rates).
- `src/lib/export/`: CSV writing (quoting, formula guard) and the group CSV rows (see CSV export).
- `src/lib/account/`: the user's data export (see Account and data export).
- `e2e/`: Playwright specs; `e2e/mail.ts` reads mail from the catcher. Unit tests sit next to the code as `*.test.ts`. Import from `src/` with `@/`.

## Commands

| Task                        | Command                                                   |
| --------------------------- | --------------------------------------------------------- |
| Dev (db up, migrate, :3000) | `npm run dev`                                             |
| All gates                   | `npm run check` (lint, format:check, typecheck, test)     |
| Unit tests                  | `npm run test` (one file: `npx vitest run <path>`)        |
| Lint / fix formatting       | `npm run lint` / `npm run format`                         |
| Types                       | `npm run typecheck`                                       |
| Postgres + Mailpit up/stop  | `npm run db:up` / `npm run db:down`                       |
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
- Validation uses zod (v4, `import { z } from "zod"`) at every boundary (form data, action arguments, request
  bodies): `safeParse`, then work with the parsed data only. Reuse shared schemas such as `emailSchema` in
  `src/lib/auth/email.ts`. (`setLocale` from M0 still uses a type guard.)
- Modules that touch the database, cookies or secrets start with `import "server-only"` (the `server-only`
  package), so a client component importing them fails the build. Keep the decisions they make in pure
  files beside them (no `server-only`, no `@/db/client`) and unit-test those; see `src/lib/auth/`.
- Responses that must never be cached: `export const dynamic = "force-dynamic"` and `cache-control: no-store`.

## Database

- Tables live in `src/db/schema.ts`: `users`, `login_tokens`, `sessions`, `login_requests`, `groups`,
  `group_members`, `group_invites`, `expenses`, `expense_shares`, `expense_activity`, `payments`,
  `payment_activity`, `exchange_rates`, `membership_activity` so far. Ids are
  `uuid` with `defaultRandom()`, times are `timestamp with time zone`. Change the schema, run
  `npm run db:generate` and commit the SQL in `drizzle/` with the schema change.
  Never edit or delete an applied migration; add a new one.
- Apply with `npm run db:migrate`. Query only through Drizzle (`db` from `@/db/client`); raw SQL only via the
  `sql` template tag, never by string concatenation.
- Config: `DATABASE_URL` and `DB_PORT` (host port 5433) are named in `.env.example`. `dev`, `db:migrate` and
  `db:seed` read `.env.development*`, `.env.local`, `.env`; the e2e production build reads `.env.production*`,
  `.env.local`, `.env`. Put a custom `DATABASE_URL` in `.env.local` or `.env`. Docker Compose reads `DB_PORT`
  only from `.env` or the shell, never from `.env.local`, so a custom `DB_PORT` goes in `.env`.
- `scripts/seed.ts` (nothing to seed in M0) must stay safe to run twice once it inserts data.
- Expenses: `expenses` (amount in minor units and `currency`, always the group's home currency; `spent_on`
  date, `paid_by`, `split_mode`; the amount as entered in `original_amount_minor` and `original_currency`, and
  the conversion in `rate_date`, `from_per_eur` and `to_per_eur`: for a home-currency expense the same amount,
  rates `1` and `rate_date = spent_on`), `expense_shares` (each participant's computed `amount_minor` plus the `input_value` entered for the mode, so
  edits show it again) and `expense_activity` (added/edited/deleted with a snapshot of description and amount).
  Balances are never stored; compute them from expenses and shares. All access goes through
  `src/lib/expenses/queries.ts` (server only, every function takes a `GroupAccess`; an expense id that is
  malformed or of another group reads as not found). Writes take an already validated and split `ExpenseWrite`
  (`records.ts`, pure) and record the activity entry in the same transaction.
- Payments: `payments` (from and to user, which differ; amount in minor units, `currency`, `paid_on` date,
  optional `note` of at most 200 characters) and `payment_activity` (added/edited/deleted with a snapshot of
  the parties and amount). All access goes through `src/lib/payments/queries.ts`, like expenses (every
  function takes a `GroupAccess`; a malformed or foreign payment id reads as not found; writes take a
  validated `PaymentWrite` and record activity in the same transaction). The form check is
  `parsePaymentForm` (`payment-form.ts`, pure). Balances count a payment as an expense paid by the sender
  and owed entirely by the receiver (`paymentAsExpense`); `groupBalanceMap` adds them on read. Parties a
  form offers: `listPaymentParties(access, keep?)` (`balance-queries.ts`): current members, then former
  members with a balance other than zero, then the parties of an edited payment.
- Exchange rates: `exchange_rates` (`rate_date`, `currency`, `per_eur` numeric; primary key `(rate_date,
currency)`), a cache of ECB days, only written and read by `src/lib/rates/queries.ts`.

## Auth

- Own magic-link auth in `src/lib/auth/`, no auth library. Tokens are 32 random bytes (base64url); the database
  stores only their SHA-256 hash (`tokens.ts`). Sign-in links last 15 minutes and work once; sessions last 30 days.
- Server-only: `login-tokens.ts` (`createLoginToken`, `consumeLoginToken`), `login-requests.ts`
  (`recordLoginRequest`: in 15 minutes 5 links per email and IP together, 20 per email, 30 per IP;
  `uncountLoginRequestForEmail` when the mail could not be sent), `session.ts` (`findOrCreateUser`,
  `createSession`, `getCurrentUser`, `requireUser(nextPath)`, `deleteCurrentSession`).
- Pure and unit-tested: `tokens.ts`, `rate-limit.ts`, `safe-next.ts` (`safeNextPath`, `signInPath`),
  `session-cookie.ts` (`httpOnly`, `sameSite=lax`, `path=/`, `secure` in production), `email.ts`.
- A `next` redirect target always goes through `safeNextPath`: only same-site relative paths pass.
- UI: `/sign-in` (form, keeps a safe `?next=`), `/sign-in/check-email`, `/sign-in/verify?token=` (confirm
  page with a POST "Sign in" button, so mail scanners that open the link do not use it up; errors at
  `?error=used|expired|unknown`). Actions in `actions.ts`: `requestSignInLink`, `verifySignIn`, `signOut`.
  The request logic is pure in `sign-in-request.ts` (never looks up accounts, so known and unknown
  addresses get the same answer). `SiteHeader` in the root layout shows the account menu (`AccountMenu`: the
  email as a disclosure button; account link, language, theme and "Sign out" inside).
- Pages that need a user call `requireUser(path)`; server actions call `getCurrentUser()` and fail if null.
- Client IP for the per-IP limit comes from `clientIpKey` (`client-ip.ts`). Next.js passes a client-sent
  `X-Forwarded-For` through, so it is read only with `TRUST_PROXY=1` (a proxy in front appends the real
  address; the rightmost entry is used). Without it the key is null: no per-IP limit,
  only the email limits. In production `requireProxySetting` (called from `src/instrumentation.ts`) stops the server
  start unless `TRUST_PROXY` is `1`, `true`, `0` or `false`; `0` says openly that there is no proxy.
- Nobody may be locked out at an email limit: every request counted for an email mailed a link that lives at least
  as long as the window (`LOGIN_TOKEN_TTL_MS >= RATE_LIMIT_WINDOW_MS`), and the refusal (`errorLimitedEmail`)
  points at the latest mail. Keep that true when changing the limits, the token lifetime or the sending.
- `verifySignIn` ends the browser's current session before it starts the new one.
- E2E: import `test`, `expect` from `e2e/auth.ts` (each test gets its own `X-Forwarded-For`; the e2e
  server runs with `TRUST_PROXY=1`), sign in with `signIn(page, uniqueEmail())`. A second user gets
  `browser.newContext({ extraHTTPHeaders })` (the fixture value) and signs in there.

## Groups and membership

- Only members see a group. Every group page, server action and route handler loads the group only through
  `requireMembership(groupId)` from `@/lib/groups/membership`; never query `groups` by an id from the
  request yourself. It takes the raw id (`unknown`), sends signed-out visitors to sign-in, and calls
  `notFound()` for a malformed id, an unknown group and a non-member alike, so outsiders get the same 404
  and cannot tell whether a group exists. It returns `{ user, group, role }` (`role`: `creator` | `member`).
- The decision is pure and unit-tested in `access.ts` (`isGroupId`, `decideMembership`): membership rows
  decide, being the creator alone grants nothing. Queries that need a checked group take the
  `GroupAccess` value (`listMembers(access)` in `queries.ts`).
- `groups.created_by` records the creator, who becomes the first member in the same transaction
  (`insertGroup`). Members are shown by email; the creator is marked.
- Names: trimmed, 1 to 80 characters (code points; a database check matches). Home currency: an ISO 4217
  code from `Intl.supportedValuesOf("currency")` (`src/lib/currencies.ts`, no hand-kept list), default
  EUR, shown as "EUR – Euro" in the active locale. `createGroup` validates with `parseNewGroup` (zod).
- Forms with `useActionState`: React resets the form after the action; a `select` returns to the option it
  was mounted with, so remount it with the submitted value (`key`), see `new-group-form.tsx`.
- Free-text fields reject control characters (NUL cannot be stored in Postgres `text`) with a translated
  field error; see `groupNameSchema`.

## Invites

- Table `group_invites`: the token is stored as is (32 random bytes, base64url, unique) so members can show
  the link again; it grants membership of that one group, never a sign-in. A partial unique index keeps one
  unrevoked invite per group. `insertGroup` creates it; `getActiveInvite(access)` creates one lazily for
  groups that have none.
- A link works for 7 days (`INVITE_TTL_MS`, stored in `expires_at`). `getActiveInvite` replaces an expired link
  when a member opens the group page: it sets `revoked_at` and inserts the next one in one transaction, without
  an `invite_revoked` entry. Expired and revoked rows are kept.
- Rules (`docs/product.md`): any member sees and copies the link; only the creator revokes it
  (`canRevokeInvite`), which makes a new one; a removed member may rejoin with the current link.
- Pure and unit-tested in `src/lib/groups/invites.ts`: token shape, `decideInvite` (unknown, revoked or expired →
  not valid; signed out → sign in with `next=/invite/<token>`; member → group page; otherwise join).
  Queries in `invite-queries.ts` (server only); `joinByInvite` locks the invite row and inserts the member
  with `on conflict do nothing`, so joining twice is harmless and a concurrent revoke wins.
- `/invite/[token]` shows a POST "Join <group>" button (`acceptInvite`), so link previews never join anyone.
  `revokeInviteLink` goes through `requireMembership`, then the creator check. Pages showing a token set
  `referrer: "no-referrer"`. Absolute links are built from `appUrl()`, never from request headers.
- Copying uses `CopyButton` (`src/components/copy-button.tsx`): a translated label and a `role="status"`
  region that announces "Copied" (or a hint to copy by hand). Show the link as text too (readonly input).
- E2E: `createGroup(page, name)` and `inviteLink(page)` in `e2e/groups.ts`; `expireInvite(link)` in
  `e2e/db.ts` puts a link's expiry in the past. Reading the clipboard needs
  `context.grantPermissions(["clipboard-read", "clipboard-write"])`.

## Leaving and removal

- `canLeaveGroup(access, balanceMinor)` in `src/lib/groups/leave.ts` (pure) is the one place that decides
  whether a member may leave; never check leave rules anywhere else. The group page, `/groups/[id]/leave` and
  `leaveGroup` all ask it with the leaver's balance (`myBalance(access)` or the group page's balance lines).
  Refusals, in this order: `creator` (the creator cannot leave), then `balance` (a balance other than zero,
  owed or owing, blocks leaving: "settle up before leaving" in `docs/product.md`; the decision carries
  `balanceMinor`). Refused pages say why ("You owe X" / "You are owed X") and show no leave button; the action
  goes back to the confirm page, which says why. Everyone else may leave.
- One lock per group: leaving, removing a member and every added, edited or deleted expense or payment run in
  `withGroupLock(access, run)` (`membership.ts`). It opens the transaction, takes the group's advisory lock
  (`lockGroup`, `lock.ts`), reads the membership again (404 when it has ended) and calls `run(tx, access)`. So
  nobody leaves between the check of a write and its insert, and no balance changes between the leave check and
  the removal. Inside `run`, read everything the decision needs with `tx` and use the `access` it passes.
  `deleteMembership` and the expense and payment writes take that `tx`. Never call the network inside (the rate
  lookup runs before; the form is checked again under the lock) and never take a second group's lock there;
  only `deleteAccount` holds several, in id order.
- E2E: `e2e/leave-race.spec.ts` sends two requests in a fixed order while `holdLock` (`e2e/db.ts`) keeps a row
  locked.
- Removing a member with a balance stays allowed (product decision); their balance stays in the group's
  balances, marked as a former member, until settled.
- `canRemoveMember(access, userId)`: only the creator, never themselves. `deleteMembership` never deletes the
  creator's row and reports whether a row was deleted; `removeMember` answers 404 when the id is not a member.
- Removal ends access at once, because every page and action goes through `requireMembership`, which reads the
  membership row. A removed member can rejoin only through the current invite link.
- Membership history: `membership_activity` (`kind` `joined` | `left` | `removed` | `invite_revoked`,
  `actor_id`, `subject_id` set only for `removed`). Every membership change writes its row in the same
  transaction: `insertGroup` and `joinByInvite` (only when a row was inserted) write `joined`,
  `deleteMembership` writes `left` (actor is the member) or `removed` (actor is the creator, subject the
  removed member), `replaceInvite` writes `invite_revoked`. The rows are built by the pure helpers in
  `membership-activity.ts`. Rows before the table existed are one backfilled `joined` per member.
- Both need a confirm step: a plain page with one destructive button (POST) and a "Back to the group" link
  (`/groups/[id]/leave`, `/groups/[id]/members/[userId]/remove`). No dialog, no JavaScript needed.
- E2E: a hand-made action request takes the fields of a rendered form (`new FormData(form)`) and posts them
  with `page.request.post(path, { multipart, headers: { origin } })`. Without a matching `Origin` header Next
  rejects the request before the action runs, so always pair the refused request with one that succeeds. Pages
  with `referrer: "no-referrer"` send `Origin: null` on form posts.

## Mail

- Send mail only through `sendMail({ to, subject, text, html? })` from `@/lib/mail` (marked `server-only`; it
  reads `SMTP_URL` and `MAIL_FROM` once per process). Build links in mails from `appUrl()` (`APP_URL`), never
  from request headers. The transport uses explicit timeouts (`SMTP_TIMEOUTS` in `mail-config.ts`).
- A real SMTP server must use TLS: `smtps://...:465` or `smtp://...:587?requireTLS=true`. Plain `smtp://` with
  credentials sends them in clear text when the server does not offer STARTTLS.
- Locally `SMTP_URL` defaults to Mailpit (`smtp://localhost:1025`), started with Postgres by `npm run db:up`. Its
  web UI and API are on http://localhost:8025. Host ports: `MAIL_SMTP_PORT`, `MAIL_UI_PORT` (bound to 127.0.0.1,
  read from `.env` or the shell like `DB_PORT`). All names are in `.env.example`.
- `/sign-in/check-email` links to the catcher only when `localMailCatcherUrl()` (`mail-config.ts`) returns an
  address: `SMTP_URL` (or its default) on `localhost`, `127.0.0.1` or `::1`, decided by the host and never by
  `NODE_ENV` (the e2e production build also uses the catcher). Address: `MAIL_UI_URL`, else
  `http://localhost:<MAIL_UI_PORT or 8025>`.
- E2E: read mail with `latestLinkFor(email)` and clean up with `deleteMessagesFor(email)` from `e2e/mail.ts`
  (Mailpit API at `MAILPIT_URL`). Use a unique `<uuid>@example.test` per test; never delete all messages.
  `playwright.config.ts` sets `APP_URL` to the e2e server.

## Money

- Store and compute amounts as integers in minor units (cents) together with an ISO 4217 currency code, e.g.
  `{ amountMinor: 10000, currency: "EUR" }`. Postgres: an `integer`/`bigint` column plus a `char(3)` currency.
- Never use floats for money. Parse user input to minor units once at the boundary; format for display only with
  `Intl.NumberFormat` in the active locale.
- Never add or compare amounts of different currencies.
- Every split sums to the expense amount to the cent. Divide in minor units, then hand out the leftover cents one
  each to participants in a fixed, documented order: 100.00 / 3 = 33.34 + 33.33 + 33.33.
- Leftover-cent rule (`docs/product.md`, product decisions): each participant first gets the floor of their exact
  share; the leftover cents (fewer than the participants) go one each to the largest fractional remainders; ties
  go in the order of the participants passed in, which is the group's join order (earliest first, then user id;
  former members after current members). For an even split all remainders tie, so it is pure join order. The rule
  lives only in `splitExpense` (`src/lib/expenses/split.ts`); never round a split anywhere else.
- `src/lib/money.ts` (pure): `parseAmount(input, currency)` turns "12,50" or "12.50" into minor units (at most the
  currency's minor digits from `Intl`, `minorDigits`; 1 to `MAX_AMOUNT_MINOR` = 1e9), `parsePercent("33.33")`
  into basis points (3333). Both return `{ ok, ... }` or an error code and never use floats; `minorDigits`
  and `parseAmount` throw only for a malformed currency code (pass the group's stored code).
- `splitExpense({ amountMinor, mode, participants })` supports `even`, `shares` (whole numbers 1 to 1000),
  `exact` (minor units, must add up to the amount) and `percent` (basis points, must add up to 10000). Invalid
  input returns a typed error (`{ code, ... }`) for the UI to translate. The computed parts are stored with the
  expense, so later membership changes never change an old expense.
- `computeBalances(expenses)` (`src/lib/expenses/balances.ts`, pure): paid minus owed per user, in minor units;
  balances are computed on read, never stored. They always sum to 0 (a seeded random test checks it).
- Every split function gets unit tests asserting the parts sum to the amount, including leftovers and 1 cent.
- Callers put participants in join order with `inJoinOrder(userIds, memberIds)` (split.ts) before splitting.
- One definition each: the amount limit is `MAX_AMOUNT_MINOR` (money.ts) and the modes are `SPLIT_MODES` /
  `SplitMode` (split.ts); `src/db/schema.ts` imports both for its checks.
- Show money with `formatMoney(amountMinor, currency, locale, display?)` (money.ts): it hands
  `Intl.NumberFormat` an exact decimal string; `"code"` shows "USD 100.00" where a symbol would be ambiguous.
  A `spent_on` date is formatted with `timeZone: "UTC"` so no zone shifts the day.
- Conversion between currencies happens only in `convertMinor` (`src/lib/rates/convert.ts`): `BigInt` on the
  decimal rate strings, rounded once, half away from zero. `splitProportional` (split.ts) is the leftover rule
  for weights; `splitExpense` uses it. See Currencies and rates.

## Expenses and splitting

- The form (`src/app/groups/[id]/expenses/expense-form.tsx`, `useActionState`) posts description, amount,
  `spentOn`, `paidBy`, `mode`, `participants` (checkboxes) and one value per participant and mode named
  `valueField(mode, userId)` (`shares.<id>`, `percent.<id>`, `exact.<id>`). All value fields are rendered; CSS
  `:has` on the checked mode radio shows only the chosen mode's fields, so no script is needed.
- `parseExpenseForm(form, { currency, memberIds, formerIds? })` (`expense-form.ts`, pure, unit-tested) checks
  everything, refuses payers and participants outside `memberIds` ∪ `formerIds`, splits in join order and
  returns an `ExpenseWrite` or error codes per field plus the typed values. Actions (`actions.ts`) go through
  `requireMembership(form.get("groupId"))` and pass `listMembers` ids. After an error the form remounts
  (`key` = `attempt` from the state) so radios, checkboxes and the payer select show what was sent.
- Editing (`/groups/[id]/expenses/[expenseId]/edit`, action `updateExpense`) reuses the form: the page fills
  it with `storedFormValues` (stored inputs as plain decimals via `minorToDecimal`) and offers
  `editFormPeople` (current members in join order, then people already on the expense who left, by id); the
  action passes those people as `formerIds`. Deleting has a confirm page (`.../delete`, action
  `deleteExpense`) with one POST button and a back link. Both pages and actions load the expense with
  `getExpense(access, id)` after `requireMembership` and answer 404 when it is null (malformed id, unknown, or
  of another group). Any member may edit or delete any expense of the group.
- Activity entries show who, added/edited/deleted (an ICU `select`), the description and amount snapshot and a
  `<time>` in the active locale; see Activity feed.
- Balances (`src/lib/expenses/balance-queries.ts`, server only): `groupBalances(access, members?)` reads
  `listGroupShares`, runs `computeBalances` and returns `balanceLines` (`balance-lines.ts`, pure): every
  current member in join order, then former members whose balance is not zero, by user id, marked
  `isMember: false`. `myBalance(access)` is the signed-in member's balance for leave checks. The group page's
  Balances section shows each line as "owes X" / "is owed X" / "settled" in the group currency. Nothing
  about balances is stored; never cache or persist them.
- E2E: `addExpense(page, { description, amount })` in `e2e/groups.ts` adds an even split paid by the signed-in
  user from the open group page. Edit and delete links have accessible names "Edit <description>" and
  "Delete <description>". `e2e/expenses.spec.ts` covers adding, editing, deleting, the activity feed and 404s;
  `e2e/balances.spec.ts` covers balances, former members and leaving with a balance.
- Currency: the form has a currency select (`expenseCurrencies(home)`: the ECB list plus a home currency the
  ECB does not publish; default the home currency). `parseExpenseForm` checks and splits in the chosen
  currency (exact parts in it too); the actions then store it through `planConversion` (`conversion.ts`,
  pure): `same` (home currency, `sameCurrency`, no rate), `keep` (edit with unchanged original amount,
  currency and date: the stored rates and converted total, only the split is redone), `unavailable` (a
  currency the ECB does not publish; no lookup) or `lookup` (`findRate`, then `convertWithRates`). No rate →
  `currency: "unavailable"`; a converted total of 0 or above the limit → `amount: "converted_zero"` /
  `"converted_too_large"`; nothing is saved. The edit page shows the original amount and currency.
- The expense list shows the home amount, the original for a foreign expense ("€93.42 (USD 100.00)") and
  "rate of <date>" when `rate_date` is not `spent_on`. The activity feed keeps the home-currency snapshot.
  The group page and the search page render it with `ExpenseList` (`src/app/groups/[id]/expenses/expense-list.tsx`).

## Searching expenses

- `/groups/[id]/expenses` (linked "Search expenses" from the group page) is a GET form: the filters are in the
  URL (`q`, `payer`, `participant`, `from`, `to`, `currency`), so a reload or a shared link shows the same
  result. The form is keyed by the filters so a client-side navigation ("Clear filters") resets its fields.
- `parseExpenseFilters(searchParams, { people })` (`src/lib/expenses/filters.ts`, pure, unit-tested): empty
  parameters are no filter; a repeated one counts by its first value; invalid values are ignored and reported
  per field (`errors`), never a 500. Text: trimmed, at most `DESCRIPTION_MAX`, no control characters,
  matched case-insensitively anywhere in the description (`ilike` with `containsPattern`, which escapes `%`,
  `_` and `\`). Payer and participant: a user id among the current members and people on the group's
  expenses (`filterPeople`, from `listMembers` and `listExpensePeople`). Dates: `YYYY-MM-DD` between
  `FIRST_DATE` and `LAST_DATE`, inclusive on `spent_on`; an end before the start drops both. Currency: an ISO
  4217 code, compared with `original_currency` (the currency as entered); the select offers
  `currencyChoices` (home currency plus those used, `listExpenseCurrencies`).
- `listExpenses(access, filters)` (`queries.ts`) applies them; participant is an `exists` over
  `expense_shares`. Errors show as text under the field (`aria-describedby`, `aria-invalid`).
- E2E: `e2e/search.spec.ts` combines filters, reloads, opens a shared link as another member, checks invalid
  values and 404 for non-members (signed-out visitors go to sign-in like on every page).

## Currencies and rates

- `src/lib/rates/` (pure unless noted): `ECB_CURRENCIES` and `expenseCurrencies` (`ecb-currencies.ts`; no BGN,
  the ECB stopped publishing it in 2026), `parseEcbXml` (`ecb-feed.ts`; rates stay decimal strings),
  `convertMinor` (`convert.ts`), `rateOnOrBefore` (`lookup.ts`, the last earlier rate for weekends and
  holidays), `decideLookup`, `answersFresh` and `fetchSince` (`cache-decision.ts`), the `RateSource`s
  (`source.ts`: the ECB 90-day or full-history file over HTTPS with a timeout, or the file named by
  `ECB_RATES_FILE`) and `findRate({ from, to, date })` (`queries.ts`, server only).
- Conversion rule: `amount × toPerEur / fromPerEur`, scaled by the difference in minor digits, computed with
  `BigInt` and rounded once, half away from zero (`docs/product.md`). Expenses store both per-EUR rates and
  the rate date, so a stored conversion is never recomputed. Home shares split the converted total in
  proportion to the shares in the original currency (`toHomeCurrency`, `splitProportional`), so they add up.
- `findRate` reads the cache; when it lacks a side on the latest day on or before the date, or does not reach
  the date, it fetches (at most once per feed every 10 minutes per process; a request the cache cannot
  answer that finds a fetch running waits for it and decides again), stores every day of the downloaded file
  in one transaction (so earlier dates in it need no second fetch) and reads again.
  Fetch errors are logged and the cache answers if it can. Call it only when both currencies are EUR or in
  `ECB_CURRENCIES` (`planConversion` does).
- Tests never touch the network. E2E sets `ECB_RATES_FILE` to the recorded feed
  `src/lib/rates/fixtures/eurofxref-hist-sample.xml` (2026-11-30 to 2026-12-18) in `playwright.config.ts`;
  use dates in that range. `e2e/currencies.spec.ts` covers conversion, editing, the weekend rate, home
  currency and a currency without a rate.

## Settling up

- `suggestTransfers(balances)` (`src/lib/settle/transfers.ts`, pure) takes a `ReadonlyMap` of user id to
  balance in minor units (the `computeBalances` sign: positive is owed, negative owes) and returns
  `{ from, to, amountMinor }[]`: `from` owes and pays `to`. It throws when a balance is not an integer or the
  balances do not add up to 0. Applying every transfer (from + amount, to − amount) leaves all balances at 0.
- Algorithm: people with a zero balance are dropped. With at most `EXACT_LIMIT` (16) non-zero balances a subset
  search over all 2^n subsets (typed arrays, about 1M steps at 16) finds the largest number k of disjoint groups
  that each add up to 0; each group of m people is settled with m − 1 transfers, so the total n − k is the
  exact minimum. Inside a group, and for everyone above the limit, the largest debtor pays the largest creditor
  the smaller of the two amounts until all are settled.
- Limits: above 16 non-zero balances the fallback is not always minimal, but never needs more than n − 1
  transfers (each transfer settles at least one person). Nobody is ever asked to pay more than they owe.
- Determinism: people are taken in user id order (plain string comparison), ties between equal amounts go to
  the smaller user id and the list is sorted by `from`, then `to`. The order of the map never matters.
- Tests (`transfers.test.ts`): hand-made cases (chain, independent pairs, a case where plain greedy needs one
  more, ties, fallback, errors) and a seeded random test of 600 groups of 1–20 people checking that every
  balance reaches 0, the n − 1 bound and, up to 8 people, a brute-force minimum.
- Where they show: the group page's "Settle up" section (after Balances) lists `settleSuggestions(lines)`
  (`src/lib/settle/suggestions.ts`, pure): the engine run over the balance lines (current members plus former
  members with a balance), each as "A pays B 12.50" with emails and `formatMoney` in the group currency; a
  former member is written "<email> (former member)". No suggestions: "Everyone is settled." Suggestions are
  computed on read like balances (`groupSuggestions(access)` in `queries.ts`), never stored.
- Mark as paid: each suggestion links ("Mark as paid: <transfer>") to the confirm page
  `/groups/[id]/settle?from=&to=&amount=` (amount in minor units, `settlePath`), one POST button and a back
  link. The page and `markTransferPaid` (`actions.ts`) go through `requireMembership`, compute the suggestions
  again and accept only a transfer that is still suggested exactly (same payer, receiver and amount,
  `findSuggestion`); otherwise they record nothing and go back to `/groups/[id]?notice=stale`, where the page
  says the suggestion changed (`role="alert"`). The payment is the full amount, dated today (`todayIso`), with
  no note, and lands in the payments list and the activity feed like any other. The confirm button
  (`confirm-button.tsx`, `useFormStatus`) is disabled while the form is sent.
- No double recording: the action calls `recordSuggestedTransfer` (`queries.ts`), which computes the
  suggestions and inserts the payment (`insertPayment`) in `withGroupLock` (see Leaving and removal; the lock is
  `pg_advisory_xact_lock(3, hashtext(groupId))`, the sign-in limit uses keys 1 and 2). The balance queries take an
  optional executor (`DbExecutor` from `src/db/client.ts`) for that. A check-then-write rule anywhere else
  follows the same pattern: lock, re-read with the same `tx`, write.
- Too large: balances are not capped, so a suggestion may exceed `MAX_AMOUNT_MINOR`. `canMarkPaid` hides its
  "Mark as paid" link (a hint says to record it by hand in several payments); the confirm page and the action
  record nothing and go back with `?notice=too-large`.
- E2E: `e2e/settle.spec.ts` covers marking as paid by keyboard, leaving after settling, a stale suggestion, two
  confirmations sent at once (one payment), a transfer too large to mark, a removed member with a balance
  (former in suggestions and payment form until settled) and non-members (404).

## Activity feed

- One feed of `expense_activity`, `payment_activity` and `membership_activity`, newest first, ties at the
  same time by id descending (`compareFeed`). `/groups/[id]/activity` shows 20 entries a page; the group page
  shows the latest 10 (`ActivityList`, `src/app/groups/[id]/activity/activity-list.tsx`) and links "All
  activity".
- Paging is a keyset cursor in the URL, `?before=<microseconds>_<id>` (`formatCursor`, `parseCursor` in
  `src/lib/activity/feed.ts`, pure). Times are carried in microseconds as decimal strings and compared with
  `BigInt`, because Postgres keeps microseconds and a `Date` only milliseconds. A malformed cursor shows the
  newest page. "Older" appears only when more entries exist; "Newest" returns to the first page.
- `activityPage(access, { before, limit })` (`src/lib/activity/queries.ts`, server only) reads `limit + 1`
  rows from each table after the cursor (`(created_at, id) < (cursor)`), and `feedPage` merges them and
  takes the page; the extra row tells whether an older page exists. Never page with an offset.
- E2E: `e2e/activity.spec.ts` sees every entry kind (joined, left, removed, invite revoked, expense, payment),
  pages through 25 entries and checks 404 for non-members.

## CSV export

- `GET /groups/[id]/export.csv` (`src/app/groups/[id]/export.csv/route.ts`): answers 404 for signed-out
  visitors (a download has no page to return to after sign-in) and, through `requireMembership`, for
  non-members. `text/csv; charset=utf-8`, a UTF-8 byte order mark (spreadsheets then read accents right),
  `Content-Disposition` from `csvAttachment(group.name)` (ASCII `filename` plus UTF-8 `filename*`),
  `cache-control: no-store`. The group page links it with a plain `<a download>`, not `Link`.
- Rows: `groupCsvRows(expenses, payments)` (`src/lib/export/group-rows.ts`, pure): a fixed English header
  (`type, date, description, paid by, paid to, participants, original amount, original currency, amount,
home currency, rate date`), then one row per expense and payment, oldest date first, then by when recorded.
  Amounts are `minorToDecimal` with the currency's minor digits (`1234.50`, JPY `1500`); participants are
  emails joined with `; ` in share order (`listParticipantEmails` in `src/lib/expenses/queries.ts`); a
  payment's note is its description. People are shown by email; deleted accounts as "Deleted member".
- Every CSV cell goes through `csvCell` (`src/lib/export/csv.ts`): a value starting with `=`, `+`, `-`, `@`,
  tab or CR gets a leading `'` (formula injection), then a field with `,` `"` CR or LF is quoted with quotes
  doubled; `toCsv` ends every line with CRLF (RFC 4180). Never write CSV by hand elsewhere.
- E2E: `e2e/csv-export.spec.ts` downloads the file and checks 404 for outsiders and signed-out visitors.

## Privacy page

- `/privacy` (`src/app/privacy/page.tsx`, texts in the `Privacy` messages) is open to everyone. It lists what
  is stored, why, for how long (the real cleanup rules in `src/lib/auth/`), export and deletion at `/account`,
  the local mail catcher and the ECB rates. A change to what is stored or how long it is kept updates it too.
- `SiteFooter` (`src/components/site-footer.tsx`, in the root layout) links it on every page; the sign-in page
  links it under the form. `e2e/privacy.spec.ts` covers both, signed out, signed in, on the 404 page and in German.

## Account and data export

- `/account` (`src/app/account/page.tsx`, `requireUser("/account")`) is linked from the header's account menu ("Account") and
  offers "Export my data": a plain `<a download>` to `GET /account/export` (`route.ts`), which answers 404
  signed out and otherwise a JSON attachment (`sharexp-data-<date>.json`, `cache-control: no-store`).
- `buildDataExport` (`src/lib/account/export.ts`, pure, unit-tested) shapes the file: `formatVersion: 1`,
  `exportedAt`, `account`, `groups` (current and former, membership status `member` / `left` / `removed` /
  `former` from `group_members` and `membership_activity`), `expenses` (paid by me or with my share, with
  `myShareMinor` and the conversion fields), `payments` (sent or received) and `activity` (expense, payment and
  membership entries whose actor is me). Other people appear only as `{ userId, deletedMember }`, never by
  email; the only email in the file is the account's. `exportUserData` (`export-queries.ts`, server only)
  reads all rows in one read-only repeatable-read transaction.
- The format is documented in `docs/data-export.md`; a change to `export.ts` changes that file too, and a
  field removed or changed in meaning bumps `EXPORT_FORMAT_VERSION`.
- E2E: `e2e/account-export.spec.ts` downloads the file, checks that no other email is in it and that a group I
  was removed from is included.

## Deleting an account and showing users

- `users.email` is null for a deleted account (`deleted_at` set; a check keeps the two in step). The row stays
  because expenses, shares, payments and activity refer to it. Every query that reads `users.email` types it
  `UserEmail` (`string | null`, `src/lib/users/display.ts`).
- Show a user only through `displayUser(email, label)` (pure) or `getUserLabel()` (`display-server.ts`, the
  "Deleted member" / "Gelöschtes Mitglied" label from the `Users` messages): member lists, expenses, payments,
  balances, settle up, the feed, search filters and the expense and payment forms. A deleted account is never
  written "(former member)". The CSV export uses the English `CSV_DELETED_MEMBER`, like its header; the JSON
  export sets `deletedMember: true`.
- `/account/delete` (`src/app/account/delete/page.tsx`) is the confirm page; `deleteMyAccount`
  (`src/lib/account/actions.ts`) runs `deleteAccount` (`delete-queries.ts`): one transaction under the
  lock of each group (`lockGroup`), refused while `canDeleteAccount` (`delete.ts`, pure) finds a balance other than zero in
  any current or former group (`accountGroupBalances`). It passes each created group to `nextCreator` (earliest
  joined remaining member, ties by user id; none left: the group stays without members), ends the memberships
  (`left` entries), deletes sessions, sign-in tokens and sign-in requests of the email, and clears the email.
  `getCurrentUser` ignores rows without an email; signing in with the old address creates a new account.
- E2E: `e2e/account-delete.spec.ts` (refusal with a balance, creator handover, "Deleted member" on the group
  page, search filter, CSV and in German, unchanged balances, signing in again).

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
- `e2e/wcag.spec.ts` (one test per language and theme) runs axe (`@axe-core/playwright`, tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) on
  every page in EN and DE, light and dark, and expects zero violations. A new page goes into its path list.
  Fix contrast through the tokens in `src/app/globals.css`, never in `src/components/ui/`; do not disable rules.

## Playwright

- Specs in `e2e/*.spec.ts`, Chromium only. `npm run test:e2e` runs a production build on `E2E_PORT` (default 3947) but does not start Postgres or Mailpit: run `npm run db:up` and `npm run db:migrate` first. That build does not read
  `.env.development*` while `db:migrate` does, so a custom `DATABASE_URL` belongs in `.env.local` or `.env`.
- CI runs the specs in 3 parallel shards (`npm run test:e2e -- --shard=<i>/3`), each with its own database, mail
  catcher and build, so a test never relies on data from another test. Shards take the files in alphabetical order
  by number of tests; keep slow tests spread out.
- Locate by role and accessible name (`getByRole("button", { name: "Dark mode" })`), then by text; CSS selectors
  or test ids only when nothing else works. Use web-first `expect(...)` assertions, never fixed waits.
- Wait for hydration before clicking client controls (the smoke spec waits for `aria-pressed`).
- Drive key flows by keyboard at least once (Tab, Enter, Space) and assert focus.
- `colorScheme: "light"` is pinned in `playwright.config.ts`; tests must not depend on the OS theme.

## Done

`npm run check` passes; when UI, routes or the database changed, `npm run test:e2e` passes too.
