// The write a page makes into a collection's `index` beside its own: decided once here, so every
// host writes the same copy the rules will accept.

import { test } from "node:test";
import assert from "node:assert/strict";

import { AuthoredAppZ } from "../src/publishManifest.js";
import { writeFor, type ProjectedViewWrite } from "../src/appViews.js";
import { projectPublish } from "../src/publishProject.js";
import { indexedRecord, intentIndexWrite, projectedIndexOf } from "../src/view/indexWrite.js";
import { readIntentMessage } from "../src/view/intent.js";
import { VIEW_MESSAGE } from "../src/view/protocol.js";
import { plannedWrite } from "../src/view/submit.js";
import { projectedWriteOf } from "../src/view/writeRead.js";

const INDEX = { collection: "article-index", fields: ["title", "lede", "publishedAt"] };

// --- reading a projected index ------------------------------------------------------------------

test("reads a projected index, and nothing that is not one", () => {
  assert.deepEqual(projectedIndexOf(INDEX), INDEX);
  for (const broken of [undefined, "article-index", {}, { collection: "", fields: ["title"] }, { collection: "x" }, { collection: "x", fields: [] }]) {
    assert.equal(projectedIndexOf(broken), undefined, JSON.stringify(broken));
  }
  // One bad field is a copy the rules would refuse, not a shorter list.
  assert.equal(projectedIndexOf({ collection: "x", fields: ["title", 7] }), undefined);
  assert.equal(projectedIndexOf({ collection: "x", fields: ["title", ""] }), undefined);
});

// --- a new copy ---------------------------------------------------------------------------------

test("a new copy holds the declared fields the record carries, and nothing else", () => {
  const record = { slug: "s", title: "T", prose: "# body", publishedAt: "<server>" };
  assert.deepEqual(indexedRecord(record, INDEX.fields), { title: "T", publishedAt: "<server>" });
  assert.deepEqual(indexedRecord({}, INDEX.fields), {});
});

test("a planned submission carries the copy under the same id, and none where there is no index", () => {
  const record = { slug: "s", title: "T", lede: "L", prose: "# body" };
  assert.deepEqual(plannedWrite("articles", { createFields: [], index: INDEX }, "s", record).index, {
    cid: "article-index",
    id: "s",
    record: { title: "T", lede: "L" },
  });
  assert.equal(plannedWrite("articles", { createFields: [] }, "s", record).index, undefined);
});

// --- a judged intent ----------------------------------------------------------------------------

test("a withdrawal removes the copy", () => {
  assert.deepEqual(intentIndexWrite(INDEX, { kind: "withdraw" }), { cid: "article-index", remove: true });
});

test("a correction writes only the indexed fields it moves, and nothing when it moves none", () => {
  assert.deepEqual(intentIndexWrite(INDEX, { kind: "correct", values: { title: "T2", prose: "# new" } }), {
    cid: "article-index",
    values: { title: "T2" },
  });
  assert.equal(intentIndexWrite(INDEX, { kind: "correct", values: { prose: "# new" } }), undefined);
});

test("a move writes the moved field into the copy only when the copy carries it", () => {
  const withStatus = { collection: "article-index", fields: ["title", "status"] };
  assert.deepEqual(intentIndexWrite(withStatus, { kind: "transition", field: "status", to: "retracted" }), {
    cid: "article-index",
    values: { status: "retracted" },
  });
  assert.equal(intentIndexWrite(INDEX, { kind: "transition", field: "status", to: "retracted" }), undefined);
});

test("no index, no second write", () => {
  assert.equal(intentIndexWrite(undefined, { kind: "withdraw" }), undefined);
  assert.equal(intentIndexWrite(undefined, { kind: "correct", values: { title: "T2" } }), undefined);
});

test("the judged intent carries its index write", () => {
  const articles: ProjectedViewWrite = { cid: "articles", writers: ["desk@mag.example"], writerDelete: true, index: INDEX };
  const desk = { address: "desk@mag.example", tier: "member" as const };
  const held = (): Record<string, unknown> => ({ title: "T" });
  const ask = (over: Record<string, unknown>) => ({ type: VIEW_MESSAGE.intent, requestId: "r1", cid: "articles", itemId: "s", ...over });
  const withdrawn = readIntentMessage(ask({ kind: "withdraw" }), [articles], held, desk);
  assert.ok(withdrawn.ok);
  assert.deepEqual(withdrawn.intent.index, { cid: "article-index", remove: true });
  const corrected = readIntentMessage(ask({ kind: "correct", values: { title: "T2" } }), [articles], held, desk);
  assert.ok(corrected.ok);
  assert.deepEqual(corrected.intent.index, { cid: "article-index", values: { title: "T2" } });
  const plain = readIntentMessage(ask({ kind: "withdraw" }), [{ cid: "articles", writers: ["desk@mag.example"], writerDelete: true }], held, desk);
  assert.ok(plain.ok);
  assert.equal(plain.intent.index, undefined);
});

const isMap = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const entryOf = (value: unknown, key: string): unknown => (isMap(value) ? value[key] : undefined);

// --- the projection -----------------------------------------------------------------------------

const OWNER = "owner@mag.example";
const app = AuthoredAppZ.parse({
  aid: "app_mag",
  members: { [OWNER]: { "*": "owner" } },
  collections: {
    articles: { submitOnly: true, writerDelete: true, index: INDEX },
    "article-index": { indexOf: "articles" },
    notes: { writerDelete: true },
  },
  public: {
    enabled: true,
    read: ["articles", "article-index"],
    submit: {
      articles: { auth: "verifiedEmail", audience: "participant", stampField: "publishedAt", createFields: ["title", "lede", "prose", "publishedAt"] },
    },
  },
});

test("a member's write entry carries the index, and a collection without one carries none", () => {
  assert.deepEqual(writeFor(app, "member", "articles")?.index, INDEX);
  assert.equal(writeFor(app, "member", "notes")?.index, undefined);
});

test("the index does not keep an entry alive on its own: it is not a control", () => {
  // A visitor may change nothing about the articles; the copy's declaration does not change that.
  assert.equal(writeFor(app, "public", "articles"), null);
});

test("the write entry's index survives a round trip through the published document", () => {
  const projected = writeFor(app, "member", "articles");
  assert.ok(projected !== null);
  assert.deepEqual(projectedWriteOf(JSON.parse(JSON.stringify(projected)))?.index, INDEX);
});

test("the public submit declaration carries the index, and only where one is declared", () => {
  const face = projectPublish(app, [], { uid: "uid_owner", publishedAt: 1, email: OWNER }, null);
  const articles = entryOf(entryOf(face.config, "submit"), "articles");
  assert.deepEqual(entryOf(articles, "index"), INDEX);
});
