# sharexp: product request

Shared expenses for groups: trips, flatmates, couples. People record who paid what, the app splits it,
keeps running balances, and suggests how to settle up with as few transfers as possible.

This file says what to build and in which order.

## Principles

- **Money is exact.** Amounts are integer minor units (cents) with their currency; never floating point.
  Every split adds up to the original amount to the cent; leftover cents go to participants in a fixed,
  documented order, so the same input always gives the same result.
- **Balances are derived, never stored as truth.** They come from expenses and payments, so they cannot drift.
- **Group privacy.** Only members see a group, its expenses and its members.
- **Accessible and bilingual.** Every screen works by keyboard and screen reader (WCAG AA) and in English and German.

## Milestones

Each milestone ends with a working app that can be run locally with one command and is checked end to end.

### M0: Foundation

- Documented conventions for this stack (Next.js + Postgres + Playwright): how the repo builds, tests,
  migrates, structures code and handles money.
- Project skeleton: Next.js app, Postgres via Docker Compose, a migration tool, unit tests, Playwright,
  lint, type check, one command to start everything, and a CI workflow.
- English and German switchable from the start; light and dark mode.

### M1: Accounts and groups

- Sign in with an email magic link (a local mail catcher in development).
- Create a group with a name and a home currency; invite people by link; accept an invite; leave a group;
  the creator can remove members.
- Only members can see a group.

### M2: Expenses and splitting

- Add, edit and delete an expense: description, amount, currency, date, who paid, who shares it.
- Splits: evenly, by shares (e.g. 2:1:1), by exact amounts (must add up), by percentage.
- Rounding to the cent with the fixed leftover rule (see Product decisions); e.g. 100.00 split three ways is 33.34 + 33.33 + 33.33.
- The group's expense list and each member's balance.

### M3: Settling up

- Record a payment between two members.
- Simplify debts: the smallest set of transfers that settles every balance, shown as "A pays B 12.50".
- Mark a suggested transfer as paid.

### M4: Several currencies

- Expenses in any currency; converted to the group's home currency at the expense date's rate from the
  European Central Bank, stored with the rate used, so history never changes.
- Rates are fetched and cached; a missing rate (weekend, holiday) uses the last earlier one, and the app says so.

### M5: Privacy and polish

- Export my data (JSON); delete my account (expenses stay, my name is anonymised); a privacy page.
- Activity feed per group; search and filter expenses; CSV export of a group.
- Accessibility pass (WCAG AA checks in the end-to-end tests).

### Later (not planned yet)

Recurring expenses, bank CSV import, receipts, reminders, statistics.

## Product decisions

Decided by the owner (2026-12-19):

- **Leaving with a balance:** blocked. A member whose balance is not zero sees what they owe or are owed
  and must settle up before leaving.
- **Removing a member with a balance:** allowed. Their balance stays in the group's balances, marked as a
  former member, until it is settled.
- **Leftover cents:** each participant first gets their exact share rounded down to the cent. The cents
  left over go one each to the participants with the largest remainder; equal remainders go in the order
  members joined the group, earliest first, then by user id; people who are no longer members come after
  current members (by user id). An even split therefore gives the extra cents to the earliest
  members: 100.00 among three is 33.34 + 33.33 + 33.33. The split is stored with the expense, so it does
  not change when members join or leave later.
- **Currency conversion rounding:** an expense in another currency is converted into the group's home
  currency with the two ECB rates per euro of the expense date (or the last earlier day with rates), exactly,
  and rounded once to the home currency's minor unit, half away from zero (92.465 → 92.47). The rates and the
  converted amount are stored with the expense and never recomputed unless its amount, currency or date
  changes. The shares in the home currency split the converted amount in proportion to the shares as entered,
  with the leftover-cent rule below.
- **Removed members:** removal ends all access to the group, history included. They can still export
  their own data.
- **Editing expenses:** any member may edit or delete any expense; every change appears in the group's
  activity feed with who made it and when.
- **Members are shown by email:** there are no profiles; group pages list each member's email address.
- **The group creator cannot leave:** the page says so; the group keeps its creator.
- **Invite links:** any member sees the group's invite link and can copy and share it. Only the creator
  can revoke it; revoking makes a new link and the old one stops working. A link works for 7 days; after that it is
  "not valid", and the next member who opens the group page gets a new one. Removing a member
  replaces the link too, so they can rejoin only if someone gives them the new one; people who have not joined yet
  need it as well. Leaving a group or deleting an account keeps the link.
- **Deleting an account with a balance:** refused while the balance in a group the user is a member of is not
  zero, as for leaving: the delete page lists those groups and amounts; settle up first. A balance in a group they
  are no longer a member of does not block it (decided 2026-12-23): it stays in the group under "Deleted member",
  where the remaining members can settle it. The delete page names those groups and amounts before confirming and
  says that the user cannot follow them up in the app afterwards.
- **The group creator deletes their account:** allowed. For each group they created, the creator role passes
  to the remaining member who joined earliest (ties by user id). A group with no other member stays, with no
  members. A deleted account is shown as "Deleted member" ("Gelöschtes Mitglied") everywhere; its expenses,
  payments and activity stay, so no one's balance changes. Signing in again with the same address creates a
  new, empty account.
