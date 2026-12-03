/** The names on the wire between the public page and a sandboxed view.
 *
 *  Their own module because both ends need them and neither should pull the
 *  other in: the srcdoc builder is a string function with no Vue and no
 *  Firestore, and the bridge is the opposite.
 *
 *  The view never types these — it calls the helpers the bootstrap defines —
 *  but the tests do, and so does anybody reading a captured message. */
export const VIEW_MESSAGE = {
  ready: "mc-public-view:ready",
  /** The parent handing over the private channel everything else travels on.
   *  Carries a `MessagePort` and no data. */
  channel: "mc-public-view:channel",
  state: "mc-public-view:state",
  submit: "mc-public-view:submit",
  /** A member's or a participant's view asking to CHANGE an existing record —
   *  approve this booking, hand it to somebody else, cancel my own.
   *
   *  Under the same `mc-public-view:` prefix as the rest, which by now names
   *  nobody: the prefix is what the first published pages were built against
   *  and the wire keeps it, exactly as `__MC_PUBLIC_VIEW` survives beside
   *  `__MC_APP_VIEW`. A new prefix here would answer an intent with a
   *  differently-named result, for a distinction only this file can see. */
  intent: "mc-public-view:intent",
  /** A view asking whether THIS VISITOR already has one particular row — the
   *  question a page cannot answer for itself.
   *
   *  Separate from `state` because the answer depends on something only the
   *  page knows: the key. A composite id is `uid + "_" + <field>`, and the rules
   *  grant a submitter the document they can NAME, not a range of them — so the
   *  parent can look this up the moment it is told which one, and cannot list
   *  them ahead of time. See `BridgePorts.lookup`.
   *
   *  It asks about the visitor's OWN row and nothing else: the id is built from
   *  their uid by the parent, so a page passing somebody else's key learns
   *  nothing about anybody else. */
  lookup: "mc-public-view:lookup",
  /** A view asking the host to OPEN one article — `/a/{slug}/{id}`.
   *
   *  The one thing a sandboxed page cannot do for itself. The frame is
   *  `sandbox="allow-scripts"` with no `allow-top-navigation` and no
   *  `allow-popups`, so an `<a href>` out of it is inert; and since the app owns
   *  its index again, a magazine's front page is nothing but links to articles.
   *
   *  IT CARRIES NO URL. The page names a collection and a record; the host holds
   *  the slug and builds the address. So a page cannot send a visitor anywhere
   *  except into an article of the app they are already reading — a property of
   *  the shape rather than of a check. */
  open: "mc-public-view:open",
  /** A view asking for the NEXT rows of an index past the window it was handed — the rows a
   *  `limit` left out.
   *
   *  It names a collection and, optionally, the id of the last row it already has. The host builds
   *  the query: the order, the page size and the collection all come from the declaration, so a page
   *  can ask for "more" and nothing else. Only an index — a collection the rules keep as a copy of
   *  another (`indexOf`) — may be paged: its rows are small by construction, which is what makes a
   *  "more" that a reader pays for affordable at all. */
  page: "mc-public-view:page",
  /** The answer to a `submit` OR an `intent` — one name, because the view
   *  settles both from the same map keyed by `requestId`. */
  result: "mc-public-view:submitResult",
  /** The answer to a `lookup`. Its own name because its payload is a different
   *  question — `{ known, found, record }` rather than `{ ok, error }` — and a
   *  page that got one where it expected the other would read "not found" as
   *  "refused". */
  lookupResult: "mc-public-view:lookupResult",
  /** The answer to an `open`. Its own name for `lookupResult`'s reason: it says
   *  `{ opened }`, and a page told `{ ok: false }` instead would report a refusal
   *  where the honest answer is "this host does not navigate". */
  openResult: "mc-public-view:openResult",
  /** The answer to a `page`. Its own name for `lookupResult`'s reason: `{ known, rows, more }` says
   *  "nobody looked" with `known: false`, and a page reading `{ ok: false }` instead would draw an
   *  empty list as the end of the index. */
  pageResult: "mc-public-view:pageResult",
  /** The frame reporting something about ITSELF that the browser would
   *  otherwise swallow: an uncaught error, a rejected promise nobody handled,
   *  a modal the sandbox ignores.
   *
   *  It travels on the WINDOW rather than the private channel, and that is the
   *  whole point. The worst of these happen before `ready` — a script that
   *  throws while the document is being parsed never calls it — so a notice
   *  that waited for the port would be lost in exactly the case an author most
   *  needs it. Nothing of the app's travels with it: it is page to parent, one
   *  way, carrying only a fixed code and a short string. */
  notice: "mc-public-view:notice",
} as const;

/** The field a `submit` (or an `intent`) carries when a CLICK caused it.
 *
 *  `true` means the page called `submit()` while a TRUSTED `click` was still
 *  being dispatched — during it, or in a microtask of it. Everything else is
 *  `false`: a timer, an animation frame, `onState`, a promise that settled in a
 *  later turn, a click the page dispatched itself.
 *
 *  A CHECKBOX'S `change` IS `false`, and knowing that is the difference between
 *  reading a preview and misreading one: activation behaviour runs after the
 *  click's dispatch, so a save-on-toggle control is not marked and a host gating
 *  writes on this writes nothing for it. `change` cannot be admitted —
 *  `element.click()` from script produces a TRUSTED one — and the failure is at
 *  least on the side that writes nothing. See `gestureScript` in `srcdoc.ts`.
 *
 *  It exists because CAUSATION CANNOT BE MEASURED FROM OUTSIDE. A host that
 *  presses a button and then counts submissions learns only that one turned up
 *  while it was pressing, and a page may submit on a timer, on load, or from a
 *  promise settling. Four attempts to draw that line from elapsed time were
 *  defeated in review (MulmoTerminal `plans/feat-headless-preview-parity.md`,
 *  D-2c); the only place the answer is a FACT is the realm the event is
 *  dispatched in, which is this bootstrap.
 *
 *  The mark travels on the RAW message and is deliberately not carried into
 *  `PendingSubmit`: what a parent needs to draw a confirmation is unchanged,
 *  and a host that gates on this reads it off the wire.
 *
 *  IT IS NOT A PERMISSION. Nothing here grants anything (see CLAUDE.md), and
 *  the author's own script shares this realm — a page written to submit from
 *  inside a click handler it dispatched itself is not prevented from doing so.
 *  What it distinguishes is a page that acts when a control is used from one
 *  that acts on its own, which is the question an automated visitor has and a
 *  human one does not. */
export const GESTURE_MARK = "gesture";
