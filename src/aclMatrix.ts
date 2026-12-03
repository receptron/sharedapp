// WHO CAN DO WHAT, read off the declaration alone — every collection against every kind of reader.
//
// The answer was always in `app.json`; what was missing was anything that assembled it. A reader
// had to know that `writerDelete` draws a button rather than grants a delete, that `views[].limit`
// narrows a query and caps nothing, that a writer barred by `submitOnly` can still come in through
// the public submit path. So this mirrors the deployed rules' branches, one role at a time, and says
// for every cell WHICH declaration keys the answer rests on.
//
// THE RULES ARE THE AUTHORITY, and this is a reading of them, not a second implementation that
// grants anything. Each grant below names the rule function it mirrors (`readWith`, `createWith`,
// `updateWith`, `deleteWith` in MulmoServer's `firestore.rules`), and every key it cites as a basis
// or a condition is one `declarationKeys.ts` classifies as `rules` — the test holds that, so a cell
// can never rest on a key only a page reads. Keys the rules do NOT read are reported beside the row
// (`pageOnly`), which is where `writerDelete` and `maxBytes` belong.
//
// A SNAPSHOT OF ONE PUBLISH. The owner rewrites every cell with the next publish, so `rewriters`
// comes first: anyone holding the owner's sign-in — an agent seated with it included — stands above
// the whole table.
//
// A READ IS A WHOLE ROW. A rule cannot hide a field, so a reader granted a row is handed every field
// in it; `exposedFields` names the ones the declaration knows of (`createFields`), and a page that
// does not draw one has still disclosed it.

import { byText } from "./byText.js";
import { DECLARATION_KEYS, type DeclarationKeyKind } from "./declarationKeys.js";
import type { AuthoredApp, AuthoredCollectionConfig, AuthoredSubmit } from "./publishManifest.js";

/** The columns: a stranger, then the roster from least to most. `assignee` reads everything and
 *  writes only the rows assigned to it, which is why it sits between `participant` and `viewer`. */
export const ACL_ROLES = ["visitor", "participant", "assignee", "viewer", "editor", "owner"] as const;
export type AclRole = (typeof ACL_ROLES)[number];

/** Which rows a grant reaches. `submit` is a create through the public submit path — bounded to
 *  `createFields` — as against a writer's create of anything. */
export type AclRows = "all" | "published" | "gated" | "own" | "submit";

export interface AclGrant {
  rows: AclRows;
  /** The keys that open this grant — DECLARATION_KEYS paths, every one of kind `rules`. */
  basis: string[];
  /** Keys the rules check on top, which narrow it without closing it (a window, a status table). */
  conditions: string[];
}

export interface AclCell {
  read: AclGrant[];
  create: AclGrant[];
  update: AclGrant[];
  delete: AclGrant[];
}

export interface AclCollectionRow {
  cid: string;
  cells: Record<AclRole, AclCell>;
  /** Fields the declaration names for this collection; whoever reads a row reads all of them. */
  exposedFields: string[];
  /** Keys declared for this collection that the rules never read, with what they are instead. */
  pageOnly: { key: string; kind: Exclude<DeclarationKeyKind, "rules"> }[];
}

export interface AclMatrix {
  /** Addresses holding `owner` app-wide: they may rewrite this whole table by publishing again. */
  rewriters: string[];
  collections: AclCollectionRow[];
}

const C = "collections.*.";
const S = "public.submit.*.";
const WRITERS: readonly AclRole[] = ["editor", "owner"];
const READERS: readonly AclRole[] = ["assignee", "viewer", "editor", "owner"];

/** What the rules know of one collection, resolved once. */
interface Facts {
  app: AuthoredApp;
  cid: string;
  config: AuthoredCollectionConfig;
  submit: AuthoredSubmit | undefined;
  publicOn: boolean;
}

const grant = (rows: AclRows, basis: string[], conditions: string[] = []): AclGrant => ({ rows, basis, conditions });

/** The keys of `object` that carry a value — a key holding `undefined` declares nothing. */
const presentKeys = (object: object | undefined): string[] =>
  Object.entries(object ?? {})
    .filter(([, value]: [string, unknown]) => value !== undefined)
    .map(([key]) => key);

/** Which of `keys` are declared in `object`, spelled as DECLARATION_KEYS paths under `prefix`. */
function declared(object: object | undefined, prefix: string, keys: readonly string[]): string[] {
  const present = presentKeys(object);
  return keys.filter((key) => present.includes(key)).map((key) => `${prefix}${key}`);
}

// --- reads: `readWith` -------------------------------------------------------------------------

/** `ownRow`: the declared ways a row is bound to whoever submitted it, with every key the binding
 *  is computed from — `pseudonymId` reads `idField` for `pseudonym+field`, `uidValue` reads `uidForm`. */
function ownBinding(submit: AuthoredSubmit | undefined): string[] {
  if (submit === undefined) return [];
  const byId = submit.idFrom === "auth.uid" || submit.idFrom === "pseudonym";
  const byIdField = (submit.idFrom === "auth.uid+field" || submit.idFrom === "pseudonym+field") && submit.idField !== undefined;
  const byUid = submit.uidField === undefined ? [] : declared(submit, S, ["uidField", "uidForm"]);
  return [...(byId ? [`${S}idFrom`] : []), ...(byIdField ? [`${S}idFrom`, `${S}idField`] : []), ...declared(submit, S, ["emailField"]), ...byUid];
}

function strangerReads(facts: Facts, role: "visitor" | "participant"): AclGrant[] {
  const { app, cid, config } = facts;
  const grants: AclGrant[] = [];
  if (facts.publicOn && (app.public?.read ?? []).includes(cid)) grants.push(grant("all", ["public.enabled", "public.read"]));
  if (role === "participant" && (app.participantRead ?? []).includes(cid)) grants.push(grant("all", ["participantRead"]));
  if (role === "participant" && config.peerVisibility === "public") grants.push(grant("all", [`${C}peerVisibility`]));
  if (facts.publicOn && (app.public?.readPublished ?? []).includes(cid) && config.publishField !== undefined) {
    grants.push(grant("published", ["public.enabled", "public.readPublished", `${C}publishField`]));
  }
  if (role === "participant" && config.revealGated === true && config.gatedFrom !== undefined && config.revealBy !== undefined) {
    grants.push(grant("gated", [`${C}revealGated`, `${C}gatedFrom`, `${C}revealBy`]));
  }
  const binding = ownBinding(facts.submit);
  if (binding.length > 0) grants.push(grant("own", binding));
  return grants;
}

function readsFor(facts: Facts, role: AclRole): AclGrant[] {
  if (READERS.includes(role)) return [grant("all", ["members"])];
  return strangerReads(facts, role === "visitor" ? "visitor" : "participant");
}

// --- writes ------------------------------------------------------------------------------------
//
// A condition is every declaration key a rule predicate on that path READS, cited when declared —
// not only the ones that look like restrictions. `submitOnly: false` is still a key the writer
// branch asks about, and `statusField` is what `transitions` and `sealed` are evaluated against.

/** `initialOk` / `transitionOk`: the status table, and the field it is read from. */
function statusMachine(facts: Facts): string[] {
  const table = declared(facts.config, C, ["transitions"]);
  return table.length === 0 ? [] : [...table, ...declared(facts.config, C, ["statusField"])];
}

// --- creates: `createWith` ---------------------------------------------------------------------

/** `inWindow`: the bounds a submitter's create or correction must fall between. */
function windowKeys(submit: AuthoredSubmit | undefined): string[] {
  return declared(submit?.window, `${S}window.`, ["from", "until", "fromField", "untilField"]);
}

/** What every create is checked against, whichever branch lets it in: `initialOk`, `validateOk`,
 *  `stampOk`, `mirrorClaimed`, `fieldIdOk` (`idIsField`, `idInOk`), `refInOk`, `capacityOk`,
 *  `indexOk`. */
function createConditions(facts: Facts): string[] {
  return [
    ...statusMachine(facts),
    ...declared(facts.config, C, ["refIn", "capacity", "index"]),
    ...declared(facts.submit, S, ["validate", "stampField", "mirror", "idFrom", "idField", "idIn"]),
  ];
}

/** `publicCreate` → `unpublishedOnCreate`, `submitCreate`: the switch or the roster, the declared
 *  shape, `authOk`, `uidOk`, the audience, `idOk`, `inWindow`, `gateOk`. */
function submitConditions(facts: Facts): string[] {
  const { submit } = facts;
  const initial = declared(submit, S, ["initialStatus"]);
  return [
    ...declared(facts.config, C, ["publishField"]),
    ...initial,
    ...(initial.length === 0 ? [] : declared(facts.config, C, ["statusField"])),
    ...declared(submit, S, ["emailField", "uidField", "uidForm", "audience", "gateOn"]),
    ...windowKeys(submit),
  ];
}

function submitGrant(facts: Facts, role: AclRole): AclGrant | null {
  const { submit } = facts;
  if (submit === undefined) return null;
  if (role === "visitor" && !facts.publicOn) return null;
  if (submit.audience === "participant" && role !== "participant") return null;
  const basis = [`${S}auth`, `${S}createFields`, ...(role === "visitor" ? ["public.enabled"] : ["members"])];
  return grant("submit", basis, unique([...submitConditions(facts), ...createConditions(facts)]));
}

const unique = (keys: string[]): string[] => [...new Set(keys)];

function createsFor(facts: Facts, role: AclRole): AclGrant[] {
  const grants: AclGrant[] = [];
  const conditions = [...declared(facts.config, C, ["submitOnly"]), ...createConditions(facts)];
  const open = facts.config.submitOnly !== true;
  if (open && WRITERS.includes(role)) grants.push(grant("all", ["members"], conditions));
  if (open && role === "assignee" && facts.config.assigneeField !== undefined) {
    grants.push(grant("own", ["members", `${C}assigneeField`], conditions));
  }
  const submitted = submitGrant(facts, role);
  if (submitted !== null) grants.push(submitted);
  return grants;
}

// --- updates: `updateWith` ---------------------------------------------------------------------

/** What every update is checked against before any branch: `immutable`, `transitionOk`,
 *  `stampHeld`, `idHeld`, `uidHeld`, `refHeld`, `validateOk`, and after them `indexOk`. */
function updateConditions(facts: Facts): string[] {
  return [
    ...declared(facts.config, C, ["immutable"]),
    ...statusMachine(facts),
    ...declared(facts.config, C, ["refIn", "index"]),
    ...declared(facts.submit, S, ["stampField", "idFrom", "idField", "uidField", "validate"]),
  ];
}

/** The assignee and self branches add `publishHeld`: neither may set the publish flag. */
const publishHeld = (facts: Facts): string[] => declared(facts.config, C, ["publishField"]);

/** `ownRow && !finalize && inWindow && selfWriteOk`: the submitter's own correction or move. */
function selfUpdateGrant(facts: Facts): AclGrant | null {
  const { submit, config } = facts;
  const binding = ownBinding(submit);
  if (submit === undefined || binding.length === 0 || submit.finalize === true || config.statusField === undefined) return null;
  const moves = declared(submit, S, ["selfUpdate", "selfTransitions"]);
  if (moves.length === 0) return null;
  const conditions = [...declared(submit, S, ["finalize"]), ...windowKeys(submit), ...updateConditions(facts), ...publishHeld(facts)];
  return grant("own", [...binding, `${C}statusField`, ...moves], unique(conditions));
}

function updatesFor(facts: Facts, role: AclRole): AclGrant[] {
  if (facts.config.immutable === true) return [];
  const grants: AclGrant[] = [];
  const common = updateConditions(facts);
  if (facts.config.mirrorOf !== undefined) grants.push(grant("all", [`${C}mirrorOf`], common));
  if (WRITERS.includes(role)) grants.push(grant("all", ["members"], common));
  if (role === "assignee" && facts.config.assigneeField !== undefined) {
    grants.push(grant("own", ["members", `${C}assigneeField`], [...common, ...publishHeld(facts)]));
  }
  const self = selfUpdateGrant(facts);
  if (self !== null) grants.push(self);
  return grants;
}

// --- deletes: `deleteWith` ---------------------------------------------------------------------

/** `immutable`, `sealedNow` (the sealed statuses, read off the status field), `mirrorReleased`,
 *  `indexGone`. */
function deleteConditions(facts: Facts): string[] {
  const sealed = declared(facts.config, C, ["sealed"]);
  return [
    ...declared(facts.config, C, ["immutable", "index"]),
    ...sealed,
    ...(sealed.length === 0 ? [] : declared(facts.config, C, ["statusField"])),
    ...declared(facts.submit, S, ["mirror"]),
  ];
}

function selfDeleteGrant(facts: Facts): AclGrant | null {
  const { submit, config } = facts;
  const binding = ownBinding(submit);
  if (submit?.selfDelete === undefined || binding.length === 0 || config.statusField === undefined) return null;
  const deadline = submit.window?.withdrawUntilField === undefined ? [] : [`${S}window.withdrawUntilField`];
  return grant("own", [...binding, `${C}statusField`, `${S}selfDelete`], unique([...deadline, ...deleteConditions(facts)]));
}

function deletesFor(facts: Facts, role: AclRole): AclGrant[] {
  if (facts.config.immutable === true) return [];
  const grants: AclGrant[] = [];
  if (WRITERS.includes(role)) grants.push(grant("all", ["members"], deleteConditions(facts)));
  if (role === "assignee" && facts.config.assigneeField !== undefined) {
    grants.push(grant("own", ["members", `${C}assigneeField`], deleteConditions(facts)));
  }
  const self = selfDeleteGrant(facts);
  if (self !== null) grants.push(self);
  return grants;
}

// --- the row ------------------------------------------------------------------------------------

type AuthoredView = NonNullable<AuthoredApp["views"]>[number];

/** The `views[]` keys of one view that are about `cid`. */
function viewKeysNaming(view: AuthoredView, cid: string): string[] {
  const named: [string, boolean][] = [
    ["views[].collections", view.collections.includes(cid)],
    ["views[].live", (view.live ?? []).includes(cid)],
    ["views[].article", view.article?.collection === cid],
    ["views[].ownRead", (view.ownRead ?? []).includes(cid)],
    ["views[].limit", view.limit !== undefined && Object.hasOwn(view.limit, cid)],
  ];
  return named.filter(([, applies]) => applies).map(([key]) => key);
}

function pageOnlyKeys(facts: Facts): AclCollectionRow["pageOnly"] {
  const collectionKeys = presentKeys(facts.config).map((key) => `${C}${key}`);
  const submitKeys = presentKeys(facts.submit).map((key) => `${S}${key}`);
  const viewKeys = (facts.app.views ?? []).flatMap((view) => viewKeysNaming(view, facts.cid));
  return [...new Set([...collectionKeys, ...submitKeys, ...viewKeys])].sort(byText).flatMap((key) => {
    const kind = DECLARATION_KEYS[key];
    return kind === undefined || kind === "rules" ? [] : [{ key, kind }];
  });
}

const factsFor = (app: AuthoredApp, cid: string): Facts => ({
  app,
  cid,
  config: app.collections?.[cid] ?? {},
  submit: app.public?.submit?.[cid],
  publicOn: app.public?.enabled === true,
});

// --- an index: `indexPut` / `indexDrop` ---------------------------------------------------------
//
// The rules route an `indexOf` collection around every ordinary write path. A copy is written
// beside a write to its source row (`sourceMoved`), or alone by a writer of the source (backfill,
// repair, an orphan) — so each cell is the source's, re-based on the pair.

const INDEX_BASIS = [`${C}indexOf`, `${C}index`];

function copyGrants(sourceGrants: AclGrant[], role: AclRole): AclGrant[] {
  const paired = sourceGrants.map((held) => grant(held.rows, unique([...INDEX_BASIS, ...held.basis]), held.conditions));
  return WRITERS.includes(role) ? [grant("all", [...INDEX_BASIS, "members"]), ...paired] : paired;
}

function indexCell(facts: Facts, source: Facts, role: AclRole): AclCell {
  const moved = [...createsFor(source, role), ...updatesFor(source, role)];
  return {
    read: readsFor(facts, role),
    create: copyGrants(moved, role),
    update: copyGrants(moved, role),
    delete: copyGrants(deletesFor(source, role), role),
  };
}

function rowFor(app: AuthoredApp, cid: string): AclCollectionRow {
  const facts = factsFor(app, cid);
  const source = facts.config.indexOf;
  const cell = (role: AclRole): AclCell =>
    source !== undefined
      ? indexCell(facts, factsFor(app, source), role)
      : {
          read: readsFor(facts, role),
          create: createsFor(facts, role),
          update: updatesFor(facts, role),
          delete: deletesFor(facts, role),
        };
  const cells: Record<AclRole, AclCell> = {
    visitor: cell("visitor"),
    participant: cell("participant"),
    assignee: cell("assignee"),
    viewer: cell("viewer"),
    editor: cell("editor"),
    owner: cell("owner"),
  };
  return { cid, cells, exposedFields: [...(facts.submit?.createFields ?? [])], pageOnly: pageOnlyKeys(facts) };
}

/** Every collection the declaration names anywhere a reader could reach it. */
/** Collections a rule builds a path into from the declaration (`mirror`, `idIn`, the window
 *  references, `mirrorOf`, `refIn`), which may be named nowhere else. */
function referencedCollections(app: AuthoredApp): string[] {
  const fromSubmits = Object.values(app.public?.submit ?? {}).flatMap((submit) => [
    submit.mirror,
    submit.idIn?.collection,
    submit.window?.fromField?.collection,
    submit.window?.untilField?.collection,
    submit.window?.withdrawUntilField?.collection,
  ]);
  const fromCollections = Object.values(app.collections ?? {}).flatMap((config) => [
    config.mirrorOf,
    config.refIn?.collection,
    config.index?.collection,
    config.indexOf,
  ]);
  return [...fromSubmits, ...fromCollections].filter((name): name is string => name !== undefined);
}

function collectionIds(app: AuthoredApp): string[] {
  const scoped = Object.values(app.members).flatMap((roles) => Object.keys(roles).filter((key) => key !== "*"));
  const named = [
    ...Object.keys(app.collections ?? {}),
    ...(app.public?.read ?? []),
    ...(app.public?.readPublished ?? []),
    ...Object.keys(app.public?.submit ?? {}),
    ...(app.participantRead ?? []),
    ...(app.views ?? []).flatMap((view) => view.collections),
    ...scoped,
    ...referencedCollections(app),
  ];
  return [...new Set(named)].sort(byText);
}

/** The whole table for one declaration. Pure: the same `app` gives the same matrix. */
export function aclMatrix(app: AuthoredApp): AclMatrix {
  const rewriters = Object.entries(app.members)
    .filter(([, roles]) => roles["*"] === "owner")
    .map(([address]) => address)
    .sort(byText);
  return { rewriters, collections: collectionIds(app).map((cid) => rowFor(app, cid)) };
}
