// SEATS LEFT, handed to a view: the capacity publish carries onto each audience's document, the
// host's reading of it against the counter, and the third argument the page's `onState` receives.
//
// The tests that matter most are about ABSENCE. A collection the host cannot vouch for is left out,
// and a page reads it as unknown — so every reading here must drop what it cannot vouch for rather
// than default it to 0 (which a page draws as "full") or to the capacity (which it draws as "open").

import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

import { AuthoredAppZ } from "../src/publishManifest.js";
import { projectApp, projectAppViews, type PublishStamp } from "../src/publishProject.js";
import { capacityFor } from "../src/seats.js";
import { readCapacities, seatsLeft, seatsOf } from "../src/view/seats.js";
import { viewParent, type ViewParentPorts } from "../src/view/parent.js";
import { VIEW_MESSAGE } from "../src/view/protocol.js";
import { publicViewBootstrap } from "../src/view/srcdoc.js";
import type { BridgeCells, Channel } from "../src/view/bridge.js";

const OWNER = "owner@event.jp";
const STAMP: PublishStamp = { uid: "uid_owner", email: OWNER, publishedAt: 1_760_000_000_000 };

/** A workshop: visitors sign up for `entries` (8 seats); staff keep `rooms` (2 seats) on their desk,
 *  and `notes`, which has no capacity at all. `backstage` has seats nobody's page reaches. */
const workshop = (overrides: Record<string, unknown> = {}) =>
  AuthoredAppZ.parse({
    aid: "app_seats",
    members: { [OWNER]: { "*": "owner" } },
    collections: { entries: { capacity: 8, submitOnly: true }, rooms: { capacity: 2 }, notes: {}, backstage: { capacity: 3 } },
    public: { enabled: true, read: [], submit: { entries: { auth: "verifiedEmail", emailField: "who", createFields: ["who"] } } },
    views: [{ id: "desk", audience: "member", path: "views/desk.html", collections: ["rooms", "notes"] }],
    ...overrides,
  });

const tierOf = (app: ReturnType<typeof workshop>, tier: "member" | "roster") => {
  const found = projectAppViews(app, STAMP).find((entry) => entry.tier === tier);
  if (found === undefined) throw new Error(`no ${tier} tier was projected`);
  return found.config;
};

// --- what publish carries ------------------------------------------------------------------------

test("config/public carries the seats of what a visitor submits to or reads, and nothing else", () => {
  assert.deepEqual(projectApp(workshop(), [], STAMP, null).config.capacity, { entries: 8 });
  const reading = workshop({
    public: { enabled: true, read: ["rooms"], submit: { entries: { auth: "verifiedEmail", emailField: "who", createFields: ["who"] } } },
  });
  assert.deepEqual(projectApp(reading, [], STAMP, null).config.capacity, { entries: 8, rooms: 2 });
});

test("a tier carries the seats of the collections its pages draw, and nothing else", () => {
  assert.deepEqual(tierOf(workshop(), "member").capacity, { rooms: 2 });
});

test("a participant page's collection the participant cannot read carries no capacity", () => {
  // `secret` has seats, but no rule lets a participant read it, so their view is projected without
  // it — and its capacity must not name it to them either. `entries` they reach as their own rows.
  const parsed = workshop({
    collections: { entries: { capacity: 8, submitOnly: true }, secret: { capacity: 3 } },
    public: { enabled: true, read: [], submit: { entries: { auth: "verifiedEmail", emailField: "who", createFields: ["who"] } } },
    views: [{ id: "mine", audience: "participant", path: "views/mine.html", collections: ["entries", "secret"] }],
  });
  const roster = tierOf(parsed, "roster");
  assert.deepEqual(
    roster.views.flatMap((view) => view.collections.map((scope) => scope.cid)),
    ["entries"],
  );
  assert.deepEqual(roster.capacity, { entries: 8 });
});

test("a document whose audience reaches no capacity collection carries no key at all", () => {
  // Absent, not `{}`: an app without capacity publishes the documents it published before.
  const plain = workshop({ collections: { entries: { submitOnly: true }, rooms: {}, notes: {} } });
  assert.equal("capacity" in projectApp(plain, [], STAMP, null).config, false);
  assert.equal("capacity" in tierOf(plain, "member"), false);
  assert.equal("capacity" in tierOf(workshop(), "roster"), false);
});

test("a cid that names something on Object.prototype is not a capacity collection", () => {
  assert.deepEqual(capacityFor(workshop(), ["constructor", "toString", "entries"]), { capacity: { entries: 8 } });
  assert.deepEqual(capacityFor(workshop(), []), {});
});

// --- what the host reads -------------------------------------------------------------------------

test("seats left are the capacity minus the count, never below zero", () => {
  assert.equal(seatsLeft(8, { count: 0 }), 8);
  assert.equal(seatsLeft(8, { count: 5, last: "x" }), 3);
  assert.equal(seatsLeft(8, { count: 8 }), 0);
  // An owner who lowered the capacity after seats were taken: full, not -2.
  assert.equal(seatsLeft(8, { count: 10 }), 0);
});

test("a counter that is missing or holds no count is unknown, never full and never open", () => {
  const inheritedCount: Record<string, unknown> = {};
  assert.ok(Reflect.setPrototypeOf(inheritedCount, { count: 1 }));
  for (const counter of [undefined, null, {}, { count: -1 }, { count: 1.5 }, { count: "3" }, { count: Number.NaN }, "3", 3, [1], inheritedCount]) {
    assert.equal(seatsLeft(8, counter), undefined, JSON.stringify(counter));
  }
  for (const capacity of [0, -1, 2.5, Number.NaN]) {
    assert.equal(seatsLeft(capacity, { count: 0 }), undefined, String(capacity));
  }
});

test("seats are handed over for every collection with a capacity and a readable counter", () => {
  const capacities = { entries: 8, rooms: 2, toString: 4 };
  assert.deepEqual(seatsOf(capacities, { entries: { count: 6 }, rooms: { count: 2 } }), { entries: 2, rooms: 0 });
  // An unread counter is left out — including one whose cid an object would inherit.
  assert.deepEqual(seatsOf(capacities, { entries: { count: 6 } }), { entries: 2 });
  assert.deepEqual(seatsOf({}, { entries: { count: 6 } }), {});
  // Only the counters the host actually read: one reachable through a prototype was never read.
  const inherited: Record<string, unknown> = {};
  assert.ok(Reflect.setPrototypeOf(inherited, { rooms: { count: 0 } }));
  assert.deepEqual(seatsOf(capacities, inherited), {});
});

test("a document's capacity map keeps only positive whole numbers", () => {
  assert.deepEqual(readCapacities({ entries: 8, rooms: 0, a: -1, b: 2.5, c: "8", d: null }), { entries: 8 });
  for (const value of [undefined, null, "8", 8, [], [8]]) {
    assert.deepEqual(readCapacities(value), {}, JSON.stringify(value));
  }
});

// --- the state message ---------------------------------------------------------------------------

const cells = (): BridgeCells => ({ pending: { value: null }, sending: { value: false }, readied: { value: false } });

const statesSent = (ports: Omit<ViewParentPorts, "channel" | "state" | "defect">) => {
  const posted: Record<string, unknown>[] = [];
  let handler: ((data: unknown) => void) | null = null;
  const channel: Channel = { post: (message) => posted.push(message), onMessage: (fn) => (handler = fn), close: () => {} };
  const answer = (data: unknown) => handler?.(data);
  const parent = viewParent(
    { channel: () => channel, state: () => ({}), defect: () => {}, ...ports },
    () => null,
    () => "nonce-1",
    cells(),
  );
  parent.receive({ type: VIEW_MESSAGE.ready, nonce: "nonce-1" });
  answer({ nonce: "nonce-1" });
  return { posted, parent };
};

test("seats ride with the state on the handshake and on every re-send, viewer or not", () => {
  let seats = { entries: 3 };
  const { posted, parent } = statesSent({ seats: () => seats });
  assert.deepEqual(posted[0], { type: VIEW_MESSAGE.state, collections: {}, seats: { entries: 3 } });
  // The counter moved; the host re-sends the state, and the page sees the new number.
  seats = { entries: 2 };
  parent.sendState();
  assert.deepEqual(posted[1]?.seats, { entries: 2 });

  const withViewer = statesSent({ seats: () => ({ entries: 3 }), mine: () => ({ entries: [] }) });
  assert.deepEqual(withViewer.posted[0], { type: VIEW_MESSAGE.state, collections: {}, viewer: { mine: { entries: [] } }, seats: { entries: 3 } });
});

test("a host that does not say, or has not read yet, sends no seats key at all", () => {
  for (const ports of [{}, { seats: () => undefined }]) {
    const { posted } = statesSent(ports);
    const [state] = posted;
    assert.ok(state !== undefined && state.type === VIEW_MESSAGE.state, "a state message was sent");
    assert.equal("seats" in state, false);
  }
});

// --- the page ------------------------------------------------------------------------------------

test("the page's onState receives the seats as its third argument, and `{}` when none came", () => {
  const listeners: ((event: Record<string, unknown>) => void)[] = [];
  const win: Record<string, unknown> = {
    addEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => {
      if (type === "message") listeners.push(handler);
    },
    removeEventListener: () => {},
  };
  const context = { window: win, parent: { postMessage: () => {} }, document: { currentScript: null } };
  vm.createContext(context);
  vm.runInContext(
    publicViewBootstrap("nonce-1")
      .replace(/^\s*<script>/u, "")
      .replace(/<\/script>\s*$/u, ""),
    context,
  );
  const view = win.__MC_APP_VIEW as { ready: () => void; onState: (callback: (...args: unknown[]) => void) => void };
  const seen: unknown[][] = [];
  view.onState((...args) => seen.push(args));
  view.ready();
  const port = { postMessage: () => {}, onmessage: null as unknown };
  for (const handler of listeners) handler({ source: context.parent, data: { type: VIEW_MESSAGE.channel }, ports: [port] });
  const onmessage = port.onmessage as (event: { data: unknown }) => void;

  onmessage({ data: { type: VIEW_MESSAGE.state, collections: { rooms: [] }, seats: { entries: 3 } } });
  onmessage({ data: { type: VIEW_MESSAGE.state, collections: {} } });

  // Compared through JSON: the objects were made in the frame's realm.
  assert.equal(
    JSON.stringify(seen),
    JSON.stringify([
      [{ rooms: [] }, {}, { entries: 3 }],
      [{}, {}, {}],
    ]),
  );
});
