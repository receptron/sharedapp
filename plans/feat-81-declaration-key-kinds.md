# feat: classify every app.json key by what enforces it (#81, proposal B only)

`src/declarationKeys.ts` gives each authored key one of four kinds — `rules`, `drawn`,
`pageEnforced`, `notPermission` — and `test/test_declarationKeys.ts` walks `AuthoredAppZ` so a key
added without a kind, or a kind left for a deleted key, fails CI. The non-`rules` keys are pinned
by kind, so a reclassification shows up as a diff.

Scope: internal only — not re-exported, no projection or check changes, no document changes.
Proposal A (`aclMatrix`) and C (report output) of #81 stay open; this is the table they would read.

Decisions taken from the issue's open list:
- Four kinds: the issue's three for keys the rules do not read, plus `rules`.
- Granularity: key names, walked into the containers where siblings differ
  (`collections.*`, `public`, `public.view`, `public.submit.*`, `public.submit.*.window`,
  `views[]`, `agents[]`); other objects (`mail`, `refIn`, `members`, `theme`, `shareCard`) are one
  entry each.

Ground truth: MulmoServer `firestore.rules` on `origin/main`. A key is `rules` when a non-comment
rule line reads it under its published name. To re-check:
`git -C ../mulmoserver show origin/main:firestore.rules | grep -v '^\s*//' | grep -w <key>`.
Judgement calls (no rule reads the key; the effect is by document placement): `forkable`,
`views[].audience` and `agents[].audience` are `rules`. The rest of `agents[]` is `notPermission`:
a brief grants nothing, but its audience still decides which rule-guarded document carries it.
