# Data export format

Signed in, the account page (`/account`) has "Export my data". It downloads `GET /account/export`: a JSON file
named `sharexp-data-<YYYY-MM-DD>.json` (`application/json; charset=utf-8`, never cached). Signed-out requests get
a 404. The file is built by `buildDataExport` (`src/lib/account/export.ts`) from rows read in one read-only
transaction (`exportUserData`, `src/lib/account/export-queries.ts`).

## Rules

- Your own email appears once, in `account.email`. Every other person, and you outside `account`, is a
  `PersonRef`: `{ "userId": "<uuid>", "deletedMember": false }`. No other person's email is ever in the file.
  `deletedMember` is `true` for an account that was deleted.
- Times (`createdAt`, `updatedAt`, `exportedAt`, `joinedAt`, `endedAt`) are ISO 8601 in UTC. Dates of expenses
  and payments (`date`, `rateDate`) are `YYYY-MM-DD`.
- Amounts are integers in minor units of their currency (`1234.50 EUR` is `123450`; JPY has no minor unit).
  Exchange rates are the decimal strings the European Central Bank published, units per 1 EUR.
- Lists are sorted oldest first (groups by creation, expenses and payments by date, activity by time), ties by id.
- Free text (group names, descriptions, notes) is exported as entered; other members may have written it.

## Top level

| Field           | Type   | Meaning                                                       |
| --------------- | ------ | ------------------------------------------------------------- |
| `formatVersion` | `1`    | Changes only when a field is removed or changes meaning.      |
| `exportedAt`    | string | When the file was made.                                       |
| `account`       | object | `id`, `email`, `createdAt` of your account.                   |
| `groups`        | array  | Every group you are or were part of (see below).              |
| `expenses`      | array  | Expenses you paid or have a share in, in any of those groups. |
| `payments`      | array  | Payments you made or received.                                |
| `activity`      | array  | Activity entries you caused: expense, payment and membership. |

## `groups[]`

A group is included when you are a member, when the membership history names you (you joined, left, revoked an
invite or were removed), or when an expense, payment or activity entry of yours belongs to it. Groups you left
or were removed from are included.

- `id`, `name`, `currency` (the home currency, ISO 4217), `createdAt`, `createdBy` (`PersonRef`).
- `membership.status`: `member` (you are in it now), `left` (you left), `removed` (the creator removed you), or
  `former` (you are not in it and no leave or removal was recorded; history before membership activity was kept
  only has joins).
- `membership.joinedAt`: when your current membership started, `null` if you are not a member.
- `membership.endedAt`: when you left or were removed (`left` and `removed` only), otherwise `null`.

## `expenses[]`

- `id`, `groupId`, `description`, `date`, `splitMode` (`even`, `shares`, `percent`, `exact`), `createdAt`,
  `updatedAt`.
- `amountMinor` and `currency`: the amount in the group's home currency, which balances use.
- `originalAmountMinor` and `originalCurrency`: the amount as entered. For a foreign-currency expense,
  `rateDate`, `fromPerEur` (original currency per EUR) and `toPerEur` (home currency per EUR) are the ECB rates
  used; for a home-currency expense both rates are `"1"` and `rateDate` is `date`.
- `paidBy` (`PersonRef`) and `paidByMe` (boolean).
- `myShareMinor`: your part in the home currency, or `null` if you paid but have no share.

Other participants' shares are not included.

## `payments[]`

- `id`, `groupId`, `date`, `from` and `to` (`PersonRef`), `direction` (`sent` or `received`), `amountMinor`,
  `currency` (the group's), `note` (or `null`), `createdAt`, `updatedAt`.

## `activity[]`

Every entry has `type`, `id`, `groupId`, `kind` and `createdAt`. Only what you did is included; for example a
payment someone else recorded, or your removal by the creator, is not.

- `type: "expense"`: `kind` `added`, `edited` or `deleted`; `expenseId` (`null` once deleted) and the snapshot
  `description`, `amountMinor`, `currency` at that moment.
- `type: "payment"`: `kind` `added`, `edited` or `deleted`; `paymentId` (`null` once deleted), `from`, `to`
  (`PersonRef`) and the snapshot `amountMinor`, `currency`.
- `type: "membership"`: `kind` `joined` (you created or joined the group), `left`, `removed` (you removed
  `subject`) or `invite_revoked`; `subject` is a `PersonRef` for `removed`, otherwise `null`.

## Example

```json
{
  "formatVersion": 1,
  "exportedAt": "2026-12-19T10:00:00.000Z",
  "account": {
    "id": "4f6c…",
    "email": "you@example.com",
    "createdAt": "2026-11-01T08:00:00.000Z"
  },
  "groups": [
    {
      "id": "9a1e…",
      "name": "Lisbon trip",
      "currency": "EUR",
      "createdAt": "2026-11-02T09:00:00.000Z",
      "createdBy": { "userId": "4f6c…", "deletedMember": false },
      "membership": { "status": "member", "joinedAt": "2026-11-02T09:00:00.000Z", "endedAt": null }
    }
  ],
  "expenses": [
    {
      "id": "c03d…",
      "groupId": "9a1e…",
      "description": "Dinner",
      "date": "2026-12-05",
      "amountMinor": 9342,
      "currency": "EUR",
      "originalAmountMinor": 10000,
      "originalCurrency": "USD",
      "rateDate": "2026-12-05",
      "fromPerEur": "1.0704",
      "toPerEur": "1",
      "splitMode": "even",
      "paidBy": { "userId": "77b2…", "deletedMember": false },
      "paidByMe": false,
      "myShareMinor": 4671,
      "createdAt": "2026-12-05T20:00:00.000Z",
      "updatedAt": "2026-12-05T20:00:00.000Z"
    }
  ],
  "payments": [],
  "activity": [
    {
      "type": "membership",
      "id": "e81f…",
      "groupId": "9a1e…",
      "kind": "joined",
      "createdAt": "2026-11-02T09:00:00.000Z",
      "subject": null
    }
  ]
}
```
