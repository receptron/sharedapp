# feat: `view.page()` — the next rows of an index past a view's window

Tracking: #142, which is #78's proposal 2. Order: sharedapp (this), then MulmoServer (the public and
member pages answer it), then MulmoTerminal (the preview answers it).

## Decided (on #142)

- **Cursor:** the timestamp field plus the document id, so rows with the same timestamp still have
  one order.
- **Index views only:** a collection kept as a copy of another (`indexOf`) and capped by the view's
  `limit`.
- **Page size:** the view's own `limit`. The byte budget checked at publish is unchanged.

## How the cursor is carried

In the rows a view is handed, the timestamp field is a Firestore Timestamp rather than a string, so a
page cannot send it back faithfully. The page sends the **id** of the last row it holds. The host
reads that document and continues with `startAfter(snapshot)`, which orders by the timestamp field
and then by the document id: the order the decision asked for, with the timestamp never crossing
the frame.

## The wire

- `page` asks for `{ cid, after? }`. `pageResult` answers `{ known, rows, more }`.
- `known: false` means nobody looked: no `page` port, a refused ask, or a read that failed. A page
  must not draw it as the end of the index. `more: false` with `known: true` is the end.
- A cid outside `ViewSubmitConfig.paged` is refused and answered as a page, and the host is not
  asked. So is an `after` that is not a document id (`/`, `.`, `..`, a `__…__` id, or longer than
  Firestore allows).
- The answer goes to the channel the ask arrived on, so a page that replaced the asking one is never
  handed its rows.

## The projection

`limit` gains `paged: true` when the capped collection is an index (`indexSourceOf`). This is the
same `ViewCap` on the public page's `limit` map and on a tier view's collections. A reader that does
not know the key offers no paging. Following `appProtocol.ts`, an added key does not move
`APP_PROTOCOL`.

`pagedCidsOf(view)` reads either published shape and returns the cids a host puts in
`ViewSubmitConfig.paged`.

## The page

`__MC_APP_VIEW.page(cid, after?)` resolves to `{ known, rows, more }`. With no cursor it sends no
`after` key at all, rather than `after: undefined`.
