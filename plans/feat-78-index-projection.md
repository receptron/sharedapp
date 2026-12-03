# feat: `index` — a lighter copy of a collection (declaration, gate, projection)

Tracking: #78, proposal 1 only. `view.page()` comes later. The rules that keep the copy in step are
merged in receptron/mulmoserver#369.

## Decided (on #78)

- Proposal 1 only for now.
- The RULES keep the copy in step, as with `mirror`. A write to the source must leave a matching
  copy in the same commit, a delete takes the copy with it, and the copy cannot be written any
  other way.

## Declaration

- `collections[src].index = { collection, fields }`, answered by `collections[idx].indexOf = src`.
- Published as written. The app document carries `collections` unchanged, so the rules read
  exactly what the author wrote.

## What publish refuses (`collectionIndex.ts`)

- A half that is not answered, a self index, a collection that is not shared, a copy of a copy.
- Any other key on the copy, and a `public.submit` into it. The rules route the copy around every
  ordinary write path, so none of those could take effect.
- **A copy read more widely than its source.** A visitor or participant who may read the copy
  must be able to read every row of the source, and a member whose role reaches the copy must
  reach the source. The rules judge each collection's reads on its own and cannot see this.
- A capped copy (a view `limit`) whose fields do not carry the source's `stampField`. The cap orders
  by it, and Firestore leaves a row without the ordered field out of the query.

## Projection and the article view

- `limitFor` orders a capped copy by the source's stamp (`orderFieldOf`).
- An `article` view may list the INDEX instead of the articles. The article page already fetches
  an article outside the window by id. The listing's byte cost then counts only the drawn fields
  the copy carries, and the refusal for a listing read straight off the articles now names
  `index` as the way out.
- `aclMatrix` reads the copy as the rules do: its cells are the source's, re-based on the pair,
  plus backfill by the source's writers. Every source write is held to `index`.

## Not here

- `index` on the page's write intents (submit / correct / move / withdraw): the next PR, in the same
  release. Then MulmoServer's page writes the pair, and MulmoTerminal's write paths and publish
  backfill come last. Nothing declares `index` until then, because MulmoTerminal is the
  publisher.
- Index fields are not checked against the source's schema. A misspelled field is simply absent
  from both, which the rules accept, and the listing draws nothing for it.
