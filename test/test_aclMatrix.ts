// `aclMatrix` — who can do what, read off the declaration.
//
// Each case is a declaration whose answer a reader gets wrong from the keys alone, beside the
// neighbouring declaration that answers the other way: a matrix that granted nothing would satisfy
// every "cannot" below, and one that granted everything every "can".
//
// The last test is the link to the kind table: every key a grant rests on is one the RULES read.
// A cell resting on `writerDelete` would be the exact misreading this module exists to prevent.

import { test } from "node:test";
import assert from "node:assert/strict";

import { aclMatrix, type AclCell, type AclGrant, type AclMatrix, type AclRole } from "../src/aclMatrix.js";
import { DECLARATION_KEYS } from "../src/declarationKeys.js";
import { AuthoredAppZ } from "../src/publishManifest.js";

const OWNER = "owner@salon.jp";
const STYLIST = "stylist@salon.jp";

const app = (overrides: Record<string, unknown>) => AuthoredAppZ.parse({ aid: "app_acl", members: { [OWNER]: { "*": "owner" } }, ...overrides });

type Op = "read" | "create" | "update" | "delete";
const cell = (matrix: AclMatrix, cid: string, role: AclRole, op: Op): AclGrant[] => {
  const row = matrix.collections.find((entry) => entry.cid === cid);
  assert.ok(row, `no row for ${cid}`);
  return row.cells[role][op];
};
const rows = (matrix: AclMatrix, cid: string, role: AclRole, op: Op): string[] => cell(matrix, cid, role, op).map((entry) => entry.rows);

/** A salon: the public books a slot; a stylist approves only the bookings assigned to them. */
const salon = (bookings: Record<string, unknown> = {}, submit: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  app({
    members: { [OWNER]: { "*": "owner" }, [STYLIST]: { bookings: "assignee" } },
    collections: {
      bookings: {
        statusField: "state",
        transitions: { initial: ["pending"], pending: ["approved", "cancelled"] },
        assigneeField: "stylist",
        writerDelete: true,
        sealed: ["approved"],
        ...bookings,
      },
      slots: { mirrorOf: "bookings" },
    },
    public: {
      enabled: true,
      read: ["slots"],
      submit: {
        bookings: {
          auth: "verifiedEmail",
          emailField: "who",
          createFields: ["slot", "who", "note", "state"],
          initialStatus: "pending",
          idFrom: "field",
          idField: "slot",
          idIn: { collection: "slots" },
          mirror: "slots",
          selfUpdate: { pending: ["note"] },
          selfTransitions: { pending: ["cancelled"] },
          selfDelete: ["pending"],
          maxBytes: { note: 500 },
          ...submit,
        },
      },
    },
    ...extra,
  });

test("the owner who may rewrite the table is named above it", () => {
  assert.deepEqual(aclMatrix(salon()).rewriters, [OWNER]);
});

test("a visitor books, reads, corrects and withdraws their own booking — and nobody else's", () => {
  const matrix = aclMatrix(salon());
  assert.deepEqual(rows(matrix, "bookings", "visitor", "read"), ["own"]);
  assert.deepEqual(rows(matrix, "bookings", "visitor", "create"), ["submit"]);
  assert.deepEqual(rows(matrix, "bookings", "visitor", "update"), ["own"]);
  assert.deepEqual(rows(matrix, "bookings", "visitor", "delete"), ["own"]);
  assert.equal(cell(matrix, "bookings", "visitor", "create")[0]?.basis.includes("public.enabled"), true);
  assert.equal(cell(matrix, "bookings", "visitor", "read")[0]?.basis.includes("public.submit.*.emailField"), true);
});

test("with no identity binding there is no own row to read back", () => {
  const matrix = aclMatrix(salon({}, { emailField: undefined, auth: "anonymous", idFrom: "auto", idField: undefined, idIn: undefined, mirror: undefined }));
  assert.deepEqual(rows(matrix, "bookings", "visitor", "read"), []);
  assert.deepEqual(rows(matrix, "bookings", "visitor", "update"), []);
});

test("an assignee reads every booking and writes only those assigned to them", () => {
  const matrix = aclMatrix(salon());
  assert.deepEqual(rows(matrix, "bookings", "assignee", "read"), ["all"]);
  assert.ok(rows(matrix, "bookings", "assignee", "create").includes("own"));
  assert.ok(rows(matrix, "bookings", "assignee", "update").includes("own"));
  assert.ok(!rows(matrix, "bookings", "assignee", "update").includes("all"));
  assert.deepEqual(cell(matrix, "bookings", "assignee", "delete")[0]?.basis, ["members", "collections.*.assigneeField"]);
});

test("a writer deletes whatever writerDelete says — the key is reported as page-only, not as the grant", () => {
  const withButton = aclMatrix(salon());
  const without = aclMatrix(salon({ writerDelete: undefined }));
  assert.ok(rows(withButton, "bookings", "editor", "delete").includes("all"));
  assert.ok(rows(without, "bookings", "editor", "delete").includes("all"));
  const bookings = withButton.collections.find((row) => row.cid === "bookings");
  assert.deepEqual(bookings?.pageOnly, [
    { key: "collections.*.writerDelete", kind: "drawn" },
    { key: "public.submit.*.maxBytes", kind: "pageEnforced" },
  ]);
  assert.deepEqual(cell(withButton, "bookings", "owner", "delete")[0]?.conditions, [
    "collections.*.sealed",
    "collections.*.statusField",
    "public.submit.*.mirror",
  ]);
});

test("submitOnly closes the writer's own create but not the submit path the roster may use", () => {
  const closed = aclMatrix(salon({ submitOnly: true }));
  assert.deepEqual(rows(closed, "bookings", "editor", "create"), ["submit"]);
  assert.deepEqual(rows(closed, "bookings", "assignee", "create"), ["submit"]);
  const open = aclMatrix(salon());
  assert.deepEqual(rows(open, "bookings", "editor", "create"), ["all", "submit"]);
});

test("immutable stops every update and delete, the owner's included", () => {
  const matrix = aclMatrix(salon({ immutable: true }));
  (["visitor", "participant", "assignee", "viewer", "editor", "owner"] as const).forEach((role) => {
    assert.deepEqual(rows(matrix, "bookings", role, "update"), [], role);
    assert.deepEqual(rows(matrix, "bookings", role, "delete"), [], role);
  });
  assert.ok(rows(matrix, "bookings", "owner", "create").includes("all"));
});

test("anyone may repair a mirror row, and a visitor reads the public projection whole", () => {
  const matrix = aclMatrix(salon());
  assert.deepEqual(rows(matrix, "slots", "visitor", "update"), ["all"]);
  assert.deepEqual(cell(matrix, "slots", "visitor", "update")[0]?.basis, ["collections.*.mirrorOf"]);
  assert.deepEqual(rows(matrix, "slots", "visitor", "read"), ["all"]);
});

test("an invite-only app keeps visitors out of the submit path and lets its roster in", () => {
  const matrix = aclMatrix(salon({}, {}, { public: { submit: { bookings: { auth: "verifiedEmail", emailField: "who", createFields: ["who"] } } } }));
  assert.deepEqual(rows(matrix, "bookings", "visitor", "create"), []);
  assert.deepEqual(rows(matrix, "bookings", "participant", "create"), ["submit"]);
  assert.deepEqual(rows(matrix, "bookings", "viewer", "create"), ["submit"]);
});

test("a submit declared for participants refuses viewers and editors on that path", () => {
  const matrix = aclMatrix(salon({}, { audience: "participant" }));
  assert.deepEqual(rows(matrix, "bookings", "participant", "create"), ["submit"]);
  assert.deepEqual(rows(matrix, "bookings", "viewer", "create"), []);
  assert.deepEqual(rows(matrix, "bookings", "visitor", "create"), []);
  assert.deepEqual(rows(matrix, "bookings", "editor", "create"), ["all"]);
});

test("the participant's wider reads each name the key that opens them", () => {
  const matrix = aclMatrix(
    app({
      collections: {
        votes: { peerVisibility: "public" },
        answers: { revealGated: true, gatedFrom: "questions", revealBy: "revealed" },
        posts: { publishField: "published" },
      },
      participantRead: ["notes"],
      public: { enabled: true, readPublished: ["posts"] },
    }),
  );
  assert.deepEqual(cell(matrix, "votes", "participant", "read")[0]?.basis, ["collections.*.peerVisibility"]);
  assert.deepEqual(rows(matrix, "votes", "visitor", "read"), []);
  assert.deepEqual(rows(matrix, "answers", "participant", "read"), ["gated"]);
  assert.deepEqual(rows(matrix, "notes", "participant", "read"), ["all"]);
  assert.deepEqual(rows(matrix, "posts", "visitor", "read"), ["published"]);
  assert.deepEqual(rows(matrix, "posts", "viewer", "read"), ["all"]);
});

test("a finalized submission cannot be corrected by its submitter", () => {
  assert.deepEqual(rows(aclMatrix(salon({}, { finalize: true })), "bookings", "visitor", "update"), []);
});

test("the fields a reader is handed are the row's, drawn or not", () => {
  const bookings = aclMatrix(salon()).collections.find((row) => row.cid === "bookings");
  assert.deepEqual(bookings?.exposedFields, ["slot", "who", "note", "state"]);
});

test("an app with only a roster has an owner and no rows", () => {
  assert.deepEqual(aclMatrix(app({})), { rewriters: [OWNER], collections: [] });
});

// --- conditions: every key a predicate on the path reads, exactly ---------------------------------

/** Everything a write path can be narrowed by, declared at once, so each exact list below would lose
 *  a key the moment the matrix stopped citing it. */
const everything = () =>
  salon(
    { submitOnly: false, immutable: false, publishField: "shown", refIn: { ref: "slot", collection: "slots" } },
    {
      uidField: "uid",
      validate: { required: ["slot"] },
      stampField: "at",
      window: { from: "2026-01-01T00:00:00Z", until: "2027-01-01T00:00:00Z", withdrawUntilField: { ref: "slot", collection: "slots", field: "closes" } },
      gateOn: { phase: "open", match: "phase" },
      finalize: false,
    },
  );

const conditionsOf = (role: AclRole, op: Op, rowsWanted: string): string[] => {
  const found = cell(aclMatrix(everything()), "bookings", role, op).find((entry) => entry.rows === rowsWanted);
  assert.ok(found, `no ${rowsWanted} grant for ${role} ${op}`);
  return found.conditions;
};

const CREATE_COMMON = [
  "collections.*.transitions",
  "collections.*.statusField",
  "collections.*.refIn",
  "public.submit.*.validate",
  "public.submit.*.stampField",
  "public.submit.*.mirror",
  "public.submit.*.idFrom",
  "public.submit.*.idField",
  "public.submit.*.idIn",
];
const UPDATE_COMMON = [
  "collections.*.immutable",
  "collections.*.transitions",
  "collections.*.statusField",
  "collections.*.refIn",
  "public.submit.*.stampField",
  "public.submit.*.idFrom",
  "public.submit.*.idField",
  "public.submit.*.uidField",
  "public.submit.*.validate",
];
const DELETE_COMMON = ["collections.*.immutable", "collections.*.sealed", "collections.*.statusField", "public.submit.*.mirror"];

test("a writer's and an assignee's create cite submitOnly and every createWith predicate", () => {
  assert.deepEqual(conditionsOf("editor", "create", "all"), ["collections.*.submitOnly", ...CREATE_COMMON]);
  assert.deepEqual(conditionsOf("assignee", "create", "own"), ["collections.*.submitOnly", ...CREATE_COMMON]);
});

test("a submission cites the publish flag, the declared shape, the auth stage, the window and the gate", () => {
  assert.deepEqual(conditionsOf("visitor", "create", "submit"), [
    "collections.*.publishField",
    "public.submit.*.initialStatus",
    "collections.*.statusField",
    "public.submit.*.emailField",
    "public.submit.*.uidField",
    "public.submit.*.gateOn",
    "public.submit.*.window.from",
    "public.submit.*.window.until",
    "collections.*.transitions",
    "collections.*.refIn",
    "public.submit.*.validate",
    "public.submit.*.stampField",
    "public.submit.*.mirror",
    "public.submit.*.idFrom",
    "public.submit.*.idField",
    "public.submit.*.idIn",
  ]);
});

test("updates cite every updateWith predicate, and the assignee and self branches the publish flag", () => {
  assert.deepEqual(conditionsOf("editor", "update", "all"), UPDATE_COMMON);
  assert.deepEqual(conditionsOf("assignee", "update", "own"), [...UPDATE_COMMON, "collections.*.publishField"]);
  assert.deepEqual(conditionsOf("visitor", "update", "own"), [
    "public.submit.*.finalize",
    "public.submit.*.window.from",
    "public.submit.*.window.until",
    ...UPDATE_COMMON,
    "collections.*.publishField",
  ]);
});

test("deletes cite immutable, the seal and the field it reads, the mirror, and the withdrawal deadline", () => {
  assert.deepEqual(conditionsOf("owner", "delete", "all"), DELETE_COMMON);
  assert.deepEqual(conditionsOf("assignee", "delete", "own"), DELETE_COMMON);
  assert.deepEqual(conditionsOf("visitor", "delete", "own"), ["public.submit.*.window.withdrawUntilField", ...DELETE_COMMON]);
});

test("statusField is cited only where something is evaluated against it", () => {
  const bare = aclMatrix(salon({ transitions: undefined, sealed: undefined }, { initialStatus: undefined }));
  const writerCreate = cell(bare, "bookings", "editor", "create")[0]?.conditions ?? [];
  const writerDelete = cell(bare, "bookings", "editor", "delete")[0]?.conditions ?? [];
  assert.equal(writerCreate.includes("collections.*.statusField"), false);
  assert.equal(writerDelete.includes("collections.*.statusField"), false);
});

// --- own rows, page-only keys and the collection set: every key the declaration supplies ----------

const ownReadBasis = (submit: Record<string, unknown>): string[] => {
  const own = cell(aclMatrix(salon({}, submit)), "bookings", "visitor", "read").find((entry) => entry.rows === "own");
  assert.ok(own, "no own read grant");
  return own.basis;
};

test("an own row bound by pseudonym+field cites idField, which pseudonymId reads", () => {
  assert.deepEqual(ownReadBasis({ idFrom: "pseudonym+field", idField: "slot", idIn: undefined, mirror: undefined, emailField: undefined, auth: "anonymous" }), [
    "public.submit.*.idFrom",
    "public.submit.*.idField",
  ]);
  assert.deepEqual(ownReadBasis({ idFrom: "pseudonym", idField: undefined, idIn: undefined, mirror: undefined, emailField: undefined, auth: "anonymous" }), [
    "public.submit.*.idFrom",
  ]);
});

test("an own row bound by uidField cites uidForm when declared, which uidValue reads", () => {
  const base = { idFrom: "auto", idField: undefined, idIn: undefined, mirror: undefined, emailField: undefined, auth: "anonymous", uidField: "holder" };
  assert.deepEqual(ownReadBasis({ ...base, uidForm: "pseudonym" }), ["public.submit.*.uidField", "public.submit.*.uidForm"]);
  assert.deepEqual(ownReadBasis(base), ["public.submit.*.uidField"]);
});

const pageOnlyOf = (matrix: AclMatrix, cid: string): string[] => {
  const row = matrix.collections.find((entry) => entry.cid === cid);
  assert.ok(row, `no row for ${cid}`);
  return row.pageOnly.map((entry) => entry.key);
};

test("pageOnly reports every drawn view key that names the collection, and none that names another", () => {
  const view = {
    id: "board",
    audience: "member",
    path: "views/board.html",
    collections: ["bookings", "slots"],
    live: ["bookings"],
    ownRead: ["bookings"],
    limit: { bookings: 20 },
    article: { collection: "bookings", title: "slot", body: "note" },
  };
  const matrix = aclMatrix(salon({}, {}, { views: [view] }));
  assert.deepEqual(
    pageOnlyOf(matrix, "bookings").filter((key) => key.startsWith("views[]")),
    ["views[].article", "views[].collections", "views[].limit", "views[].live", "views[].ownRead"],
  );
  assert.deepEqual(
    pageOnlyOf(matrix, "slots").filter((key) => key.startsWith("views[]")),
    ["views[].collections"],
  );
});

test("a collection named only as a reference target still gets a row", () => {
  const matrix = aclMatrix(
    app({
      collections: { entries: { refIn: { ref: "event", collection: "events" } } },
      public: {
        enabled: true,
        submit: {
          entries: {
            auth: "verifiedEmail",
            emailField: "who",
            createFields: ["who", "event"],
            idFrom: "field",
            idField: "event",
            idIn: { collection: "seats" },
            window: { fromField: { ref: "event", collection: "sessions", field: "opensAt" } },
          },
        },
      },
    }),
  );
  assert.deepEqual(
    matrix.collections.map((row) => row.cid),
    ["entries", "events", "seats", "sessions"],
  );
});

test("every key a grant rests on is one the rules read", () => {
  const fixtures = [
    salon(),
    salon({ submitOnly: true }),
    salon({ immutable: true }),
    salon({}, { audience: "participant", window: { from: "2026-01-01T00:00:00Z" } }),
  ];
  const keysOf = (grants: AclGrant[]): string[] => grants.flatMap((entry) => [...entry.basis, ...entry.conditions]);
  const cellKeys = (ops: AclCell): string[] => [ops.read, ops.create, ops.update, ops.delete].flatMap(keysOf);
  const cited = fixtures.flatMap((fixture) => aclMatrix(fixture).collections.flatMap((row) => Object.values(row.cells).flatMap(cellKeys)));
  const notRules = [...new Set(cited)].filter((key) => DECLARATION_KEYS[key] !== "rules");
  assert.deepEqual(notRules, []);
  assert.ok(cited.includes("public.submit.*.window.from"), "the window condition is cited by its own key");
});
