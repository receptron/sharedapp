# feat: aclMatrix — who can do what, from the declaration (#81, proposal A)

`aclMatrix(app)` returns every collection × every reader (`visitor`, `participant`, `assignee`,
`viewer`, `editor`, `owner`) with `read` / `create` / `update` / `delete` grants. Each grant names
the rows it reaches (`all`, `published`, `gated`, `own`, `submit`), the keys that open it, and the
keys that narrow it. Also `rewriters` (app-wide owners, who rewrite the table by republishing),
`exposedFields` (a read is a whole row) and `pageOnly` (declared keys the rules never read, with
their kind from `declarationKeys.ts`).

It mirrors MulmoServer `firestore.rules` (`readWith`, `createWith` / `submitCreate`, `updateWith`,
`deleteWith`) on `origin/main`. It grants nothing; the rules stay the authority.

Decisions on #81's open list (the user chose the recommended defaults):
- Columns are roles, not audiences.
- API only. Text / HTML output (proposal C) is left for later.
- Enforcement is carried by construction: every basis and condition key is a `rules`-kind key
  (tested), and non-rules keys go to `pageOnly`.
- Read-field granularity comes from `createFields`. The schema is not read, to keep the input
  `app` only.
- `rewriters` is a field of the result, above the rows.

Known limits: a per-cid role (`{bookings: "editor"}`) is the column for that cid, so a member's
row in the matrix is per collection; `mirrorRepair` is reported as `all` rows with basis
`mirrorOf`, though only `state` may move. Not verified against the rules emulator; MulmoServer's
`test/rules/rules_publish.ts` is where that round trip would live.
