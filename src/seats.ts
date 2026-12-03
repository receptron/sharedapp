// The capacity a published document carries, so a host can tell a view how many seats are left.
// What the host does with it, and why absent is unknown, is in `view/seats.ts`.
import type { AuthoredApp } from "./publishManifest.js";
import type { Capacities } from "./view/seats.js";

/** The capacities of the collections in `cids`, for a document read by an audience that reaches
 *  those collections — absent when there are none, so an app without `capacity` publishes the
 *  document it published before this key existed.
 *
 *  Scoped to `cids` because audience is a place: a capacity is not a secret, but a document that
 *  names collections its readers never touch tells them about the app's other rooms. */
export const capacityFor = (app: AuthoredApp, cids: readonly string[]): { capacity?: Capacities } => {
  const wanted = new Set(cids);
  const entries = Object.entries(app.collections ?? {}).flatMap(([cid, config]) =>
    wanted.has(cid) && config.capacity !== undefined ? [[cid, config.capacity] as const] : [],
  );
  return entries.length === 0 ? {} : { capacity: Object.fromEntries(entries) };
};
