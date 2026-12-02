// `views[].title` — the name a page chooser shows instead of the view's id.
//
// The id is a document id and keeps its grammar; the title is free text beside it. What is pinned
// here is that a title travels from the declaration to every tier's projection unchanged, and that
// an app which declares none publishes exactly the documents it published before the key existed.

import { test } from "node:test";
import assert from "node:assert/strict";

import { AuthoredAppZ } from "../src/publishManifest.js";
import { normalizeViews } from "../src/appViews.js";
import { publishProblems } from "../src/publishChecks.js";
import { projectApp, projectAppViews } from "../src/publishProject.js";

const OWNER = "owner@salon.jp";
const STAMP = { publishedAt: 1_700_000_000_000, email: OWNER, uid: "u-owner" };
const CIDS = [{ cid: "records", primaryKey: "id" }];

const app = (views: Record<string, unknown>[], extra: Record<string, unknown> = {}) =>
  AuthoredAppZ.parse({ aid: "app_title", members: { [OWNER]: { "*": "owner" } }, collections: { records: {} }, views, ...extra });

const desk = (view: Record<string, unknown> = {}) => ({ id: "record", audience: "member", path: "views/record.html", collections: ["records"], ...view });
const board = (view: Record<string, unknown> = {}) => ({ id: "board", audience: "member", path: "views/board.html", collections: ["records"], ...view });

const memberViews = (views: Record<string, unknown>[]) => projectAppViews(app(views), STAMP).find((tier) => tier.audience === "member")?.config.views;

test("a title in any script parses and publishes", () => {
  const authored = app([desk({ title: "記録する" }), board()]);
  assert.deepEqual(publishProblems(authored, CIDS, OWNER), []);
  const normalized = normalizeViews(authored);
  assert.ok(normalized.ok);
  assert.equal(normalized.views[0]?.title, "記録する");
});

test("the member tier's projection carries each view's title beside its id", () => {
  assert.deepEqual(memberViews([desk({ title: "記録する" }), board({ title: "一覧" })]), [
    { id: "record", title: "記録する", collections: [{ cid: "records", scope: "all" }] },
    { id: "board", title: "一覧", collections: [{ cid: "records", scope: "all" }] },
  ]);
});

test("a view with no title projects without the key, beside one that has it", () => {
  const views = memberViews([desk({ title: "記録する" }), board()]);
  assert.deepEqual(views?.[1], { id: "board", collections: [{ cid: "records", scope: "all" }] });
});

test("an app that declares no title publishes the documents it published before the key existed", () => {
  const views = memberViews([desk(), board()]);
  assert.deepEqual(views, [
    { id: "record", collections: [{ cid: "records", scope: "all" }] },
    { id: "board", collections: [{ cid: "records", scope: "all" }] },
  ]);
  const normalized = normalizeViews(app([desk()]));
  assert.ok(normalized.ok);
  assert.equal("title" in (normalized.views[0] ?? {}), false);
});

test("the participant tier carries a title the same way", () => {
  const tiers = projectAppViews(app([{ id: "mine", audience: "participant", path: "views/mine.html", collections: ["records"], title: "自分の記録" }]), STAMP);
  assert.equal(tiers.find((tier) => tier.audience === "participant")?.config.views[0]?.title, "自分の記録");
});

test("the public page's projection carries its title, and omits the key without one", () => {
  const publicView = (view: Record<string, unknown>) => ({ id: "public", audience: "public", path: "views/home.html", collections: ["records"], ...view });
  const extra = { public: { enabled: true, read: ["records"] } };
  assert.equal(projectApp(app([publicView({ title: "ようこそ" })], extra), [], STAMP, null).config.view?.title, "ようこそ");
  assert.equal("title" in (projectApp(app([publicView({})], extra), [], STAMP, null).config.view ?? {}), false);
});

test("an empty or whitespace title is refused at the parser — it would print a blank line", () => {
  assert.throws(() => app([desk({ title: "" })]));
  assert.throws(() => app([desk({ title: "   " })]));
});

test("a title longer than one chooser line is refused, and one at the cap is accepted", () => {
  assert.throws(() => app([desk({ title: "あ".repeat(101) })]));
  assert.equal(app([desk({ title: "あ".repeat(100) })]).views?.[0]?.title, "あ".repeat(100));
});

test("the older `public.view` spelling does not take a title", () => {
  assert.throws(() =>
    AuthoredAppZ.parse({
      aid: "app_title",
      members: { [OWNER]: { "*": "owner" } },
      public: { view: { path: "v.html", collections: ["records"], title: "x" } },
    }),
  );
});

test("a title does not move the protocol stamp — an older reader ignores it", () => {
  const titled = projectAppViews(app([desk({ title: "記録する" })]), STAMP).find((tier) => tier.audience === "member")?.config.protocol;
  const plain = projectAppViews(app([desk()]), STAMP).find((tier) => tier.audience === "member")?.config.protocol;
  assert.equal(titled, plain);
});
