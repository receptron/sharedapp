// THE NEXT ROWS OF AN INDEX, past the window a view was handed.
//
// A view reads the latest `limit` rows of a collection and nothing else, so an index whose source
// keeps growing loses its oldest entries from the page while they still live at `/a/{slug}/{id}`.
// `page` is the way past that edge, and it is safe to hand a sandboxed document for two reasons
// pinned below: the page names only a collection and the id of a row it already has — the host
// builds the query — and only an index (a copy of a few declared fields) can be paged at all.

import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

import { viewBridge, type BridgeCells, type Channel } from "../src/view/bridge.js";
import { pagedCidsOf, readPageMessage, type PageAsk } from "../src/view/message.js";
import { VIEW_MESSAGE } from "../src/view/protocol.js";
import { publicViewBootstrap } from "../src/view/srcdoc.js";

const NONCE = "nonce-1";
const ready = { type: VIEW_MESSAGE.ready, nonce: NONCE };
const CONFIG = { submit: {}, paged: ["article-index"] };
const UNREAD = { known: false, rows: [], more: false };

const cells = (): BridgeCells => ({ pending: { value: null }, sending: { value: false }, readied: { value: false } });

const fakeChannel = () => {
  const posted: Record<string, unknown>[] = [];
  let handler: ((data: unknown) => void) | null = null;
  const channel: Channel = {
    post: (message) => posted.push(message),
    onMessage: (fn) => {
      handler = fn;
    },
    close: () => {},
  };
  return { channel, posted, send: (data: unknown) => handler?.(data) };
};

const ask = (fields: Record<string, unknown> = {}) => ({ type: VIEW_MESSAGE.page, requestId: "r1", cid: "article-index", after: "my-first-post", ...fields });

/** A bridge with the handshake already done, so a test can go straight to the ask. */
const opened = (ports: Partial<Parameters<typeof viewBridge>[0]>, config: Record<string, unknown> = CONFIG) => {
  const far = fakeChannel();
  const bridge = viewBridge(
    { channel: () => far.channel, submit: async () => ({ ok: true }), state: () => ({}), ...ports },
    () => config,
    () => NONCE,
    cells(),
  );
  bridge.receive(ready);
  far.send({ nonce: NONCE });
  far.posted.length = 0;
  return { bridge, far };
};

const answerIn = async (far: ReturnType<typeof fakeChannel>) => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  return far.posted.find((message) => message.type === VIEW_MESSAGE.pageResult);
};

// --- the parent ---------------------------------------------------------------------------------

test("the host is asked for the rows after the one the page names, and its rows go back", async () => {
  const asked: PageAsk[] = [];
  const { far } = opened({
    page: async (request) => {
      asked.push(request);
      return { rows: [{ id: "older", title: "Older" }], more: true };
    },
  });
  far.send(ask());
  assert.deepEqual(await answerIn(far), { type: VIEW_MESSAGE.pageResult, requestId: "r1", known: true, rows: [{ id: "older", title: "Older" }], more: true });
  assert.deepEqual(asked, [{ requestId: "r1", cid: "article-index", after: "my-first-post" }]);
});

test("the first page carries no cursor, and the end of the index is `more: false`", async () => {
  const asked: PageAsk[] = [];
  const { far } = opened({
    page: async (request) => {
      asked.push(request);
      return { rows: [], more: false };
    },
  });
  far.send(ask({ after: undefined }));
  assert.deepEqual(await answerIn(far), { type: VIEW_MESSAGE.pageResult, requestId: "r1", known: true, rows: [], more: false });
  assert.deepEqual(asked, [{ requestId: "r1", cid: "article-index" }]);
});

test("a host that does not page says nobody looked — never that the index has ended", async () => {
  const defects: unknown[] = [];
  const { far } = opened({ defect: (error) => defects.push(error) });
  far.send(ask());
  assert.deepEqual(await answerIn(far), { type: VIEW_MESSAGE.pageResult, requestId: "r1", ...UNREAD });
  assert.deepEqual(defects, [], "offering no port is a choice, not a defect");
});

test("a read that throws, synchronously or not, is still an answer, and the host hears of it", async () => {
  for (const page of [
    () => {
      throw new Error("no store");
    },
    () => Promise.reject(new Error("denied")),
  ]) {
    const defects: unknown[] = [];
    const { far } = opened({ page, defect: (error) => defects.push(error) });
    far.send(ask());
    assert.deepEqual(await answerIn(far), { type: VIEW_MESSAGE.pageResult, requestId: "r1", ...UNREAD });
    assert.equal(defects.length, 1);
  }
});

test("a host whose defect hook throws too still answers the page first", async () => {
  const { far } = opened({
    page: () => Promise.reject(new Error("denied")),
    defect: () => {
      throw new Error("the hook itself is broken");
    },
  });
  far.send(ask());
  const answered = await answerIn(far);
  assert.deepEqual(answered, { type: VIEW_MESSAGE.pageResult, requestId: "r1", ...UNREAD });
});

test("a collection this view may not page is refused, answered as a page, and the host is never asked", async () => {
  const asked: unknown[] = [];
  const port = async (request: PageAsk) => {
    asked.push(request);
    return { rows: [], more: false };
  };
  for (const [fields, config] of [
    [{ cid: "articles" }, CONFIG],
    [{}, { submit: {} }],
    [{ after: "a/b" }, CONFIG],
  ] as const) {
    const { far } = opened({ page: port }, config);
    far.send(ask(fields));
    assert.deepEqual(await answerIn(far), { type: VIEW_MESSAGE.pageResult, requestId: "r1", ...UNREAD }, JSON.stringify(fields));
  }
  assert.deepEqual(asked, []);
});

test("the rows go to the page that ASKED, not to one that arrived while the read was out", async () => {
  const asking = fakeChannel();
  const arriving = fakeChannel();
  const handed = [asking, arriving];
  let next = 0;
  let finish = (_rows: Record<string, unknown>[]) => {};
  const bridge = viewBridge(
    {
      channel: () => (handed[next++] ?? arriving).channel,
      submit: async () => ({ ok: true }),
      state: () => ({}),
      page: () =>
        new Promise((resolve) => {
          finish = (rows) => {
            resolve({ rows, more: false });
          };
        }),
    },
    () => CONFIG,
    () => NONCE,
    cells(),
  );
  bridge.receive(ready);
  asking.send({ nonce: NONCE });
  asking.posted.length = 0;
  asking.send(ask());
  await new Promise((resolve) => setTimeout(resolve, 0));

  bridge.restart();
  bridge.receive(ready);
  arriving.send({ nonce: NONCE });
  arriving.posted.length = 0;
  finish([{ id: "older" }]);

  assert.deepEqual(await answerIn(asking), { type: VIEW_MESSAGE.pageResult, requestId: "r1", known: true, rows: [{ id: "older" }], more: false });
  assert.equal(await answerIn(arriving), undefined, "the new page never asked");
});

test("a submission is still read as a submission once pages are routed first", async () => {
  const { far } = opened({ page: async () => ({ rows: [], more: false }) });
  far.send({ type: VIEW_MESSAGE.submit, requestId: "r2", cid: "secrets", values: {} });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(
    far.posted.find((message) => message.type === VIEW_MESSAGE.result),
    { type: VIEW_MESSAGE.result, requestId: "r2", ok: false, error: "unknown-collection" },
  );
  assert.equal(await answerIn(far), undefined);
});

// --- the reader ---------------------------------------------------------------------------------

test("a cursor that is not a document id is refused before it reaches a query", () => {
  for (const after of ["a/b", ".", "..", "__name__", "", "x".repeat(1501), 7, null]) {
    assert.deepEqual(readPageMessage(ask({ after }), CONFIG), { ok: false, reason: "invalid-page", requestId: "r1" }, `accepted ${JSON.stringify(after)}`);
  }
  // Firestore counts BYTES: `é` is two, `あ` three, `𝄞` four, so these are 1502, 1503 and 1504 bytes.
  for (const after of ["é".repeat(751), "あ".repeat(501), "𝄞".repeat(376)]) {
    assert.deepEqual(readPageMessage(ask({ after }), CONFIG), { ok: false, reason: "invalid-page", requestId: "r1" }, `${after.length} code units`);
  }
  for (const after of ["my-first-post", "uid123_2026-01-01", "a.b", "__x", "x".repeat(1500), "é".repeat(750), "𝄞".repeat(375), "あ".repeat(500)]) {
    assert.equal(readPageMessage(ask({ after }), CONFIG).ok, true, `refused ${after}`);
  }
  assert.deepEqual(readPageMessage(ask({ cid: "" }), CONFIG), { ok: false, reason: "invalid-page", requestId: "r1" });
  assert.deepEqual(readPageMessage(ask({ cid: 3 }), CONFIG), { ok: false, reason: "invalid-page", requestId: "r1" });
});

test("only a listed collection is read, and nothing on the object prototype counts as one", () => {
  assert.equal(readPageMessage(ask(), CONFIG).ok, true);
  for (const cid of ["articles", "constructor", "toString"]) {
    assert.deepEqual(readPageMessage(ask({ cid }), CONFIG), { ok: false, reason: "unknown-collection", requestId: "r1" }, cid);
  }
  assert.deepEqual(readPageMessage(ask(), null), { ok: false, reason: "unknown-collection", requestId: "r1" });
  assert.deepEqual(readPageMessage(ask(), { paged: [] }), { ok: false, reason: "unknown-collection", requestId: "r1" });
});

test("a page with nobody waiting is not answered, and one that is not a page falls through", () => {
  const notOne = { ok: false, reason: "not-a-page", requestId: "" };
  assert.deepEqual(readPageMessage({ type: VIEW_MESSAGE.page, cid: "article-index" }, CONFIG), notOne);
  assert.deepEqual(readPageMessage({ ...ask(), requestId: "" }, CONFIG), notOne);
  assert.deepEqual(readPageMessage({ type: VIEW_MESSAGE.lookup, requestId: "r1", cid: "article-index", key: "k" }, CONFIG), notOne);
  assert.deepEqual(readPageMessage("page", CONFIG), notOne);
});

// --- what a host offers -------------------------------------------------------------------------

test("the paged collections are read off either shape a view is published in", () => {
  // The public page: a `limit` map keyed by cid.
  assert.deepEqual(
    pagedCidsOf({
      collections: ["article-index", "notes"],
      limit: { "article-index": { rows: 50, field: "at", paged: true }, notes: { rows: 5, field: "at" } },
    }),
    ["article-index"],
  );
  // A tier view: each collection carries its own cap.
  assert.deepEqual(
    pagedCidsOf({
      collections: [
        { cid: "article-index", scope: "all", limit: { rows: 50, field: "at", paged: true } },
        { cid: "notes", scope: "all", limit: { rows: 5, field: "at" } },
        { cid: "mine", scope: "own" },
      ],
    }),
    ["article-index"],
  );
});

test("nothing malformed is offered for paging", () => {
  for (const view of [
    null,
    "view",
    3,
    {},
    { limit: "x" },
    { limit: { a: { paged: "true" } } },
    { limit: { a: null } },
    { collections: [null, { cid: 3, limit: { paged: true } }] },
  ]) {
    assert.deepEqual(pagedCidsOf(view), [], JSON.stringify(view));
  }
});

// --- the page -----------------------------------------------------------------------------------

test("the page calls it as `view.page`, with or without a cursor, and settles on the answer", async () => {
  const posted: Record<string, unknown>[] = [];
  const listeners: ((event: Record<string, unknown>) => void)[] = [];
  const win: Record<string, unknown> = {
    addEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => {
      if (type === "message") listeners.push(handler);
    },
    removeEventListener: () => {},
  };
  const context = { window: win, parent: { postMessage: (message: Record<string, unknown>) => posted.push(message) }, document: { currentScript: null } };
  vm.createContext(context);
  vm.runInContext(
    publicViewBootstrap(NONCE)
      .replace(/^\s*<script>/u, "")
      .replace(/<\/script>\s*$/u, ""),
    context,
  );

  const view = win.__MC_APP_VIEW as { ready: () => void; page: (cid: string, after?: string) => Promise<unknown> };
  view.ready();
  const first = view.page("article-index");
  const next = view.page("article-index", "my-first-post");

  const port = { postMessage: (message: Record<string, unknown>) => posted.push(message), onmessage: null as unknown };
  for (const handler of listeners) handler({ source: context.parent, data: { type: VIEW_MESSAGE.channel }, ports: [port] });

  const sent = posted.filter((message) => message.type === VIEW_MESSAGE.page);
  assert.equal(sent.length, 2);
  const [plain, cursored] = sent;
  assert.ok(plain !== undefined && cursored !== undefined);
  assert.equal(plain.cid, "article-index");
  assert.equal("after" in plain, false, "no cursor is sent as no key, not as undefined");
  assert.equal(cursored.after, "my-first-post");

  const onmessage = port.onmessage as (event: { data: unknown }) => void;
  onmessage({ data: { type: VIEW_MESSAGE.pageResult, requestId: plain.requestId, known: true, rows: [{ id: "a" }], more: true } });
  onmessage({ data: { type: VIEW_MESSAGE.pageResult, requestId: cursored.requestId, known: false, rows: "not rows" } });
  // Field by field: the object settles INSIDE the vm, and a structural comparison across realms
  // fails on the prototype rather than on anything this test is about.
  const one = (await first) as { known: boolean; rows: { id: string }[]; more: boolean };
  assert.equal(one.known, true);
  assert.equal(one.rows[0]?.id, "a");
  assert.equal(one.more, true);
  const two = (await next) as { known: boolean; rows: unknown[]; more: boolean };
  assert.equal(two.known, false);
  assert.equal(two.rows.length, 0, "rows that are not a list arrive as an empty one");
  assert.equal(two.more, false);
});
