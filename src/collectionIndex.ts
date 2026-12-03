// `index` / `indexOf`: a lighter copy of a collection, and what publish refuses about one.
//
// A view pays for every field of every row it reads, because a rule cannot hide a field. So a
// listing of articles read straight off the articles pays for their bodies, and publish has to cap
// how deep it may go (`articleCostProblems`). `index` names a second collection carrying only the
// fields a listing draws, under the same ids, and the RULES keep it in step: a write to the source
// must leave a matching copy in the same commit, a delete takes the copy with it, and the copy
// cannot be written any other way (MulmoServer's `indexOk` / `indexPut` / `indexDrop`).
//
// What is left to publish is everything the rules would enforce silently:
//
// - THE PAIR. Each half names the other, or the rules refuse every write the declaration was meant
//   to allow, and say nothing about why.
// - THE COPY TAKES NO WRITES OF ITS OWN. The rules route an `indexOf` collection around every
//   ordinary write path, so anything declared there that only means something on those paths
//   would be a promise the rules never keep.
// - NOBODY READS THE COPY WHO MAY NOT READ THE SOURCE. The copy is a second place the same values
//   live, readable by its own declarations. A copy the public may read of rows only the roster may
//   read is a leak the author never meant, and nothing in the rules can see it: each collection's
//   reads are judged on their own.
//
// - THE SCHEMAS AGREE WITH THE COPY. A copy row holds the indexed fields and nothing else, and publish
//   scans every collection's rows against its schema. A copy schema that requires a field the index
//   does not carry refuses the next publish over rows nobody can mend — the rules let no write put
//   that field there. And an indexed field the source does not declare is a copy of nothing.
//
// The ORDER of a capped copy is `viewLimitProblems`' to refuse, beside every other cap with nothing
// to sort by; `orderFieldOf` below is the one answer both it and the projection read.
//
// Pure: the declaration in, lines out.

import { COMPUTED_TYPES, type CollectionSchema } from "@mulmoclaude/core/collection";
import { aclMatrix, type AclGrant, type AclRole } from "./aclMatrix.js";
import type { AuthoredApp, AuthoredCollectionConfig } from "./publishManifest.js";

/** One collection's declaration, read with `Object.hasOwn` because `constructor` and `toString`
 *  are legal collection names, and a plain index would hand back Object's own members. */
function configOf(app: AuthoredApp, cid: string): AuthoredCollectionConfig | undefined {
  const collections = app.collections;
  if (collections === undefined || !Object.hasOwn(collections, cid)) return undefined;
  return collections[cid];
}

/** The collection `cid` is the index OF, when the two declarations name each other. */
export function indexSourceOf(app: AuthoredApp, cid: string): string | undefined {
  const source = configOf(app, cid)?.indexOf;
  if (source === undefined || configOf(app, source)?.index?.collection !== cid) return undefined;
  return source;
}

/** The field a view's `limit` orders `cid` by: its own `stampField`, or — for an index — the
 *  source's, when the copy carries it. Undefined when there is none to order by. */
export function orderFieldOf(app: AuthoredApp, cid: string): string | undefined {
  const own = app.public?.submit?.[cid]?.stampField;
  if (own !== undefined) return own;
  const source = indexSourceOf(app, cid);
  if (source === undefined) return undefined;
  const stamp = app.public?.submit?.[source]?.stampField;
  return stamp !== undefined && (configOf(app, source)?.index?.fields ?? []).includes(stamp) ? stamp : undefined;
}

/** A cap on an index orders it by the SOURCE's stamp — the copy has no `public.submit` of its own —
 *  and the copy has to carry that field: Firestore leaves a row without the ordered field OUT of
 *  the query, so the capped list would be empty rather than short. */
export function indexOrderProblem(app: AuthoredApp, where: string, cid: string): string | undefined {
  const source = indexSourceOf(app, cid);
  if (source === undefined) return undefined;
  const stamp = app.public?.submit?.[source]?.stampField;
  if (stamp === undefined) {
    return (
      `${where} caps '${cid}', the index of '${source}', which declares no public.submit.${source}.stampField. An index is ordered by ` +
      `its source's stamp. Declare public.submit.${source}.stampField and list it in collections.${source}.index.fields, or drop the cap.`
    );
  }
  return (
    `${where} caps '${cid}', the index of '${source}', which is ordered by '${stamp}', and collections.${source}.index.fields does not ` +
    `carry it. Firestore leaves a row without the ordered field OUT of the query, so the capped list would be empty. Add '${stamp}' to the fields.`
  );
}

/** What an article listing reads: the articles themselves, or — when the view names it instead —
 *  their index, which pays only for the drawn fields the copy carries (`carried`). */
export function listingOf(app: AuthoredApp, collections: readonly string[], cid: string): { listed: string; carried: readonly string[] | undefined } {
  if (collections.includes(cid)) return { listed: cid, carried: undefined };
  const listed = collections.find((read) => indexSourceOf(app, read) === cid);
  if (listed === undefined) return { listed: cid, carried: undefined };
  return { listed, carried: configOf(app, cid)?.index?.fields };
}

/** The way out of an over-budget listing: a lighter copy, or — already reading one — smaller caps. */
export function cheaperListing(cid: string, listed: string): string {
  if (listed !== cid) return `Lower the limit, or the caps on the fields collections.${cid}.index carries.`;
  return (
    `Lower the limit or the caps, or read a lighter copy: declare collections.${cid}.index with the fields the listing draws, and list that ` +
    "collection in this view instead."
  );
}

/** A public page watching an index of a collection the public submits into. Every submission
 *  writes the copy in the same commit, so this is the N readers x N writers fan-out the direct watch
 *  is refused for, one collection over — exactly as through a `mirror`. */
export function indexLiveProblems(app: AuthoredApp, where: string, cid: string): string[] {
  const source = indexSourceOf(app, cid);
  if (source === undefined || app.public?.submit?.[source] === undefined) return [];
  return [
    `${where}.live names '${cid}', the index of '${source}', which public.submit.${source} lets the public write into — and every such ` +
      `write rewrites the index in the same commit. Watching it is the same N readers x N writers as watching '${source}': 1000 visitors ` +
      "watching 1000 submissions is 1,000,000 reads. Read it once when the page opens, and show the moving picture on the member page " +
      "/m/{slug}, whose readers the roster bounds.",
  ];
}

/** The keys an index collection may declare. Everything else on it is read only on the write
 *  paths the rules route it around, or narrows reads in a way the source does not. */
const INDEX_OWN_KEYS: readonly string[] = ["indexOf"];

const READER_ROLES: readonly string[] = ["owner", "editor", "viewer", "assignee"];

/** Every refusal about `index` / `indexOf` in this declaration. */
export function indexProblems(app: AuthoredApp, known: ReadonlySet<string>): string[] {
  return Object.entries(app.collections ?? {}).flatMap(([cid, config]) => [
    ...sourceProblems(app, cid, config, known),
    ...copyProblems(app, cid, config, known),
  ]);
}

/** The source half: `collections[cid].index`. */
function sourceProblems(app: AuthoredApp, cid: string, config: AuthoredCollectionConfig, known: ReadonlySet<string>): string[] {
  const target = config.index?.collection;
  if (target === undefined) return [];
  if (target === cid) {
    return [`collections.${cid}.index names its own collection: the copy is a SEPARATE collection, and as written no write can satisfy the rules.`];
  }
  if (!known.has(target)) {
    return [`collections.${cid}.index names '${target}', which is not a shared collection in this repository. Add its schema, or name one that exists.`];
  }
  const problems: string[] = [];
  if (configOf(app, target)?.indexOf !== cid) {
    problems.push(
      `collections.${cid}.index names '${target}', but collections.${target} does not declare indexOf: "${cid}". The rules accept a copy only ` +
        "when both halves name each other, so every write to this collection would be refused. Add the other half.",
    );
  }
  if (config.indexOf !== undefined) {
    problems.push(`collections.${cid} declares both index and indexOf. A copy of a copy is not kept in step by anything: index the source directly.`);
  }
  return problems;
}

/** The copy half: `collections[cid].indexOf`. */
function copyProblems(app: AuthoredApp, cid: string, config: AuthoredCollectionConfig, known: ReadonlySet<string>): string[] {
  const source = config.indexOf;
  if (source === undefined) return [];
  if (source === cid) {
    return [`collections.${cid}.indexOf names its own collection: an index is a copy of ANOTHER collection.`];
  }
  if (!known.has(source)) {
    return [`collections.${cid}.indexOf names '${source}', which is not a shared collection in this repository.`];
  }
  if (configOf(app, source)?.index?.collection !== cid) {
    return [
      `collections.${cid}.indexOf names '${source}', but collections.${source}.index does not name '${cid}'. The rules refuse every write to a ` +
        "copy its source does not name, so this collection could never hold a row.",
    ];
  }
  return [...ownWriteProblems(app, cid, config), ...readProblems(app, cid, source)];
}

function ownWriteProblems(app: AuthoredApp, cid: string, config: AuthoredCollectionConfig): string[] {
  const extra = Object.entries(config)
    .filter(([key, value]: [string, unknown]) => value !== undefined && !INDEX_OWN_KEYS.includes(key))
    .map(([key]) => key);
  const problems = extra.map(
    (key) =>
      `collections.${cid}.${key} is declared on an index. An index row is written only as the copy of its source, never through the paths ` +
      `that read ${key}, so it could never take effect. Declare it on collections.${config.indexOf ?? ""} instead, or remove it.`,
  );
  if (app.public?.submit !== undefined && Object.hasOwn(app.public.submit, cid)) {
    problems.push(
      `public.submit.${cid} declares a submission into an index. The rules refuse every write to an index that is not the copy of its ` +
        "source, so the form would refuse everyone who used it. Submit into the source; the copy follows.",
    );
  }
  return problems;
}

/** Every reader of the copy must be able to read the whole source. */
function readProblems(app: AuthoredApp, cid: string, source: string): string[] {
  const matrix = aclMatrix(app);
  const cellsOf = (target: string) => matrix.collections.find((row) => row.cid === target)?.cells;
  const copy = cellsOf(cid);
  const whole = cellsOf(source);
  if (copy === undefined || whole === undefined) return [];
  const strangers: AclRole[] = ["visitor", "participant"];
  const wider = strangers.filter((role) => copy[role].read.length > 0 && !whole[role].read.some(wholeRows));
  return [
    ...wider.map(
      (role) =>
        `A ${role} may read '${cid}', the index of '${source}', but may not read every row of '${source}'. The index holds those rows' ` +
        `${(configOf(app, source)?.index?.fields ?? []).join(", ")}, so it would show the ${role} what the source keeps from them. Read the ` +
        "index no more widely than the source, or open the source as widely.",
    ),
    // A member is on the roster, so whatever the source opens to a participant is open to them too.
    ...(whole.participant.read.some(wholeRows) ? [] : memberProblems(app, cid, source)),
  ];
}

const wholeRows = (grant: AclGrant): boolean => grant.rows === "all";

/** A member whose role reaches the copy but not the source — a role named on the copy alone. */
function memberProblems(app: AuthoredApp, cid: string, source: string): string[] {
  return Object.entries(app.members).flatMap(([email, roles]) => {
    const on = (target: string): string | undefined => (Object.hasOwn(roles, target) ? roles[target] : roles["*"]);
    const copyRole = on(cid);
    const sourceRole = on(source);
    if (copyRole === undefined || !READER_ROLES.includes(copyRole) || (sourceRole !== undefined && READER_ROLES.includes(sourceRole))) return [];
    return [
      `members.${email} may read '${cid}' as ${copyRole}, but not '${source}', of which it is the index. Give them a role on '${source}' ` +
        `as well, or none on '${cid}'.`,
    ];
  });
}

/** The two schemas an `index` spans, against the fields it names. Only where both schemas are known:
 *  a collection with no schema is `indexProblems`' to refuse. */
export function indexSchemaProblems(schemaOf: ReadonlyMap<string, CollectionSchema>, cid: string, config: AuthoredCollectionConfig): string[] {
  const index = config.index;
  const source = schemaOf.get(cid);
  const copy = index === undefined ? undefined : schemaOf.get(index.collection);
  if (index === undefined || source === undefined || copy === undefined) return [];
  const missing = index.fields.filter((field) => !Object.hasOwn(source.fields, field));
  const unfillable = Object.entries(copy.fields)
    .filter(([field, spec]) => spec.required === true && storedOnRow(field, spec.type, copy.primaryKey) && !index.fields.includes(field))
    .map(([field]) => field);
  return [
    ...missing.map(
      (field) =>
        `collections.${cid}.index.fields names '${field}', which the schema of '${cid}' does not declare. The copy would never hold it. ` +
        "Declare the field, or take it out of the index.",
    ),
    ...unfillable.map(
      (field) =>
        `The schema of '${index.collection}', the index of '${cid}', requires '${field}', which collections.${cid}.index.fields does not carry. ` +
        "A copy holds the indexed fields and nothing else, so every copy row would fail the next publish's record check and no write could " +
        `mend it. Make '${field}' optional in that schema, or add it to the index.`,
    ),
  ];
}

/** Whether a row must carry `field` itself. The primary key is filled from the document id, and a
 *  computed kind (core's `COMPUTED_TYPES`) is never stored — the record check skips both, so
 *  `required` on them asks nothing of a copy. */
const storedOnRow = (field: string, type: CollectionSchema["fields"][string]["type"], primaryKey: string): boolean =>
  field !== primaryKey && !COMPUTED_TYPES.has(type);
