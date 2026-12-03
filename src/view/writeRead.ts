import type { AuthoredMail } from "../publishManifest.js";
import type { ProjectedViewWrite } from "../appViews.js";
import { projectedIndexOf } from "./indexWrite.js";

// The `write` half of a tier's projection, READ BACK.
//
// `appViews.ts` emits these documents; this is the only place that reads one and does not trust
// it. Both are here for the reason the whole package exists: mulmoserver reads the document off
// Firestore, where anybody who has ever held a role could in principle have written it, and
// MulmoTerminal reads one the compiler has just produced in-process. Two readers, one question —
// and the answers must not differ, because the second is a PREVIEW of the first and a preview that
// accepts what production drops draws a control the rules will refuse.
//
// Nothing here grants anything. `firestore.rules` already allows every write these entries
// describe. What a strict read buys is a page that draws only the buttons that exist, and a
// refusal that can name itself instead of arriving as a permission error that names nothing.
//
// IT LIVES UNDER `view/` AND MUST STAY THERE. MulmoTerminal's headless preview serves this
// directory over loopback and nothing else — an allow-list built from `dist/view` — so a module
// here that imports a sibling of the directory is a 404 at load time, and the whole runtime fails
// to parse. What the browser then shows is a page that never readies, reported as the author's.
// The imports above are TYPES, which are erased; a runtime one would have to move too.
//
// mulmoterminal plans/feat-shared-app-member-write.md

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const stringsOf = (value: unknown): string[] => listOf(value).filter((entry): entry is string => typeof entry === "string");

/** `{ <current status>: [<status>...] }`, with anything unreadable dropped. */
const tableOf = (value: unknown): Record<string, string[]> | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const entries = Object.entries(value).map(([from, to]) => [from, stringsOf(to)] as const);
  return Object.fromEntries(entries.filter(([, to]) => to.length > 0));
};

const mailOf = (value: unknown): AuthoredMail | undefined => {
  if (!isRecord(value) || typeof value.toField !== "string" || !isRecord(value.on)) {
    return undefined;
  }
  const on = Object.entries(value.on).flatMap(([template, move]) => {
    if (!isRecord(move) || typeof move.to !== "string") {
      return [];
    }
    return [[template, { from: stringsOf(move.from), to: move.to }] as const];
  });
  return { toField: value.toField, on: Object.fromEntries(on), dataFields: stringsOf(value.dataFields) };
};

/** One collection's writable half.
 *
 *  Dropped rather than raised when it does not parse, and unlike a view's
 *  collections this is NOT all-or-nothing: a missing entry costs a button,
 *  which the page then reports as "not writable by this build" — where a
 *  missing dataset would have the page draw the wrong thing silently. */
/** The transition half, attached in place.
 *
 *  BOTH HALVES OR NEITHER: a status field with no table would offer every
 *  value, and a table with no field has nothing to write it to. */
const addTransitions = (write: ProjectedViewWrite, value: Record<string, unknown>): void => {
  const transitions = tableOf(value.transitions);
  if (typeof value.statusField !== "string" || value.statusField === "" || transitions === undefined) {
    return;
  }
  write.statusField = value.statusField;
  write.transitions = transitions;
  const mail = mailOf(value.mail);
  if (mail !== undefined) {
    write.mail = mail;
  }
};

const addAssignment = (write: ProjectedViewWrite, value: Record<string, unknown>): void => {
  if (typeof value.assigneeField !== "string" || value.assigneeField === "") {
    return;
  }
  write.assigneeField = value.assigneeField;
  // ONLY when the document actually carries one. An empty list here is not the
  // same as no list: absence is what tells `appCapability` that a projection
  // states no roles at all, and inventing `[]` makes it look role-scoped —
  // which on the roster tier refuses a participant's own-row transition before
  // the rules ever get to apply `ownRow`.
  if (Array.isArray(value.rowWriters)) {
    write.rowWriters = stringsOf(value.rowWriters);
  }
};

/** The withdrawal half.
 *
 *  Both keys are read here and only the first is required: an app with no
 *  contested slot declares no mirror, and a withdrawal there is one delete.
 *  An empty list is dropped rather than kept — it reads as "yes, they may" and
 *  means the opposite, and publish refuses it upstream for the same reason. */
/** The mirror, read back for whichever half carried it. Attached only beside a
 *  permission: on its own it names a collection nobody may reopen. */
const addMirror = (write: ProjectedViewWrite, value: Record<string, unknown>): void => {
  if (typeof value.withdrawMirror === "string" && value.withdrawMirror !== "") {
    write.withdrawMirror = value.withdrawMirror;
  }
};

const addWithdrawal = (write: ProjectedViewWrite, value: Record<string, unknown>): void => {
  // BOTH HALVES ARE READ, because they answer different READERS of the one
  // document: a writer deletes by role, and anybody else may still take away
  // the row they submitted. Returning after the first made a collection's staff
  // permission cancel the submitter's, which the rules never do.
  //
  // The STAFF half is a role and carries no statuses — see
  // `ProjectedViewWrite.writerDelete`. Read strictly as `true`: a document
  // carrying anything else says nothing, and a truthy read here would make
  // `"false"` a permission.
  let carried = false;
  if (value.writerDelete === true) {
    write.writerDelete = true;
    carried = true;
  }
  // The SUBMITTER's half. The field the rules read the current status from
  // comes with it and is NOT `addTransitions`' to supply: a collection that is
  // posted and deleted, never moved, declares no table and used to lose the
  // field on the way out — which left the reader a `selfDelete` naming statuses
  // it could not check any record against.
  //
  // Attached where the document carries it, and NOT required: a document
  // published before this change can carry `selfDelete` with no field, and
  // dropping the whole entry over it would answer the page `unknown-collection`
  // where the honest answer is `not-writable`. The capability grants nothing
  // without the field either way, so a lenient read here costs no control and
  // buys the better refusal.
  const selfDelete = stringsOf(value.selfDelete);
  if (selfDelete.length > 0) {
    if (typeof value.statusField === "string" && value.statusField !== "") {
      write.statusField = value.statusField;
    }
    write.selfDelete = selfDelete;
    carried = true;
  }
  if (!carried) {
    return;
  }
  addSeal(write, value);
  addMirror(write, value);
};

/** The seal, which is not a third half — it OVERRIDES the two above.
 *
 *  Read only where one of them was carried, exactly as `withdrawPart` emits it:
 *  a collection nobody may delete from has no control for the seal to narrow,
 *  and an entry that carried only this would be a page drawing nothing.
 *
 *  It BRINGS THE STATUS FIELD, and that is the half that is easy to lose. The
 *  field rides with `selfDelete` above, so a collection whose only permission
 *  is the staff one (`writerDelete`, which the rules answer from the ROLE and
 *  which therefore needs no status of its own) reaches this line with no field
 *  attached — and `judgeWithdraw` reads the record's current status before
 *  consulting the list, so the seal would be carried and never consulted.
 *
 *  Requiring the field rather than sealing without one: publish refuses that
 *  pair (`sealed` with no `statusField` seals nothing), and `sealed` is new
 *  enough that no already-deployed document can carry it malformed. If one ever
 *  did, the rules are still the authority — the delete is refused there, and
 *  the cost is a permission denial the page did not predict rather than a
 *  record that should not have gone. */
const addSeal = (write: ProjectedViewWrite, value: Record<string, unknown>): void => {
  const sealed = stringsOf(value.sealed);
  if (sealed.length === 0 || typeof value.statusField !== "string" || value.statusField === "") {
    return;
  }
  write.statusField = value.statusField;
  write.sealed = sealed;
};

/** The fields a submitter may CORRECT in their own row, per status.
 *
 *  A half of its own rather than part of `addWithdrawal`, because it is a different ask about the
 *  same row: one takes the row away, the other changes what is inside it while it stands where it
 *  is. An app may declare either without the other.
 *
 *  It brings the status field for the reason `selfDelete` does — the rules read the record's
 *  CURRENT status before consulting the map — and here the field is REQUIRED rather than lenient,
 *  which is the difference from that one: `selfDelete` predates the field riding along, so a
 *  document deployed before that change can carry the list without it and must still be read.
 *  Nothing has ever published this key without the field, and a map keyed by statuses that can
 *  never be matched is a set of controls that can only fail.
 *
 *  Entries whose value is an empty list are dropped: "you may edit, and the fields you may edit are
 *  none" reads as a permission and means the opposite. */
const addCorrection = (write: ProjectedViewWrite, value: Record<string, unknown>): void => {
  if (!isRecord(value.selfUpdate) || typeof value.statusField !== "string" || value.statusField === "") {
    return;
  }
  const byStatus = Object.entries(value.selfUpdate)
    .map(([status, fields]) => [status, stringsOf(fields)] as const)
    .filter(([, fields]) => fields.length > 0);
  if (byStatus.length === 0) {
    return;
  }
  write.statusField = value.statusField;
  write.selfUpdate = Object.fromEntries(byStatus);
};

/** What a correction may not touch, and how long its values may be.
 *
 *  Read as its own half rather than beside `selfUpdate`, because neither key belongs to the
 *  submitter's permission: `frozen` narrows a WRITER's correction too, and a collection may carry
 *  caps while granting corrections only by role — which is the ordinary blog, where the author
 *  edits their own article and no `selfUpdate` is declared at all.
 *
 *  Caps whose value is not a positive number are dropped rather than clamped. A cap is a refusal
 *  the page makes on the app's behalf, and inventing one out of a malformed document would refuse
 *  a write the rules allow — silently, since nothing else in the stack knows this key exists. */
const addCorrectionCaps = (write: ProjectedViewWrite, value: Record<string, unknown>): void => {
  const frozen = stringsOf(value.frozen);
  if (frozen.length > 0) {
    write.frozen = frozen;
  }
  if (!isRecord(value.maxBytes)) {
    return;
  }
  const caps = Object.entries(value.maxBytes).filter(
    (entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0,
  );
  if (caps.length > 0) {
    write.maxBytes = Object.fromEntries(caps);
  }
};

export const projectedWriteOf = (value: unknown): ProjectedViewWrite | null => {
  if (!isRecord(value) || typeof value.cid !== "string" || value.cid === "") {
    return null;
  }
  const write: ProjectedViewWrite = { cid: value.cid };
  // Each half attaches itself or does not, in one pass — a new one is a line
  // in this list rather than another statement in a function that is already
  // at its limit.
  for (const add of [addTransitions, addAssignment, addWithdrawal, addCorrection]) {
    add(write, value);
  }
  if (Array.isArray(value.writers)) {
    write.writers = stringsOf(value.writers);
  }
  // A collection with nothing writable is dropped rather than kept as an empty
  // entry: an entry is what a page draws a button from.
  if (Object.keys(write).length === 1) {
    return null;
  }
  // AFTER the test, and for the reason `correctCapsPart` is attached after the
  // emitter's — neither cap is a control, so neither may be what keeps an entry
  // alive. Same order on both sides, or the reader would keep a collection the
  // compiler dropped.
  addCorrectionCaps(write, value);
  const index = projectedIndexOf(value.index);
  if (index !== undefined) write.index = index;
  return write;
};

/** Every readable entry in a tier's `{tier}/config` document.
 *
 *  The `config` wrapper is here rather than at each call site so both hosts reach the same floor
 *  for a document that carries no `write` at all — a tier published before the roles existed, or
 *  one whose collections are all read-only. `[]` is the honest answer to that: nothing is
 *  writable, so no page draws a control. */
export const projectedWritesOf = (config: Record<string, unknown> | null | undefined): ProjectedViewWrite[] => {
  if (!isRecord(config)) return [];
  return listOf(config.write)
    .map(projectedWriteOf)
    .filter((entry): entry is ProjectedViewWrite => entry !== null);
};
