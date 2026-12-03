// `index` / `indexOf`: what publish refuses about a lighter copy, and what it projects for one.
//
// Every refusal is paired with the declaration one change away that publishes: a file of refusals
// is satisfied by a gate that refuses everything. Fixtures go through the real `AuthoredAppZ`.

import { test } from "node:test";
import assert from "node:assert/strict";

import { AuthoredAppZ, type AuthoredApp } from "../src/publishManifest.js";
import { COMPUTED_TYPES, type CollectionSchema } from "@mulmoclaude/core/collection";
import { publishProblems, schemaRefProblems } from "../src/publishChecks.js";
import { aclMatrix } from "../src/aclMatrix.js";
import { limitFor, normalizeViews } from "../src/appViews.js";
import { orderFieldOf } from "../src/collectionIndex.js";

const OWNER = "owner@mag.example";
const CIDS = [
  { cid: "articles", primaryKey: "id" },
  { cid: "article-index", primaryKey: "id" },
  { cid: "notes", primaryKey: "id" },
];

interface Draft {
  members: Record<string, Record<string, string>>;
  collections: Record<string, Record<string, unknown>>;
  participantRead?: string[];
  public: {
    enabled: boolean;
    read: string[];
    readPublished?: string[];
    submit: Record<string, Record<string, unknown>>;
  };
  views: Record<string, unknown>[];
}

/** A magazine whose front page lists the latest 200 articles off their index. Sound as built. */
function magazine(): Draft {
  return {
    members: { [OWNER]: { "*": "owner" } },
    collections: {
      articles: { submitOnly: true, index: { collection: "article-index", fields: ["title", "lede", "publishedAt"] } },
      "article-index": { indexOf: "articles" },
    },
    public: {
      enabled: true,
      read: ["articles", "article-index"],
      submit: {
        articles: {
          auth: "verifiedEmail",
          idFrom: "slug",
          idField: "slug",
          audience: "participant",
          stampField: "publishedAt",
          createFields: ["slug", "title", "lede", "prose", "publishedAt"],
          maxBytes: { prose: 60_000, title: 200, lede: 800 },
        },
      },
    },
    views: [
      {
        id: "public",
        audience: "public",
        path: "views/home.html",
        collections: ["article-index"],
        limit: { "article-index": 200 },
        article: { collection: "articles", title: "title", body: "prose", summary: "lede" },
      },
    ],
  };
}

const parse = (draft: Draft): AuthoredApp => AuthoredAppZ.parse({ aid: "app_mag", ...draft });

function problemsOf(change: (draft: Draft) => void = () => undefined): string[] {
  const draft = magazine();
  change(draft);
  return publishProblems(parse(draft), CIDS, OWNER);
}

function refuses(problems: string[], fragment: string): void {
  const bullets = problems.map((problem) => `  - ${problem}`).join("\n");
  assert.ok(
    problems.some((problem) => problem.includes(fragment)),
    `expected a problem mentioning ${JSON.stringify(fragment)}, got:\n${bullets || "  (none)"}`,
  );
}

const frontPage = (draft: Draft): Record<string, unknown> => {
  const [view] = draft.views;
  assert.ok(view !== undefined);
  return view;
};

// --- the listing --------------------------------------------------------------------------------

test("a magazine listing 200 articles off their index publishes", () => {
  assert.deepEqual(problemsOf(), []);
});

test("the same depth read straight off the articles is refused, and the refusal names the index", () => {
  refuses(
    problemsOf((draft) => {
      const view = frontPage(draft);
      view.collections = ["articles"];
      view.limit = { articles: 200 };
    }),
    "declare collections.articles.index",
  );
});

test("the index's cost counts only the fields the copy carries, and still has a ceiling", () => {
  // 200 x (200 + 800): the body is not in the copy, so it is not in the listing's bill.
  assert.deepEqual(problemsOf(), []);
  // 200 x (200 + 5,000) = 1,040,000 — over, and the advice is about the copy's caps.
  refuses(
    problemsOf((draft) => {
      const submit = draft.public.submit.articles;
      assert.ok(submit !== undefined);
      submit.maxBytes = { prose: 60_000, title: 200, lede: 5_000 };
    }),
    "the caps on the fields collections.articles.index carries",
  );
});

test("the article page may name a collection the view reads only through its index — and no other", () => {
  assert.deepEqual(problemsOf(), []);
  refuses(
    problemsOf((draft) => {
      draft.collections.notes = {};
      const view = frontPage(draft);
      view.collections = ["notes"];
      view.limit = {};
    }),
    "or its `index` has to be",
  );
});

// --- the pair -----------------------------------------------------------------------------------

test("refuses an index whose copy does not answer, and a copy whose source does not name it", () => {
  refuses(
    problemsOf((draft) => {
      draft.collections["article-index"] = {};
    }),
    'does not declare indexOf: "articles"',
  );
  refuses(
    problemsOf((draft) => {
      draft.collections.articles = {};
    }),
    "collections.articles.index does not name 'article-index'",
  );
});

test("refuses an index of itself, and one naming a collection that is not shared", () => {
  refuses(
    problemsOf((draft) => {
      draft.collections.articles = { index: { collection: "articles", fields: ["title"] } };
    }),
    "names its own collection",
  );
  refuses(
    problemsOf((draft) => {
      draft.collections.articles = { index: { collection: "ghost", fields: ["title"] } };
    }),
    "'ghost', which is not a shared collection",
  );
});

test("refuses a copy of a copy", () => {
  refuses(
    problemsOf((draft) => {
      draft.collections.notes = { indexOf: "article-index" };
      draft.collections["article-index"] = { indexOf: "articles", index: { collection: "notes", fields: ["title"] } };
    }),
    "declares both index and indexOf",
  );
});

// --- the copy takes no writes of its own ---------------------------------------------------------

test("refuses a key on the copy that only an ordinary write path reads", () => {
  refuses(
    problemsOf((draft) => {
      draft.collections["article-index"] = { indexOf: "articles", statusField: "status" };
    }),
    "collections.article-index.statusField is declared on an index",
  );
});

test("refuses a submission into the copy", () => {
  refuses(
    problemsOf((draft) => {
      draft.public.submit["article-index"] = { auth: "verifiedEmail", audience: "participant", createFields: ["title"] };
    }),
    "public.submit.article-index declares a submission into an index",
  );
});

// --- nobody reads the copy who may not read the source -------------------------------------------

test("refuses a public index of articles the public may not read", () => {
  refuses(
    problemsOf((draft) => {
      draft.public.read = ["article-index"];
    }),
    "A visitor may read 'article-index'",
  );
});

test("refuses a public index of articles the public reads only when published", () => {
  refuses(
    problemsOf((draft) => {
      draft.public.read = ["article-index"];
      draft.public.readPublished = ["articles"];
      draft.collections.articles = { ...draft.collections.articles, publishField: "published" };
    }),
    "may not read every row of 'articles'",
  );
});

test("refuses a participant read of the copy that the source does not grant", () => {
  refuses(
    problemsOf((draft) => {
      draft.public.read = [];
      draft.participantRead = ["article-index"];
    }),
    "A participant may read 'article-index'",
  );
  assert.deepEqual(
    problemsOf((draft) => {
      draft.public.read = [];
      draft.participantRead = ["article-index", "articles"];
    }).filter((problem) => problem.includes("may read 'article-index'")),
    [],
  );
});

test("refuses a member whose role reaches the copy but not the source", () => {
  refuses(
    problemsOf((draft) => {
      draft.public.read = [];
      draft.members["desk@mag.example"] = { "article-index": "viewer" };
    }),
    "members.desk@mag.example may read 'article-index' as viewer",
  );
  assert.deepEqual(
    problemsOf((draft) => {
      draft.members["desk@mag.example"] = { "*": "viewer" };
    }),
    [],
  );
});

test("a member with a role on the copy alone may read it when the source is open to every participant", () => {
  // The public reads every article here, and a member is at least that. Refusing them would be a
  // refusal of nothing.
  assert.deepEqual(
    problemsOf((draft) => {
      draft.members["desk@mag.example"] = { "article-index": "viewer" };
    }),
    [],
  );
  refuses(
    problemsOf((draft) => {
      draft.public.read = [];
      draft.members["desk@mag.example"] = { "article-index": "viewer" };
    }),
    "members.desk@mag.example may read 'article-index' as viewer",
  );
});

// --- live ---------------------------------------------------------------------------------------

test("refuses a public page watching the index of a collection the public submits into", () => {
  refuses(
    problemsOf((draft) => {
      frontPage(draft).live = ["article-index"];
    }),
    "the index of 'articles', which public.submit.articles lets the public write into",
  );
  assert.deepEqual(
    problemsOf((draft) => {
      draft.views.push({ id: "desk", audience: "member", path: "views/desk.html", collections: ["article-index"], live: ["article-index"] });
    }).filter((problem) => problem.includes(".live")),
    [],
  );
});

// --- the order ----------------------------------------------------------------------------------

test("a capped index is ordered by the source's stamp, which the copy has to carry", () => {
  const draft = magazine();
  assert.equal(orderFieldOf(parse(draft), "article-index"), "publishedAt");
  refuses(
    problemsOf((change) => {
      change.collections.articles = { submitOnly: true, index: { collection: "article-index", fields: ["title", "lede"] } };
    }),
    "does not carry it",
  );
  refuses(
    problemsOf((change) => {
      const submit = change.public.submit.articles;
      assert.ok(submit !== undefined);
      delete submit.stampField;
    }),
    "declares no public.submit.articles.stampField",
  );
});

test("the projection carries the index's cap with the source's stamp as its order", () => {
  const app = parse(magazine());
  const views = normalizeViews(app);
  assert.ok(views.ok);
  const [view] = views.views;
  assert.ok(view !== undefined);
  assert.deepEqual(limitFor(app, view, { cid: "article-index", scope: "all" }), {
    cid: "article-index",
    scope: "all",
    limit: { rows: 200, field: "publishedAt", paged: true },
  });
});

test("only an index's cap is paged: a capped source is the window it always was", () => {
  const app = parse({
    ...magazine(),
    views: [{ id: "public", audience: "public", path: "views/home.html", collections: ["articles"], limit: { articles: 10 } }],
  });
  const views = normalizeViews(app);
  assert.ok(views.ok);
  const [view] = views.views;
  assert.ok(view !== undefined);
  assert.deepEqual(limitFor(app, view, { cid: "articles", scope: "all" }).limit, { rows: 10, field: "publishedAt" });
});

// --- the ACL reading ----------------------------------------------------------------------------

test("the ACL matrix reads the copy as the rules do: no ordinary writes, the source's writers, the pair", () => {
  const matrix = aclMatrix(parse(magazine()));
  const copy = matrix.collections.find((row) => row.cid === "article-index");
  const source = matrix.collections.find((row) => row.cid === "articles");
  assert.ok(copy !== undefined && source !== undefined);
  // A participant submits an article, and the copy beside it rides on that submission.
  assert.deepEqual(
    copy.cells.participant.create.map((held) => held.rows),
    source.cells.participant.create.map((held) => held.rows),
  );
  assert.ok(copy.cells.participant.create.every((held) => held.basis.includes("collections.*.indexOf")));
  // A visitor writes no article, so writes no copy.
  assert.deepEqual(copy.cells.visitor.create, []);
  // The owner may write the copy alone: backfill and repair.
  assert.ok(copy.cells.owner.create.some((held) => held.rows === "all" && held.basis.includes("members")));
  // And every source write is held to the copy.
  // And every source write is held to the copy. Asked of cells that HAVE grants — `every` over none
  // is true, and the owner creates nothing in a `submitOnly` collection.
  for (const held of [source.cells.participant.create, source.cells.owner.update, source.cells.owner.delete]) {
    assert.ok(held.length > 0 && held.every((one) => one.conditions.includes("collections.*.index")));
  }
});

// --- the schemas the copy spans -----------------------------------------------------------------

function schemaWith(fields: Record<string, { required?: boolean }>): CollectionSchema {
  const declared: CollectionSchema["fields"] = { id: { type: "string", label: "ID", primary: true, required: true } };
  Object.entries(fields).forEach(([name, over]) => {
    declared[name] = { type: "string", label: name, ...over };
  });
  return { title: "t", icon: "star", primaryKey: "id", fields: declared };
}

const schemaProblemsOf = (
  copyFields: Record<string, { required?: boolean }>,
  sourceFields: Record<string, { required?: boolean }> = { title: {}, lede: {}, publishedAt: {}, prose: {} },
): string[] =>
  schemaRefProblems(parse(magazine()), [
    { cid: "articles", schema: schemaWith(sourceFields) },
    { cid: "article-index", schema: schemaWith(copyFields) },
  ]);

test("refuses a copy schema that requires a field the index does not carry, and accepts it optional", () => {
  // The copy holds title, lede and publishedAt; `prose` can never be on a copy row.
  refuses(schemaProblemsOf({ title: {}, prose: { required: true } }), "requires 'prose', which collections.articles.index.fields does not carry");
  assert.deepEqual(schemaProblemsOf({ title: { required: true }, prose: {} }), []);
});

test("the copy's primary key is required of nobody: it is the row's id", () => {
  assert.deepEqual(schemaProblemsOf({ title: {} }), []);
});

test("a required computed field asks nothing of a copy row: it is never stored", () => {
  // `derived` stands for core's whole set: the check reads `COMPUTED_TYPES` itself, not a list of its own.
  assert.ok(COMPUTED_TYPES.has("derived"));
  const schema = schemaWith({ title: {} });
  schema.fields.total = { type: "derived", label: "Total", formula: "1", required: true };
  const problems = schemaRefProblems(parse(magazine()), [
    { cid: "articles", schema: schemaWith({ title: {}, lede: {}, publishedAt: {}, prose: {} }) },
    { cid: "article-index", schema },
  ]);
  assert.deepEqual(problems, []);
  // The same name as a stored kind is still refused.
  refuses(schemaProblemsOf({ title: {}, total: { required: true } }), "requires 'total'");
});

test("refuses an indexed field the source does not declare, and accepts it declared", () => {
  refuses(schemaProblemsOf({ title: {} }, { title: {}, lede: {}, prose: {} }), "collections.articles.index.fields names 'publishedAt'");
  assert.deepEqual(schemaProblemsOf({ title: {} }, { title: {}, lede: {}, publishedAt: {}, prose: {} }), []);
});
