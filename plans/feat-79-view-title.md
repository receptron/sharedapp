# feat: let a view declare a display name (#79)

`views[].title` — optional free text, at most `VIEW_TITLE_MAX_CHARS` characters, beside the id.
The id stays a document id with its grammar; the title is what a page chooser (`/m/{slug}` with
two or more member pages) shows. Rendering it is MulmoServer's `MemberApp.vue`, a separate change.

Decisions on the issue's open points:
- No protocol move. It is an addition an older reader ignores (it prints the id, as now), and
  `APP_PROTOCOL`'s note says an added key does not move the stamp.
- Every tier carries it: member and participant `live:config` view entries, and the public
  page's `config/public.view`. One rule for all three rather than a per-tier exception.
- `views[]` only. `public.view` is the older spelling and is not extended (same as `limit`).
- Absent title → no key, so an app that declares none publishes byte-identical documents.

Out of scope: the record list's labels on the same screen (schema `title`), mentioned in the
issue as a separate request.
