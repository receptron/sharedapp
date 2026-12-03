// HOW MANY SEATS ARE LEFT, read by the host from the published capacity and the counter — so a view
// can draw how many places remain.
//
// A collection declaring `capacity` is counted by `apps/{aid}/counters/{cid}`, a document the rules
// step up by one in the same commit as each create and refuse once it reaches the capacity (#82).
// The counter is world-readable; the capacity was not on any document a member or participant page
// reads, and a sandboxed view can read neither. So publish carries the capacity onto the document
// each audience already reads (`capacityFor` in `../seats.ts`), and the host reads the counter and hands the view the
// difference (`seatsOf`), the same way it hands over rows.
//
// THE ANSWER IS "SEATS LEFT", never the raw count: the view should not do the arithmetic the rules
// already did, and a count without its capacity is a number nobody can draw.
//
// ABSENT IS UNKNOWN. A collection with no entry has no capacity, or a counter nobody could read, or
// a host that does not say — and a page must draw none of those as full or as room. So every
// reading here drops what it cannot vouch for rather than defaulting it.
import { isRecord } from "./message.js";

/** A map as Firestore hands one over. An array is a record to `isRecord`, and its indices would read
 *  as collection names. */
const isMap = (value: unknown): value is Record<string, unknown> => isRecord(value) && !Array.isArray(value);

/** `{ <cid>: <capacity> }`, as the documents carry it. */
export type Capacities = Record<string, number>;

/** `{ <cid>: <seats left> }`, as a view is handed it. */
export type SeatsLeft = Record<string, number>;

const isCapacity = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0;
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
/** A document's `capacity` map, keeping only entries that are a positive whole number. Anything else
 *  — absent, malformed, a written-by-hand value — is no capacity at all, which is unknown. */
export const readCapacities = (value: unknown): Capacities =>
  isMap(value) ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => isCapacity(entry[1]))) : {};

/** Seats left for one collection, from its capacity and its counter document — or undefined when the
 *  counter is missing or does not hold a count. Never below zero: a counter past its capacity (an
 *  owner lowering `capacity` after seats were taken) is full, not negative. */
export const seatsLeft = (capacity: number, counter: unknown): number | undefined => {
  // OWN `count` only: a value reached through a prototype was never in the document.
  if (!isCapacity(capacity) || !isRecord(counter) || !Object.hasOwn(counter, "count") || !isCount(counter.count)) return undefined;
  return Math.max(0, capacity - counter.count);
};

/** Seats left for every collection with a capacity and a readable counter. `counters` is keyed by
 *  cid, holding each counter document's data as read (or nothing, when it was not). */
export const seatsOf = (capacities: Capacities, counters: Readonly<Record<string, unknown>>): SeatsLeft =>
  Object.fromEntries(
    Object.entries(capacities).flatMap(([cid, capacity]) => {
      const left = Object.hasOwn(counters, cid) ? seatsLeft(capacity, counters[cid]) : undefined;
      return left === undefined ? [] : [[cid, left] as const];
    }),
  );
