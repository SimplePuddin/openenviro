# Lossless presentation packing

PR07 introduced production packing of the authored language catalogs. PR08 uses
bounded DEFLATE and two explicit presentation transforms to recover more space
inside the existing startup and full offline budgets. Authored source files,
translations, language behavior and public SDK contracts remain unchanged. All
three languages remain available synchronously.

## Scope and build process

`compactPresentationCatalog` is a production-only Vite transform. Development
uses the normal source modules. PR07 and PR08 established three explicit scopes:

1. The two existing core catalogs, `presentationLabels.ts` and `i18nMessages.ts`.
   Their strict static grammar, JSON-only reading, export names, insertion order
   and outer `Object.freeze` boundaries are retained.
2. Named top-level constant copy tables in ten web modules:
   `engineeringWorkspaceCopy`, `operationsWorkspaceCopy`, `guidedProjectCopy`,
   `projectWorkspaceCopy`, `projectEntryCopy`, `academyStudio`, `scenarioStudio`,
   `workspaceNavigation`, `chartInspector` and `themePreference`.
   `PRESENTATION_COPY_TABLES` records the exact file and binding allowlist.
3. Literal arguments to the imported `oeText` function in the seventeen existing
   components named by `PRESENTATION_LABEL_COMPONENTS`.

No calculation, source declaration, user label, archive, project data or schema
is packed by these transforms. The original presentation sources are not edited.
The encoder and TypeScript AST reader run only during the build and add no
runtime dependency. A single shared decoder serves the packed modules; a single
frozen key array is derived from the existing `DISPLAY_LABELS` record.

### Text table transform

The build uses the existing TypeScript compiler dependency to inspect only
allowlisted top-level `const` initializers. Eligible values are strings, arrays
of eligible values, or plain objects with literal keys and eligible values.
Parentheses, `as` and `satisfies` wrappers do not change the literal value.
Functions, getters, calls, identifiers, array holes, computed keys, numeric and
boolean values, and other unsupported expressions are never evaluated.

When an object mixes literal copy with an existing call or spread, only
contiguous runs of eligible properties are packed. Each run becomes a spread at
its original location, so the ordering of calls, getters, property overrides and
key insertion is preserved. Duplicate keys split runs. `__proto__` remains
untouched so object-literal prototype semantics cannot change. Pure text tables
smaller than 256 JSON bytes are left alone. A module's eligible tables share one
payload; their exact JSON is decoded and checked during the build before code is
emitted. Unsupported structures are left unchanged, and invalid TypeScript
syntax fails the build.

### Existing label index transform

Repeated English arguments such as `oeText("Open lab →")` are replaced with an
index into `Object.freeze(Object.keys(DISPLAY_LABELS))`. The original function is
still called with exactly the original string. The key order comes from the
validated authored catalog, with no sorting or duplicate dictionary copy.

The transform requires exactly one trusted, named, runtime `oeText` import from
`../i18n/languageStore` (with optional `.ts`). It accepts only a single string
literal argument that is already an exact catalog key. Unknown, dynamic,
multiple-argument, type-only, untrusted, duplicate or shadowed bindings remain
unchanged. Generated binding names avoid collisions. The virtual key array and
decoder share the existing synchronous `locale-data` chunk.

## Bounded stream format

The payload is an internal build representation, not an interchange or
user-import format. A four-byte big-endian expanded UTF-8 length is followed by
raw [RFC 1951 DEFLATE](https://www.rfc-editor.org/rfc/rfc1951) data. PR08 replaces
PR07's custom literal/backward-copy stream; no user-facing file format changes.

The pure JavaScript encoder is deterministic independently of native zlib
versions. It uses a 32,768-byte history window, matches of at most 258 bytes,
a maximum of 256 candidates per search, bounded lazy lookahead and canonical
Huffman codes with deterministic tie ordering. It emits one dynamic block or
falls back to stored blocks when those are smaller. Tree lengths are bounded to
the RFC limits, with a complete balanced fallback for highly skewed frequencies.
Expanded input is limited to 262,144 bytes.

The decoder accepts stored, fixed and dynamic blocks and checks every bit read,
block type, stored length/complement, Huffman tree, repeat count, end code,
backward distance and expanded length. Reserved codes, missing or oversubscribed
trees, invalid incomplete trees, truncated streams, trailing bytes and nonzero
final padding are rejected. Overlapping backward copies are supported. Empty
distance trees are accepted only when the block never uses a distance. UTF-8
conversion is fatal and preserves a leading BOM.

The existing printable 85-character ASCII transport avoids quote and backslash
escaping. Each five-character word carries four bytes; a leading word records
the exact packed byte count. The decoder checks the transport length, alphabet,
word overflow, declared byte count and zero padding before expansion. Encoded
input is capped at 333,000 characters, packed bytes at 266,240 and expanded UTF-8
at 262,144. Its buffers and Huffman structures are bounded. It uses standard
synchronous strings, integer arithmetic, typed arrays, `DataView` and
`TextDecoder`, without network, browser storage or asynchronous decompression.

## Verification and measured effect

Permanent baseline hashes bind all **907** English-keyed Turkish/German label
pairs and all **67** messages in each foundation language. Tests import emitted
modules and compare every key, translation, insertion order, runtime export and
outer freeze against the authored source exports. The core source files remain
unchanged.

Independent native Node zlib checks the pure JavaScript writer, and native
stored/fixed/dynamic streams check the browser decoder. Hand-authored RFC bit
fixtures independently exercise malformed trees, repeats, reserved codes,
overlap, declared limits and every truncation of a dynamic stream. Additional
coverage includes maximum-size binary and text inputs, UTF-8 and BOM handling,
all match lengths, window boundaries and deterministic LF/CRLF emission.

The AST tests execute each original and emitted allowlisted module, checking all
nested text, array/key order, exports and all three language lookups. They also
check spread/getter order, duplicate keys, prototypes, unsupported nodes and
identifier collisions. Every indexed call in the existing seventeen components
resolves to its original literal, and actual EN/TR/DE lookup results agree for
all 907 catalog keys. Existing localization and final browser/offline gates
remain required.

An isolated build of deployed PR07 with only the PR08 presentation patch gave:

| Production measure | PR07 | Same source with PR08 packing | Change |
| --- | ---: | ---: | ---: |
| Initial JavaScript, bytes | 758,133 | 726,567 | −31,566 |
| Initial JavaScript gzip estimate, bytes | 267,356 | 254,009 | −13,347 |
| Largest JavaScript asset, bytes | 416,190 | 396,081 | −20,109 |
| Full offline inventory, bytes | 1,198,532 | 1,148,934 | −49,598 |

This isolates representation savings before adding the PR08 operations feature;
it is not the final PR08 product size. The normal production gate records the
final combined inventory. The original limits remain 800,000 initial JavaScript
bytes, 270,000 initial gzip bytes, 500,000 bytes per JavaScript asset and
1,200,000 full offline bytes. Package and lockfile dependencies are unchanged.

## PR09 grouped copy and column layout

PR09 keeps the same bounded, deterministic JavaScript DEFLATE encoder and shared
decoder. It improves the representation in three additional ways:

- The 907-label catalog is packed as three ordered language columns. It is
  reconstructed into the original ordinary object and pair arrays before its
  existing outer freeze and export. Key order, every translation and the public
  catalog shape remain identical.
- `PRESENTATION_EXTRA_COPY_TABLES` adds fixed pure-text declarations, including
  component copy and the new transport controls. The original ten-module
  allowlist remains explicit. TSX parsing handles component declarations without
  evaluating their JSX, hooks, functions or unsupported expressions.
- `INLINE_TRANSLATION_COMPONENTS` lists eight exact component paths. Only
  three fully literal arguments at a direct `t(...)` call are packed. The
  original function is still called, with the same three strings and in the
  same order. Dynamic arguments, interpolated templates, property calls and
  other files remain unchanged. This covers 237 existing translation triples.

`PRESENTATION_COPY_GROUPS` shares payload history across three explicit cohorts:
startup, lazy engineering, and lazy policy. They currently cover 29 named data
declarations as well as the applicable inline triples. The transport copy stays
in startup because the real FleetManager also imports its route controls.
Existing engineering and policy texts remain in their separate lazy cohorts;
Academy, guided-project and project-workspace loading boundaries are retained.
The ungrouped landfill-transfer component uses its own inline payload.

Group generation consumes only the fixed JSON wrappers produced by the two
trusted AST compilers. A changed wrapper, missing group data, or source change
during the build fails explicitly. No source code is evaluated. Each group
imports only the existing decoder, and its expanded size obeys the same bound.
Unsupported expressions and partial table references retain their original
evaluation positions, including references between transport-copy declarations.

Additional tests evaluate original and emitted constant values and every packed
translation argument; compare nested strings, arrays, field order and prototypes;
exercise function-call order, identifier collisions and excluded syntax; and
verify identical group payloads for LF/CRLF sources and Windows path spellings.
The PR08 FIX1 Windows import tests are preserved. Full production, browser and
offline acceptance remains required after combining this change with features.

An isolated PR08 FIX1 build, without the new PR09 transport feature, measured:

| Production measure | PR08 FIX1 | Same source with PR09 packing | Change |
| --- | ---: | ---: | ---: |
| Initial JavaScript, bytes | 734,345 | 705,019 | −29,326 |
| Initial JavaScript gzip estimate, bytes | 256,374 | 250,405 | −5,969 |
| Largest JavaScript asset, bytes | 403,859 | 377,282 | −26,577 |
| Full offline inventory, bytes | 1,195,214 | 1,152,384 | −42,830 |

These are isolated representation measurements, not the final PR09 product
inventory. The combined production gate measures all new feature assets too.
All content, translations, dependency versions and existing budget limits are
retained; no numerical source or user interchange format is changed by packing.

## PR10 remaining literal values and Academy prose

`presentationLiteralTransform.mjs` adds two explicitly bounded source lists.
Seventeen presentation files can reuse the existing immutable English-key
catalog for complete string values in runtime expressions. The integrated PR10
sources contain 319 additional eligible values after the earlier transforms.
Property names, type literals, directives, JSX text/attributes, templates and
dynamic-import specifiers are excluded. Original calls, containers, branching
and evaluation positions remain intact; strings are still the exact authored
primitive values. The generated binding is collision-safe.

The two Academy catalog/feedback modules can pack complete prose strings of at
least twenty characters. Their 122 expression sites retain the original
control flow, decision constants, model calls and scoring. Their literal-only
payloads join `academyStudio.ts` in a fourth, lazy Academy cohort. Returned
mission objects remain newly allocated and independently mutable. The build
never evaluates source code, uses runtime `eval`, or introduces a new loader.

The pure-copy transform also recognizes the literal argument of the existing
`messages = new Map(...)` declaration in `engineeringLocalization.ts`. It
retains the original Map constructor call, insertion order and behavior; only
the nested string-array argument is packed. Other constructors, call syntax,
declarations and nonliteral entries are outside this extension.

The four cohorts now contain 36 named declarations. `materialsLabCopy.ts` joins
startup, while `materialsWorkspaceCopy.ts`, `materialsReview.ts` and the
transport-review unit table join lazy engineering. This keeps material review
translations out of startup. Engineering messages are already eager. CSS
delivery, DOM class names, paint order, offline caching and all existing lazy
entry points retain their established behavior.

Nine additional tests compare original and emitted values, constructor calls,
all engineering message wrappers/languages, all six Academy mission definitions
and representative numerical/feedback results, material translation exports,
Unicode/escape cases, mutable returned objects, excluded syntax and deterministic
LF/CRLF/Windows output. The previous Windows FIX1 tests are unchanged.

An isolated accepted PR09 build with only the initial PR10 literal/Map/Academy
packing measured the following; new material features and their copy cohorts
are absent from this comparison:

| Production measure | Accepted PR09 | Same source with PR10 packing | Change |
| --- | ---: | ---: | ---: |
| Initial JavaScript, bytes | 719,237 | 711,005 | −8,232 |
| Initial JavaScript gzip estimate, bytes | 257,049 | 254,477 | −2,572 |
| Largest JavaScript asset, bytes | 391,500 | 353,876 | −37,624 |
| Full offline inventory, bytes | 1,180,808 | 1,167,512 | −13,296 |

The largest-chunk reduction also reflects the existing shared locale boundary;
the full initial and offline totals show actual byte savings. The final combined
PR10 production gate measures the new material code and translations separately.
The deterministic codec, authored scientific sources, dependency set, numerical
identities, decoder bounds and all four production budget limits are unchanged.
