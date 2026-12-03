// What each key of `app.json` IS, as a fact a test can hold instead of prose a reader must find.
//
// WHY. "I declared it, so it is restricted" is right for some keys and backwards for others.
// `writerDelete` reads like the switch that
// lets a writer delete; the rules let a writer delete regardless, and the key only decides whether a
// staff page draws the button. `views[].limit` narrows a page's query and caps nothing a stranger's
// own SDK reads. `maxBytes` is the opposite case: no rule carries it, so the host refusing the value
// IS the enforcement. Header comments say all this, but prose cannot be grepped or tested, so a key that quietly joins the wrong
// kind would be caught only by a reviewer who happened to read the right header.
//
// FOUR KINDS, not "enforced or not", because the keys the rules do not read are three different
// things, and lumping them together hides which new key needed a decision:
//   `rules`         — Firestore rules decide it: they read the key from a published document, or the
//                     key decides which rule-guarded document something is written to.
//   `drawn`         — only the platform's pages read it, to draw what the rules already allow or to
//                     narrow a query. Not a permission; deleting it opens nothing.
//   `pageEnforced`  — the rules do not carry it and the host is the only thing holding the line. A
//                     direct SDK writer is not bound by it.
//   `notPermission` — about something other than access: names, looks, contract version, briefs.
//
// The classification was read off MulmoServer's `firestore.rules`: a `rules` key is one the rules
// read under the name the projection publishes it as (`window.from` as `fromMs`); every other kind
// is one they never mention. `test/test_declarationKeys.ts` walks `AuthoredAppZ` and fails when a
// key appears here without existing there, or exists there without being classified here.
//
// GRANULARITY. A path in `DECLARATION_CONTAINERS` is walked into; every other path is one entry and
// its contents share its kind (`mail` is read by the rules down to `dataFields`). A container is a
// place where siblings genuinely differ — `collections.*` holds `writerDelete` beside `immutable`.

export const DECLARATION_KEY_KINDS = ["rules", "drawn", "pageEnforced", "notPermission"] as const;
export type DeclarationKeyKind = (typeof DECLARATION_KEY_KINDS)[number];

/** Object paths walked into. `*` is any record key, `[]` any array element; `""` is the app. */
export const DECLARATION_CONTAINERS: readonly string[] = [
  "",
  "collections.*",
  "public",
  "public.view",
  "public.submit.*",
  "public.submit.*.window",
  "views[]",
  "agents[]",
];

export const DECLARATION_KEYS: Readonly<Record<string, DeclarationKeyKind>> = {
  // The app's address, not a declaration of access: rules key documents by it, they do not read it.
  aid: "notPermission",
  name: "notPermission",
  slug: "notPermission",
  aidEnv: "notPermission",
  // Accepted and ignored: the published owner is the stamp's or the existing document's.
  owner: "notPermission",
  members: "rules",
  participantRead: "rules",
  theme: "notPermission",
  protocol: "notPermission",
  // Writes the declaration and the staff pages' HTML to `config/fork`, which the rules let anyone read.
  forkable: "rules",
  shareCard: "drawn",

  "collections.*.statusField": "rules",
  "collections.*.transitions": "rules",
  "collections.*.immutable": "rules",
  "collections.*.submitOnly": "rules",
  "collections.*.writerDelete": "drawn",
  "collections.*.publishField": "rules",
  "collections.*.assigneeField": "rules",
  "collections.*.mirrorOf": "rules",
  "collections.*.refIn": "rules",
  "collections.*.sealed": "rules",
  "collections.*.capacity": "rules",
  "collections.*.index": "rules",
  "collections.*.indexOf": "rules",
  "collections.*.peerVisibility": "rules",
  "collections.*.revealGated": "rules",
  "collections.*.gatedFrom": "rules",
  "collections.*.revealBy": "rules",
  "collections.*.mail": "rules",
  "collections.*.aggregate": "notPermission",

  "public.enabled": "rules",
  "public.read": "rules",
  "public.readPublished": "rules",
  "public.view.path": "notPermission",
  "public.view.collections": "drawn",
  "public.view.live": "drawn",

  "public.submit.*.auth": "rules",
  "public.submit.*.emailField": "rules",
  "public.submit.*.uidField": "rules",
  "public.submit.*.uidForm": "rules",
  "public.submit.*.createFields": "rules",
  "public.submit.*.initialStatus": "rules",
  "public.submit.*.idFrom": "rules",
  "public.submit.*.idField": "rules",
  "public.submit.*.idIn": "rules",
  "public.submit.*.mirror": "rules",
  "public.submit.*.validate": "rules",
  "public.submit.*.window.from": "rules",
  "public.submit.*.window.until": "rules",
  "public.submit.*.window.fromField": "rules",
  "public.submit.*.window.untilField": "rules",
  "public.submit.*.window.withdrawUntilField": "rules",
  "public.submit.*.stampField": "rules",
  "public.submit.*.selfUpdate": "rules",
  "public.submit.*.selfTransitions": "rules",
  "public.submit.*.selfDelete": "rules",
  "public.submit.*.maxBytes": "pageEnforced",
  "public.submit.*.finalize": "rules",
  "public.submit.*.audience": "rules",
  "public.submit.*.gateOn": "rules",

  "views[].id": "notPermission",
  "views[].title": "notPermission",
  // Decides which tier document the page and its projection land on, and the rules guard each tier.
  "views[].audience": "rules",
  "views[].path": "notPermission",
  // Refused at the gate; parsed only so the refusal can name it.
  "views[].type": "notPermission",
  "views[].article": "drawn",
  "views[].collections": "drawn",
  "views[].live": "drawn",
  "views[].ownRead": "drawn",
  "views[].limit": "drawn",

  "agents[].id": "notPermission",
  // Same as a view's: picks which tier document the brief lands on. The brief itself grants nothing.
  "agents[].audience": "rules",
  "agents[].instruction": "notPermission",
  "agents[].watch": "notPermission",
  "agents[].collections": "notPermission",
};
