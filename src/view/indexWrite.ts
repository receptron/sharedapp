// What a page writes into a collection's `index` beside its own write, decided here so no host does.
//
// The rules hold the copy to the source in the SAME commit (MulmoServer's `indexOk` / `indexGone`):
// a create or update must leave a copy that matches, and a delete must take the copy with it. A
// host that writes the record alone is refused with a bare permission error, so the second write is
// not an option a host may skip — and every host would otherwise work out "which fields, which
// values" for itself. This is that answer, once.
//
// THE COPY IS UPDATED, NEVER REPLACED, on a correction or a move. It matched before the write (the
// rules refuse anything else), so applying the indexed subset of what moves leaves it matching
// after. A write that moves no indexed field writes no copy at all, which the rules accept: the copy
// it leaves behind already matches.

import type { ProjectedIndex } from "../appViews.js";
import { isRecord } from "./message.js";

/** The second write a judged intent carries: the indexed values it moves, or the copy's removal. */
export type IndexWrite = { cid: string; values: Record<string, string> } | { cid: string; remove: true };

/** A projected `index`, or undefined for anything that is not one. Strict on both keys: a copy
 *  named with no fields, or fields with no copy, is a write the rules would refuse. */
export const projectedIndexOf = (value: unknown): ProjectedIndex | undefined => {
  if (!isRecord(value) || typeof value.collection !== "string" || value.collection === "" || !Array.isArray(value.fields)) return undefined;
  const fields = value.fields.filter((field): field is string => typeof field === "string" && field !== "");
  if (fields.length === 0 || fields.length !== value.fields.length) return undefined;
  return { collection: value.collection, fields };
};

/** The declared fields of `record` and nothing else — what a new copy holds. A field the record
 *  does not carry is left out, as the rules require: absent from both. */
export const indexedRecord = (record: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(fields.filter((field) => Object.hasOwn(record, field)).map((field) => [field, record[field]]));

/** The intent's write to the copy, or undefined when the collection has none or nothing indexed moves. */
export const intentIndexWrite = (
  index: ProjectedIndex | undefined,
  intent: { kind: string; field?: string; to?: string; values?: Record<string, string> },
): IndexWrite | undefined => {
  if (index === undefined) return undefined;
  if (intent.kind === "withdraw") return { cid: index.collection, remove: true };
  const moved = intent.values ?? (intent.field !== undefined && intent.to !== undefined ? { [intent.field]: intent.to } : {});
  const values = Object.fromEntries(Object.entries(moved).filter(([field]) => index.fields.includes(field)));
  return Object.keys(values).length === 0 ? undefined : { cid: index.collection, values };
};
