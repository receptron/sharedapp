// The kind table in `src/declarationKeys.ts` is only worth having if it cannot fall behind the
// schema. So the schema is WALKED, not listed: a key added to `AuthoredAppZ` without a kind fails
// here, and so does a kind left behind for a key that is gone.
//
// The second half pins every key that is NOT read by the rules, by kind. Those are the keys an
// author can misread as a restriction, so moving one between kinds — or adding one — should be a
// line in a diff someone reviews, not a side effect.

import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

import { byText } from "../src/byText.js";
import { DECLARATION_CONTAINERS, DECLARATION_KEYS, type DeclarationKeyKind } from "../src/declarationKeys.js";
import { AuthoredAppZ } from "../src/publishManifest.js";

interface Walked {
  keys: string[];
  containers: string[];
}

const childPath = (parent: string, key: string): string => (parent === "" ? key : `${parent}.${key}`);

/** The schemas one step inside `path`, when `path` (or its `*` / `[]` element) is a container. */
function childrenOf(inner: z.ZodType, path: string): { schema: unknown; path: string }[] | undefined {
  if (inner instanceof z.ZodObject && DECLARATION_CONTAINERS.includes(path)) {
    return Object.entries(inner.shape).map(([key, child]: [string, unknown]) => ({ schema: child, path: childPath(path, key) }));
  }
  if (inner instanceof z.ZodRecord && DECLARATION_CONTAINERS.includes(`${path}.*`)) return [{ schema: inner.valueType, path: `${path}.*` }];
  if (inner instanceof z.ZodArray && DECLARATION_CONTAINERS.includes(`${path}[]`)) return [{ schema: inner.element, path: `${path}[]` }];
  return undefined;
}

/** Every classified path under `path`: a container is descended into, anything else is one entry. */
function walk(schema: unknown, path: string, out: Walked): void {
  const inner = schema instanceof z.ZodOptional ? schema.unwrap() : schema;
  const children = inner instanceof z.ZodType ? childrenOf(inner, path) : undefined;
  if (children === undefined) {
    out.keys.push(path);
    return;
  }
  if (inner instanceof z.ZodObject) out.containers.push(path);
  children.forEach((child) => {
    walk(child.schema, child.path, out);
  });
}

const walked = (schema: z.ZodType): Walked => {
  const out: Walked = { keys: [], containers: [] };
  walk(schema, "", out);
  return out;
};

const missingFrom = (present: readonly string[], wanted: readonly string[]): string[] => wanted.filter((key) => !present.includes(key)).sort(byText);

test("every key of the authored declaration has a kind, and every kind names a key that exists", () => {
  const { keys } = walked(AuthoredAppZ);
  const classified = Object.keys(DECLARATION_KEYS);
  assert.deepEqual(missingFrom(classified, keys), [], "keys in AuthoredAppZ with no kind in DECLARATION_KEYS");
  assert.deepEqual(missingFrom(keys, classified), [], "kinds in DECLARATION_KEYS for keys AuthoredAppZ does not have");
});

test("every container is reached, so none silently stopped being walked into", () => {
  assert.deepEqual(missingFrom(walked(AuthoredAppZ).containers, DECLARATION_CONTAINERS), []);
});

test("the walk reports a key it has never seen", () => {
  const { keys } = walked(AuthoredAppZ.extend({ unclassified: z.string().optional() }));
  assert.deepEqual(missingFrom(Object.keys(DECLARATION_KEYS), keys), ["unclassified"]);
});

const keysOfKind = (kind: DeclarationKeyKind): string[] =>
  Object.entries(DECLARATION_KEYS)
    .filter(([, keyKind]) => keyKind === kind)
    .map(([key]) => key)
    .sort(byText);

test("the keys the rules do not read, pinned by kind", () => {
  assert.deepEqual(keysOfKind("drawn"), [
    "collections.*.writerDelete",
    "public.view.collections",
    "public.view.live",
    "shareCard",
    "views[].article",
    "views[].collections",
    "views[].limit",
    "views[].live",
    "views[].ownRead",
  ]);
  assert.deepEqual(keysOfKind("pageEnforced"), ["public.submit.*.maxBytes"]);
  assert.deepEqual(keysOfKind("notPermission"), [
    "agents[].collections",
    "agents[].id",
    "agents[].instruction",
    "agents[].watch",
    "aid",
    "aidEnv",
    "collections.*.aggregate",
    "name",
    "owner",
    "protocol",
    "public.view.path",
    "slug",
    "theme",
    "views[].id",
    "views[].path",
    "views[].title",
    "views[].type",
  ]);
});
