# feat: `collections.*.capacity` — a ceiling on how many rows a collection ever takes (#82)

## Decision (recorded on #82)

- **Up only.** A delete does not give its seat back. `capacity` caps how many rows were *ever*
  created. Only the owner resets the counter to reopen seats, because a counter that clients could
  lower would let anyone signed in decrement it and exceed the ceiling by the same amount again.
- **Order: the reader goes first.** MulmoServer ships the rules and the page's counted write
  (`plans/feat-collection-capacity.md` there). This PR merges only after those rules are
  deployed, so the gate never accepts a declaration the rules do not enforce.

## Here

- `publishManifest.ts`: `capacity: z.number().int().positive().optional()` on a collection. It
  reaches `apps/{aid}.collections[cid].capacity` unchanged, because collections are published as
  authored.
- `declarationKeys.ts`: `collections.*.capacity` is `rules`.
- `aclMatrix.ts`: every create cites `collections.*.capacity` (`capacityOk`).
- `publishProject.ts`:
  - `appCountersPath(aid)`
  - `initialCounters(app)`: `{ cid, doc: { count: 0 } }` per `capacity` collection, to be
    created **only if absent**. A republish that reset a counter would hand out every seat again.
    A missing counter closes the collection; it does not open it.

## Not here

- MulmoTerminal:
  - publish creates the counters if they are absent. Neither unpublish nor removing `capacity`
    deletes one. Unpublish closes the public block, `config/*` and the URL name while the roster
    keeps writing, and a counter recreated at zero by the next publish would hand every seat out
    again. A kept counter stays world-readable, and it is used again if `capacity` comes back.
    Seats reopen only by the owner: a reset, or deleting the counter and publishing again.
  - its own create path steps the counter
  - `config/public` `form[cid].capacity`, so the page knows to use the counted write
- `APP_PROTOCOL` does not move. An older reader that ignores `capacity` sends the plain create, and
  the rules refuse it: closed and visible, not silently wrong. This is listed for review in the PR.
