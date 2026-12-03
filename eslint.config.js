import js from "@eslint/js";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";
import security from "eslint-plugin-security";

// Severity policy lives in its own file so it can be tested — see its header for what that buys.
import { enforced } from "./eslint.severity.js";

// Per-file entries further down come in three kinds, and the kind is the point. An `off` says the
// rule is WRONG about that file and carries the reason. A `warn` is debt: the finding stays on
// screen while a file not listed is held at error, and the entry is deleted once its file reaches
// zero — the rule then holds it there. An `error` with a ceiling is a RATCHET: the file may shrink
// and may not grow, and the number lives in the rule where CI checks it.
export default tseslint.config(
  { ignores: ["dist/", "node_modules/"] },
  {
    // A disable comment that no longer suppresses anything names a rule as the reason for the code
    // below it, and that reason has stopped being true. ESLint reports these at warn by default,
    // which is how one survives; at error it has to be narrowed the day it goes stale.
    linterOptions: { reportUnusedDisableDirectives: "error" },
  },
  enforced(js.configs.recommended),
  ...tseslint.configs.strict.map(enforced),
  enforced(sonarjs.configs.recommended),
  enforced(security.configs.recommended),
  {
    rules: {
      // `const { secret, ...rest } = obj` drops a field by construction — the named sibling is the
      // point, not dead code. `^__` is the same idea spelled for a positional drop.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^__", ignoreRestSiblings: true }],
      // `as` casts, which CLAUDE.md forbids ("MUST use type guards instead"). A cast asserts a type
      // the compiler could not prove; a guard PROVES it, and the difference shows up at runtime on
      // the data you least control — which here is an authored `app.json` and a message from a
      // sandboxed frame.
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      // Size and complexity guards. Counted without comments, which matters in this repo more than
      // most: the header block of a `src/*.ts` file is its design doc, so a long file here is
      // usually one that explains itself rather than one that does too much.
      "max-lines": ["error", { max: 600, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true, IIFEs: true }],
      complexity: ["error", 20],
      "max-depth": ["error", 4],
      "max-params": ["error", 6],
      "max-nested-callbacks": ["error", 4],
      // `== null` is the one loose comparison worth keeping: it asks "null or undefined" in one
      // test, which is exactly the question `exactOptionalPropertyTypes` makes worth asking.
      eqeqeq: ["error", "always", { null: "ignore" }],
      // This package is a pure projection library — no I/O, no clock, and no output. A `console`
      // call in `src/` is a leftover, not a feature. `scripts/` is the opposite; see its block.
      "no-console": "error",
      "prefer-const": "error",
      "no-var": "error",
    },
  },
  {
    // Rules that are WRONG about this code rather than inconvenient, off with the reason. Each is
    // global because the shape it flags is how the whole package is written.
    rules: {
      // Fires on every `fields[name]` — and reading a declared collection's schema by the field
      // name the author wrote is the job. The prototype-pollution case this rule gestures at is
      // handled where it actually lives: `Object.hasOwn` / `Map` at the lookups that take a
      // caller-supplied key (see `publishChecks.ts`), which the rule cannot tell apart from the rest.
      "security/detect-object-injection": "off",
      // Every path here is one this repository's own tooling produced — argv, an env var CI sets,
      // `git ls-files`, `tsc --listFilesOnly`, `import.meta.url`, or a directory listing. None is
      // taken from the CONTENTS of a document being processed, and that is the property worth
      // holding: an `app.json` or a `schema.json` must never be able to steer a read. Stated as
      // the invariant rather than as a list of the call sites, because the list was falsified
      // twice by call sites that were perfectly safe, while the invariant only goes false when a
      // genuinely dangerous read is written.
      "security/detect-non-literal-fs-filename": "off",
      // One finding, in `check-pack.ts`'s `satisfied`. `collect` walks the VALUES of `exports`, so
      // what reaches the regexp is an export TARGET (`"dist/view/*.js"`), never the subpath key
      // that pointed at it. The literal halves go through `escapeRegExp`; the only thing not
      // escaped is the `*` the author wrote, which is the whole point of the pattern.
      "security/detect-non-literal-regexp": "off",
      // A quantifier inside a quantifier is a shape rather than a judgement call, so this one stays
      // at error where `recommended` ships it at warn.
      "security/detect-unsafe-regex": "error",
      // Duplicates `@typescript-eslint/no-unused-vars` without its options, so it re-reports the
      // `__dropped` / `__firstAt` rest-and-drop bindings that the configured `^__` pattern allows.
      // One rule owns unused bindings; this is the one that cannot be told about the convention.
      "sonarjs/no-unused-vars": "off",
    },
  },
  {
    // `src/` must not need `@types/node`, so node globals are NOT declared globally. `scripts/` is
    // the opposite: it only ever runs under `node` in CI, so declare exactly what it uses rather
    // than pull in a `globals` dependency for one file.
    files: ["scripts/**/*.{mjs,ts}"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly", URL: "readonly" },
    },
    rules: {
      // These scripts are release gates run by a human or by CI, and what they print IS the result.
      "no-console": "off",
      // One finding, in `check-pack.ts`: it runs `tar` to list the tarball, from PATH, because
      // there is no portable absolute path for it.
      "sonarjs/no-os-command-from-path": "off",
    },
  },
  {
    // Type-aware lint, everywhere a tsconfig reaches — which is now `scripts/` too, since the
    // report that counts unchecked files must not be one. `scripts/**/*.mjs` is deliberately not
    // here: no project holds a `.mjs`, so naming it would only produce parse errors.
    files: ["src/**/*.ts", "test/**/*.ts", "scripts/**/*.ts"],
    languageOptions: {
      parser: tseslint.parser,
      // `projectService` rather than naming each tsconfig: with an explicit `project` list,
      // `eslint --fix` CRASHES on any file where a fix was applied — the re-lint of the modified
      // text sends TypeScript 6.0.3 into `getModuleSpecifiers` with no path, and it throws from
      // inside whichever type-aware rule asked for a type name (measured: 8 files, and turning the
      // named rule off only moved the crash to the next one). The project service is the path that
      // handles a file whose content is not what is on disk, which is exactly the fix pass.
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // The promise family. A missing `await` makes a rejection vanish and the call look like it
      // succeeded; an async callback handed to an API that ignores the returned promise does the
      // same. `node:test`'s `test()` returns a promise the runner already owns, which is what the
      // allowlist says — without it this rule reports every case in the suite and nothing else.
      "@typescript-eslint/no-floating-promises": [
        "error",
        { allowForKnownSafeCalls: [{ from: "package", package: "node:test", name: ["test", "it", "describe", "suite"] }] },
      ],
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/require-await": "error",
      // The `any` family — all five at zero. They catch what `no-explicit-any` cannot: an `any`
      // that arrives from OUTSIDE (a parsed `app.json`, a message from a sandboxed frame) and then
      // type-checks against every use it reaches. Zero is the state worth defending here, because
      // untyped input is this package's entire input.
      "@typescript-eslint/no-unsafe-argument": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-call": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/no-unsafe-return": "error",
      // A template that turns an object into the literal text "[object Object]" — a wrong value
      // that travels instead of throwing, and these documents are read by rules, not by people.
      "@typescript-eslint/no-base-to-string": "error",
      "@typescript-eslint/restrict-template-expressions": "error",
      // `??` where `||` would swallow "" and 0. A declared field name is a string that can be
      // empty, so the two are not interchangeable anywhere in this package.
      "@typescript-eslint/prefer-nullish-coalescing": "error",
      "@typescript-eslint/strict-boolean-expressions": "error",
      "@typescript-eslint/no-unnecessary-condition": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/no-confusing-void-expression": "error",
      // A `switch` over `APP_ROLES` or a message `type` that grows a case and does not grow its
      // handler is a projection that silently omits one.
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      // Type-aware sonarjs, all at zero and each catching something no syntactic rule can.
      "sonarjs/different-types-comparison": "error",
      "sonarjs/no-misleading-array-reverse": "error",
      "sonarjs/no-useless-intersection": "error",
      "sonarjs/deprecation": "error",
      "sonarjs/void-use": "error",
    },
  },
  {
    // Tests build values the types forbid on purpose: a malformed `app.json`, a message missing the
    // field the parser is supposed to demand, a partial stub for a big interface. Asserting there
    // is the subject of the test rather than a hole in the package — and `AuthoredAppZ` still runs
    // over every fixture that stands for a real declaration, which is the check that matters.
    files: ["test/**/*.ts"],
    rules: { "@typescript-eslint/consistent-type-assertions": "off" },
  },
  {
    // "*" is not laxity: a sandboxed srcdoc frame has an OPAQUE origin, so no origin string would
    // address it. What makes it safe is that the message carries nothing — everything after the
    // handover travels on the port. The reason is written at the call site too; this rule cannot
    // see it, and no rewrite would satisfy it.
    files: ["src/view/channel.ts"],
    rules: { "sonarjs/post-message": "off" },
  },
  {
    // `performed` / `attempted` wrap a call that may throw SYNCHRONOUSLY on its way to returning a
    // promise, so the channel's message handler is not taken down by one. The rule's advice — await
    // it inside the `try` — is the one thing they must not do: the port is called in the CURRENT
    // tick, and an extra turn is the lost request they exist to prevent.
    files: ["src/view/parent.ts"],
    rules: { "sonarjs/no-try-promise": "off" },
  },
  {
    // These run the srcdoc bootstrap under `node:vm` — evaluating the injected script IS the
    // test, and it is the only way to prove what the frame's own code does with a message.
    files: ["test/test_seats.ts", "test/test_viewGesture.ts", "test/test_viewLookup.ts", "test/test_viewNotice.ts", "test/test_viewOpen.ts", "test/test_viewPage.ts"],
    rules: { "sonarjs/code-eval": "off" },
  },
  {
    // OFF, because this file's whole purpose is to call the bare `.sort()` this rule forbids and
    // assert `byText` orders identically. Satisfying the rule here would delete the comparison —
    // there is no way to check a comparator against the default without invoking the default.
    files: ["test/test_byText.ts"],
    rules: { "sonarjs/no-alphabetical-sort": "off" },
  },

  // ---------------------------------------------------------------------------------------------
  // DEBT AND RATCHETS. `warn` entries are debt: the rule is at `error` for every file not listed,
  // and the entry goes when its file reaches zero. `error` entries with a ceiling are ratchets —
  // see the note on the size guards below. No entry carries a count: the count of the day is what
  // `yarn lint` prints, and one written here is a number nothing checks.
  // ---------------------------------------------------------------------------------------------
  {
    // NOT debt, in the sense that paying it would be a bug — kept at `warn` rather than `off` only
    // so a genuinely redundant condition written later is still visible. In both files the rule is
    // right about the TYPES and wrong about the values:
    //
    // `publishChecks.ts` — every finding is `schema.fields ?? {}` or its optional chain.
    // `CollectionSchema` declares `fields` present, and these schemas are JSON read off disk from
    // an app repository. One with `fields: null` reached this gate and killed the whole run, which
    // is the crash `scripts/check-apps.ts` now contains per app. The type is a claim about the
    // data and the data has already broken it. Removing the `??` reinstates the crash.
    //
    // `parent.ts` — `closed` is set inside `written()`, a callback the HOST calls when the record
    // is written. TypeScript's control flow does not follow a mutation made through a callback it
    // handed elsewhere, so it reads `closed` as still false after the await; the host contract says
    // otherwise, and the suite drives that path. Deleting the branch would drop a real case.
    files: ["src/publishChecks.ts", "src/view/parent.ts"],
    rules: { "@typescript-eslint/no-unnecessary-condition": "warn" },
  },
  {
    // OFF for the suite, because the rule is wrong about this code rather than inconvenient. Every
    // finding is a STUB standing in for an async seam — `submit: async () => ({ ok: true })` against
    // `(pending) => Promise<{ ok }>`. The seam's type demands a promise, so `async` cannot simply be
    // dropped; `() => Promise.resolve(…)` says the same thing with more syntax and no more safety.
    // A stub that awaits nothing is what a stub IS. Still an error in `src/`, where an `async` that
    // never awaits is worth knowing about.
    files: ["test/**/*.ts"],
    rules: { "@typescript-eslint/require-await": "off" },
  },
  {
    // `"1.2.3.4"` is not an address here: it is the fixture for "four numbers is not a version",
    // sitting in a list beside `"1.2"`, `"v1.2.3"` and `"beta"`. Any other quad reads as an address
    // to this rule too, so there is no fixture that both makes the point and passes.
    files: ["test/test_appProtocol.ts"],
    rules: { "sonarjs/no-hardcoded-ip": "off" },
  },
  // The four size guards below are RATCHETS, not exemptions. Each is an `error` whose ceiling is
  // what the file measures today, so the file may shrink and may not grow — and the number is the
  // rule's own `max`, which CI checks, rather than a count in a comment that nothing checks. The
  // previous form carried `// 863` and `// 1479` beside files that measured 1301 and 1500.
  //
  // RAISED IN THE CHANGE THAT GROWS THE FILE, which is the whole mechanism: 1301 -> 1303 and
  // 1500 -> 1533 for `article.byline` (#66), where the byline joined the two lists an article's
  // drawn fields are enumerated in and brought its own refusals with it. A ratchet that could not
  // be raised would not be a ratchet, it would be a freeze — what it buys is that the growth is a
  // line in a diff somebody approves rather than something nobody sees.
  //
  // It went red on `main` rather than on the PR because the two changes never met: #67 pinned these
  // at what the files measured, and #66 was already green against the base before that pin. Nothing
  // is wrong with either — it is the ordinary shape of a ratchet landing beside a feature.
  //
  // Splitting any of these is a real change rather than a move: `publishChecks.ts`'s refusals come
  // in families, its suite keeps each assertion beside the family it belongs to, and both arrows
  // are one sequence with the reasoning written between the steps. The ratchet says so without
  // pretending the split is imminent.
  //
  // 1303 -> 1344 for `views[].ownRead`, which arrives as its own family: three refusals of the key
  // itself, and one existing refusal re-pointed from the app's scope to the view's now that two
  // participant pages of one app can be scoped differently.
  // 1344 -> 1347 for `public.readPublished`: the public-view reachability check and the unknown-cid
  // list learn the key, and its refusals live in their own module (`publishReadPublished.ts`).
  // 1383 -> 1386 for `shareCard`: one import and one line in each gate; the refusals live in `shareCard.ts`.
  // 1381 -> 1383 for `forkable`: one import and one line in the gate; the refusal lives in `forkCheck.ts`.
  // 1378 -> 1381 for `uidForm`: refused without a uidField, and the pseudonym + uidField refusal
  // lifted when the field holds the pseudonym.
  // 1370 -> 1378 for #104: the identity checks import the shared `pseudonym` predicates, and a
  // `uidField` beside a pseudonym is refused (it would write the hidden uid into the row).
  // 1366 -> 1370 for #98: the selfUpdate guard covers every window ref (`fromField` / `untilField`), not
  // only the cancellation deadline's.
  // 1347 -> 1366 for `window.withdrawUntilField`: the window checks learn the third bound, a deadline
  // declared without `selfDelete` (which it would bind) is refused, and so is a `selfUpdate` that could
  // rewrite the field the deadline is read from.
  {
    files: ["src/publishChecks.ts"],
    rules: { "max-lines": ["error", { max: 1386, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ["test/test_publishChecks.ts"],
    rules: { "max-lines": ["error", { max: 1535, skipBlankLines: true, skipComments: true }] },
  },
  {
    // 208 -> 211 for `view.page`: only the call that routes it — reading and answering a page live
    // outside `viewParent` (`routePage`, `turnPage`).
    files: ["src/view/parent.ts"],
    rules: { "max-lines-per-function": ["error", { max: 211, skipBlankLines: true, skipComments: true, IIFEs: true }] },
  },
  {
    // The bootstrap is ONE template literal, so `skipComments` does not apply to it: what a page
    // author reads about `view.open` is string content, and counts. Raising this is what documenting
    // a verb costs, and it is cheaper than the alternative — a page that cannot get out of the
    // frame because nobody could see how. 117 -> 129 for `view.page`.
    files: ["src/view/srcdoc.ts"],
    rules: { "max-lines-per-function": ["error", { max: 129, skipBlankLines: true, skipComments: true, IIFEs: true }] },
  },
);
