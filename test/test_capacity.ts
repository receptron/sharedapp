// `collections.*.capacity`: declared, it reaches the rules unchanged, and publish knows which seat
// counters to create. Each acceptance is paired with the refusal beside it.

import { test } from "node:test";
import assert from "node:assert/strict";

import { aclMatrix } from "../src/aclMatrix.js";
import { appCountersPath, initialCounters, projectApp, type PublishStamp } from "../src/publishProject.js";
import { AuthoredAppZ } from "../src/publishManifest.js";

const OWNER = "owner@event.jp";
const STAMP: PublishStamp = { uid: "uid_owner", email: OWNER, publishedAt: 1_760_000_000_000 };

const app = (collections: Record<string, unknown>) => AuthoredAppZ.safeParse({ aid: "app_cap", members: { [OWNER]: { "*": "owner" } }, collections });

test("capacity takes a positive whole number and refuses anything else", () => {
  assert.equal(app({ entries: { capacity: 8 } }).success, true);
  [0, -1, 2.5, "8", null].forEach((value) => {
    assert.equal(app({ entries: { capacity: value } }).success, false, String(value));
  });
});

test("the published app document carries capacity where the rules read it", () => {
  const parsed = AuthoredAppZ.parse({ aid: "app_cap", members: { [OWNER]: { "*": "owner" } }, collections: { entries: { capacity: 8 }, open: {} } });
  assert.deepEqual(projectApp(parsed, [], STAMP, null).app.collections, { entries: { capacity: 8 }, open: {} });
});

test("publish creates one counter per capacity collection, at zero, and none for the others", () => {
  const parsed = AuthoredAppZ.parse({
    aid: "app_cap",
    members: { [OWNER]: { "*": "owner" } },
    collections: { entries: { capacity: 8 }, open: {}, seats: { capacity: 2 } },
  });
  assert.deepEqual(initialCounters(parsed), [
    { cid: "entries", doc: { count: 0 } },
    { cid: "seats", doc: { count: 0 } },
  ]);
  assert.deepEqual(initialCounters(AuthoredAppZ.parse({ aid: "app_cap", members: { [OWNER]: { "*": "owner" } }, collections: { open: {} } })), []);
  assert.equal(appCountersPath("app_cap"), "apps/app_cap/counters");
});

test("a writer's create in a capacity collection names capacity as a condition", () => {
  const parsed = AuthoredAppZ.parse({ aid: "app_cap", members: { [OWNER]: { "*": "owner" } }, collections: { entries: { capacity: 8 }, open: {} } });
  const conditionsOf = (cid: string) => aclMatrix(parsed).collections.find((row) => row.cid === cid)?.cells.owner.create[0]?.conditions ?? [];
  assert.deepEqual(conditionsOf("entries"), ["collections.*.capacity"]);
  assert.deepEqual(conditionsOf("open"), []);
});

test("every create grant cites capacity — writer, assignee and submission — and no update or delete does", () => {
  const STYLIST = "stylist@event.jp";
  const parsed = AuthoredAppZ.parse({
    aid: "app_cap",
    members: { [OWNER]: { "*": "owner" }, [STYLIST]: { entries: "assignee" } },
    collections: { entries: { capacity: 8, assigneeField: "staff" } },
    public: {
      enabled: true,
      submit: { entries: { auth: "verifiedEmail", emailField: "who", idFrom: "auth.uid", createFields: ["who"], selfDelete: undefined } },
    },
  });
  const row = aclMatrix(parsed).collections.find((entry) => entry.cid === "entries");
  assert.ok(row, "no row for entries");
  const creates = [row.cells.owner.create, row.cells.assignee.create, row.cells.visitor.create].map((grants) => grants.map((entry) => entry.rows));
  assert.deepEqual(creates, [["all", "submit"], ["own", "submit"], ["submit"]]);
  [row.cells.owner, row.cells.assignee, row.cells.visitor].forEach((cell) => {
    cell.create.forEach((entry) => {
      assert.ok(entry.conditions.includes("collections.*.capacity"), `${entry.rows} create does not cite capacity`);
    });
    [...cell.update, ...cell.delete].forEach((entry) => {
      assert.equal(entry.conditions.includes("collections.*.capacity"), false, `${entry.rows} update/delete cites capacity`);
    });
  });
});
