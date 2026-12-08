# Portable shared-city projects, format 1

PR06 adds a local `.openenviro` archive for the **shared city project**. It carries
the twelve population, calendar, annual waste and allocation inputs, individual
source declarations, project identity and revision, an exact model identity, and
a reproducible result snapshot. It works offline in the web application and in
the repository's Python command line tool. The existing CityScenario V1 JSON,
scenario library, policy V1/V2 links, and current-landfill replay formats retain
their existing meanings.

This is the first bounded format, not a snapshot of every open calculator. Fleet
routes, vehicle settings, compost chemistry, facility design, landfill geometry,
gas operation, policy comparisons, unpublished drafts and unrelated browser
storage are outside this archive's scope. Opening it cannot restore those fields.
The web interface previews an import and applies a new shared-project copy only
after an explicit action. A missing or invalid project may be saved, with its
blocked status and null results retained.

## Files and integrity

The MIME type is `application/vnd.openenviro.project+zip`. The archive contains
exactly these entries in this order:

| Entry | Meaning |
| --- | --- |
| `manifest.json` | Format, version, explicit scope, two payload sizes and SHA-256 digests, replay policy |
| `project.json` | Versioned project input and provenance document |
| `results.json` | Status, issues, scenario adapter, six summary indicators, annual rows and shared lab inputs |

The manifest format is `openenviro-project-archive`, version `1`, scope
`shared-city-parameters-v1`. All JSON is UTF-8. Object keys produced by the
writers are sorted, without insignificant spaces, with a final LF. Numbers are
finite JSON numbers, using each writer's shortest supported JSON representation.
Different number spellings such as `0` and `0.0` have the same numeric meaning.
**This version does not claim an RFC 8785 canonical numeric encoding across all
writers.** SHA-256 covers the exact bytes stored in each payload; a reader must
not normalize newlines, Unicode or numeric spelling before checking the digest.
Deterministic writes within one implementation and bidirectional semantic
roundtrips are tested separately from byte identity across implementations.

The manifest does not hash itself. ZIP CRC32 detects framing/payload corruption;
the two SHA-256 digests check exact payload integrity. Neither mechanism signs
the sender's identity, verifies a source licence, or establishes scientific
accuracy. Source classifications, publisher names, URLs and permissions are
declarations supplied with the project. No source URL is fetched during import.

## Supported ZIP subset and limits

Format 1 intentionally uses **STORE**, with no compression or extraction. It
accepts only the three fixed names above, contiguous local records in the same
order, matching central records, UTF-8 flag `0x800`, version `20`, and a fixed
1980-01-01 DOS date. There are no per-entry extras, comments, directory entries,
attributes, file permissions, data descriptors or archive comments. The writer
produces those bytes directly; this is not a general ZIP reader.

| Boundary | Limit |
| --- | ---: |
| Complete archive | 1,048,576 bytes |
| Each JSON part | 524,288 bytes |
| Entries | Exactly 3 |
| JSON depth | 24 |
| JSON value nodes | 50,000 |
| Individual JSON string | 16,384 UTF-16 code units |
| Source declarations | 32 |
| Operating years | 200, inclusive |

The reader rejects duplicate entries, path traversal, absolute or nested paths,
symlink attributes, overlapping regions, unknown files, compressed or encrypted
payloads, ZIP64, executable content, appended or prefixed bytes, inconsistent
sizes, malformed UTF-8, duplicate JSON keys (including escaped duplicates),
prototype keys, unknown schema fields, unsupported models, nonfinite numbers,
unpaired Unicode surrogates, and missing or mismatched source references.
Files made by a general ZIP utility with additional metadata may therefore be
rejected even when they are valid generic ZIPs. Use the OpenEnviro writer.

## Project schema and scientific replay

The document's kind is `openenviro-project` with `schemaVersion: 1`. Parameter
records carry `value`, `source`, and `sourceId`. A missing value is precisely
`{ "value": null, "source": "missing", "sourceId": null }`; zero remains an
explicit physical value. Other source kinds are `user`, `synthetic`, `legacy`,
and `published`. Each nonmissing parameter references a matching source record.
Published-source declarations require a title, publisher, HTTP(S) URL without
credentials, licence declaration, period and geography. Filling these fields
does not turn a declaration into an independently verified measurement.

Source URLs use the same bounded lexical grammar in TypeScript and Python:
explicit HTTP(S), an ASCII hostname (including punycode-shaped labels) or
canonical four-octet decimal IPv4, and an optional one-to-five-digit decimal port
from 0 to 65535. Labels contain ASCII letters, digits and internal hyphens only;
each is at most 63 characters and the complete host at most 253. Empty labels,
trailing dots, host escapes, underscores, credentials including empty userinfo,
IPv6, implicit IDN conversion and shorthand/hexadecimal IPv4 are unsupported in
v1. A numeric or `0x` hexadecimal final label is accepted only as part of canonical
dotted IPv4. Paths, queries and fragments may retain Unicode, but raw whitespace,
controls and backslashes are rejected throughout the URL. No native URL parser,
DNS check, normalization or network request is used: lexical acceptance is a
declaration boundary and does not establish that a domain resolves or that a
punycode-shaped label names a valid internationalized domain. Source links are
opened only by an explicit user action.

Required text uses ECMAScript `String.trim()` whitespace semantics in both
languages. Thus a field containing only U+FEFF is missing, while U+0085 alone is
not treated as an empty string. This rule is separate from URL whitespace
rejection and the UTF-16 code-unit length limit; valid astral characters count as
two units. Unicode spelling is otherwise preserved.

A [JSON Schema structural definition](../schemas/openenviro-project-v1.schema.json)
is included for editor/tool integration. The runtime validators additionally
enforce finite IEEE-754 values, UTF-16 string bounds, matching source references,
portable source URLs, calendar constraints and actual replay. The schema is a
local development artifact; import does not fetch its `$id` URL. JSON Schema
validation alone is insufficient to accept an archive.

The shared document accepts the same finite nonnegative population domain as
CityScenario V1, including historical fractional projections. Guided creation
continues to require whole population counts. A source label does not change
the numeric domain. Source-level metadata is retained on an explicit import;
editing a parameter assigns user provenance according to the shared transaction
contract.

The supported model is `city-planning-v1`. Its fingerprint is SHA-256 of the
compact sorted JSON mapping these full relative paths to their SHA-256 values,
after source CRLF is normalized to LF:

| Source | SHA-256 |
| --- | --- |
| `packages/core/src/cityScenario.ts` | `7797f24c8c9cb0f8118660ea15401feef3d9dbeef7f011e8589cc45ea09bed20` |
| `packages/core/src/landfillWaste.ts` | `37e6a5197960ffc64e827afd34fc653fc27cac9b7eec5008389cce9c9484bfbe` |

The resulting fingerprint is
`sha256:09ab9839ad11d16f81cefae467927c399461885d502ea4b9492d459dc5e9b5ac`.
A regression test binds the constant to those actual repository sources. The
browser runs the existing annual-waste solver; Python uses the existing
`openenviro.annual_waste.project_landfill_schedule` implementation. No alternate
annual mass equations are introduced in this format.

Every import recomputes the project. All statuses, decisions, missing values,
strings, array lengths and object keys must match. Numeric fields must satisfy
`abs(actual - recorded) <= 1e-7 + 1e-10 * max(abs(actual), abs(recorded))` to allow
the existing two implementations' floating-point differences. An input record
with a valid hash but fabricated result is rejected. The tolerance is fixed by
the format; a file cannot relax it. Model scheduling/cache diagnostics are not
portable result data and are excluded from the stored snapshot.

`CHECKED` means byte integrity was checked; `REPRODUCED` means this supported
model reproduced the stored snapshot. `READY`, `MISSING_INPUT`, or `INVALID`
is a separate calculation status. None is a claim of field acceptance, design
approval, an independently verified municipality, or resolved LandGEM evidence.

## Python command line

Run from the repository with Python 3.11 or later. The tool uses only the Python
standard library and the existing source SDK; it makes no network requests and
never extracts archive entries.

```sh
python tools/projects/project_archive.py inspect project.openenviro
python tools/projects/project_archive.py validate project.openenviro
python tools/projects/project_archive.py replay project.openenviro --out replay.json
python tools/projects/project_archive.py pack project.json --out copy.openenviro
python tools/projects/verify_project_archive.py --out project-archive-evidence.json
```

Output paths must be new files. Existing files and source archives are never
overwritten. `inspect` and `validate` both perform full integrity/schema/replay
verification; `replay` emits the recomputed result. An error returns exit code
2 with a structured rejection. Saving or sharing a local file is an explicit
user action; this feature provides no upload service and does not grant public
redistribution rights to declared third-party sources.

## Evidence and future scope

Repository examples are available as a [synthetic medium-city archive](../../data/projects/synthetic-medium.openenviro)
and a [blank project archive](../../data/projects/blank-project.openenviro), with
their readable [synthetic input](../../data/projects/synthetic-medium.json) and
[blank input](../../data/projects/blank-project.json). They are teaching fixtures,
not real municipality records. They are not copied into the web startup bundle.

The permanent TypeScript suite covers framing, parsing, source identity,
roundtrip, tampering with recomputed CRC/hash, and replay checks. A separate
gate verifies fifteen cases in both directions (TypeScript → Python →
TypeScript), including all five synthetic profiles, missing and invalid
projects, zero waste, legacy and user fractional population, Unicode, and a
published-source declaration. It includes the U+0085/U+FEFF missingness cases and
a Unicode URL path. A shared positive/negative corpus also checks identical URL
acceptance and text missingness in both implementations. That gate runs in SDK Readiness CI and in the
single-command package installer. Browser acceptance uses actual downloaded
files, explicit preview/apply, undo/redo, rejected rehashed results, offline
reopening, and responsive layouts.

Future versions may add supported independent lab settings, more model IDs,
real material-stream dependencies, a broader signed source catalogue and
versioned migrations. Unknown versions are rejected, not silently converted.
An all-model project standard, new scientific models, public plugin/MCP
distribution, and external human pilot acceptance remain separate work.
