# feat: seats left, handed to a view

Tracking: #143, which is #82's item 4. Order: sharedapp (this), then MulmoServer (the pages follow
the counters and send the values), then MulmoTerminal (the preview does the same).

## Decided (on #143)

- **Follow the counter.** The host subscribes to `apps/{aid}/counters/{cid}` and re-sends the state
  whenever it moves.
- **Seats left**, `max(0, capacity - count)`, never the raw count.
- **Every audience**: public, member and participant. The counter is world-readable.

## The projection

A view's host had no capacity to subtract from: `capacity` reached only the app document, which
pages cannot read, and the public form MulmoTerminal writes. So publish carries
`capacity: { <cid>: <seats> }` onto the document each audience already reads:

- `config/public`: the collections a visitor reads (`public.read`) or submits to (`public.submit`).
- each tier's `live:config`: the collections that tier's pages and briefs reach (the `cids` it
  already scopes `submit` to).

Absent when none, so an app without `capacity` publishes the documents it did before. An added key
does not move `APP_PROTOCOL` (`appProtocol.ts`).

## The wire

- `ViewParentPorts.seats` is an optional getter answering `{ <cid>: <seats left> }` or `undefined`.
- The state message carries `seats` beside `collections`, and only when the getter answered.
- The bootstrap hands it to `onState` as a third argument, `{}` when the message carried none.
- A collection with no entry is UNKNOWN: no capacity, a counter nobody could read, or a host that
  does not say. A page draws it as neither full nor open. `0` is full.

## The host's reading (`view/seats.ts`, on the `./view` subpath)

- `readCapacities(doc.capacity)` keeps positive whole numbers only.
- `seatsOf(capacities, counters)` keeps a collection only when its counter was read and holds a
  non-negative whole `count`. A counter past its capacity reads as `0`, not negative.
