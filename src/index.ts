// The shared-app compiler: `app.json` in, Firestore documents out — and what
// publish refuses before it writes any of them.
//
// WHY THIS IS ITS OWN REPOSITORY. It used to live in `@mulmoclaude/core`, which
// meant that every change to a shared app — a new key in `app.json`, a new
// check in the publish gate, a new field in a projected document — was a change
// to MulmoClaude, a CI run, a merge, and a HUMAN npm publish before the work
// could continue. In the 90 days before the split, 24 commits went that way,
// and MulmoClaude itself used none of this code: it neither writes nor reads a
// shared collection.
//
// WHAT IS NOT HERE: the collection RUNTIME. Discovery, the store, the Firestore
// backend and the host seam stay in `@mulmoclaude/core`, because MulmoClaude
// does use those. The line is "declaration to document"; anything that reads or
// writes a live collection is on the other side of it.
//
// WHO USES IT:
//   MulmoTerminal  compiles a repository's `app.json` and writes the documents
//                  (publish / unpublish are ITS operations, not ours)
//   MulmoServer    feeds this output to the Firestore rules emulator, which is
//                  the only test in either repository proving that what publish
//                  writes is what `firestore.rules` allows
//
// NOTHING HERE GRANTS ANYTHING. `firestore.rules` is the authority; these
// documents tell a page what exists so it can draw the controls that work, and
// let a refusal name itself instead of arriving as a bare permission error.
//
// PUBLISHED TO npm, and that is not the gate this module escaped. It was going
// to be a git ref — pin a sha, `prepare` builds on install, nobody publishes
// anything — and MulmoTerminal makes that impossible: it is itself an npm
// package (`npx mulmoterminal`) shipping `server/`, which imports this at
// runtime, so a git dependency would make every end user clone this repository
// and run `tsc` before their terminal starts. Releasing THIS is one package
// with no dependents to bump, no peer ranges and no e2e matrix; releasing
// `@mulmoclaude/core` was eight packages and a full CI run, and every
// `app.json` key paid it.
//
// Design: mulmoterminal `plans/refactor-shared-app-module.md`

// What an author may declare, and how it parses.
export { parseAuthoredApp } from "./authoredAppFile.js";
export {
  AuthoredAppZ,
  APP_ROLES,
  type AuthoredApp,
  type AuthoredCollectionConfig,
  type AuthoredMail,
  type AuthoredSubmit,
  type AuthoredAgent,
} from "./publishManifest.js";

// The pages an app shows, per audience: the declaration, where each audience's
// documents live, and what the parent page needs in order to query for them.
export {
  articleCid,
  normalizeViews,
  participantScope,
  viewDocId,
  writeFor,
  PUBLIC_VIEW_ID,
  RESERVED_VIEW_IDS,
  VIEW_AUDIENCES,
  VIEW_CONFIG_ID,
  VIEW_ID_PATTERN,
  VIEW_TIER,
  type AppViewConfigDoc,
  type ArticleFields,
  type NormalizedView,
  type NormalizedViewsResult,
  type ProjectedViewCollection,
  type ProjectedIndex,
  type ProjectedViewWrite,
  type ViewAudience,
  type ViewCap,
} from "./appViews.js";

// Authored -> written: one projection, and where each document lives. There is no deploy half any
// more — an app EXISTS (the host's `init` writes this projection minus the config and the `public`
// block) or it is PUBLISHED (which adds them). mulmoterminal `plans/feat-shared-app-no-staging.md`.
export {
  projectApp,
  projectAppViews,
  projectPublish,
  appViewTierPath,
  viewConfigDocId,
  appConfigPath,
  appCountersPath,
  appSchemasPath,
  initialCounters,
  type CounterDoc,
  APPS_COLLECTION,
  PUBLIC_CONFIG_DOC,
  APP_SLUGS_COLLECTION,
  appSlugDoc,
  type AppSlugDoc,
  type AppViewTier,
  type PublishedFace,
  type PublishStamp,
  type PublishedApp,
  type PublishedConfigDoc,
  type PublishedSchemaDoc,
} from "./publishProject.js";

// The version of the contract a publish writes, and what an authored floor may ask for. Read by
// mulmoserver from the documents themselves — the compiler and the renderer are released separately,
// so this is how a reader knows whether it may draw what it is looking at.
export { APP_PROTOCOL, APP_PROTOCOL_ARTICLE, APP_PROTOCOL_BASE, protocolFor, protocolOf, protocolWithin, type ProtocolVersion } from "./appProtocol.js";

// What publish refuses, and which live records a schema change would break — plus what it SAYS
// about a standing instruction without stopping for it.
export { publishProblems, agentWarnings, schemaRefProblems, bindsSubmitterIdentity, type PublishableCollection } from "./publishChecks.js";

// How an app's public page looks (`config/public.theme`) and where the host puts its banner.
export { pageThemeProjection, PublicThemeZ, BANNER_DOC, BANNER_MAX_BYTES, BANNER_PATH, BANNER_TYPES, type PageTheme } from "./pageTheme.js";

// The text a link to one row shows on a social network (`config/public.shareCard`).
export { shareCardProjection, type ShareCard } from "./shareCard.js";

// The copy a visitor forks from (`config/fork`), and the forker's app made of it.
export {
  FORK_SOURCE_DOC,
  forkViewDocId,
  projectForkSource,
  forkSourceProblems,
  forkFrom,
  type ForkSourceDoc,
  type ForkableApp,
  type ForkRequest,
  type ForkResult,
} from "./forkSource.js";

// The standing job a published app asks an agent sitting at it to do: the declaration, where each
// audience's brief is published, and what a reader is entitled to make of it.
export { agentsFor, agentCids, agentTierCids, AGENT_ID_PATTERN, AGENT_INSTRUCTION_MAX, RESERVED_AGENT_IDS, type ProjectedAgent } from "./appAgents.js";

// Who can do what, read off the declaration: every collection against every kind of reader, each
// cell naming the keys the rules decide it by.
export { aclMatrix, ACL_ROLES, type AclMatrix, type AclCollectionRow, type AclCell, type AclGrant, type AclRole, type AclRows } from "./aclMatrix.js";

// The capacity each audience's document carries, so a host can tell a view how many seats are left.
export { capacityFor } from "./seats.js";
