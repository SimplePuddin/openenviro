# Lossless presentation catalog packing

PR07 changes the **production representation** of the existing authored language
catalogs. The source catalogs, translations, exports and public SDK remain
unchanged. This recovers space inside the existing initial JavaScript and full
offline budgets without removing languages or delaying language availability.

## Scope and build process

`compactPresentationCatalog` is a production-only Vite transform. Its two exact
targets are `packages/core/src/presentationLabels.ts` and
`packages/core/src/i18nMessages.ts`. Development continues to use their normal
source modules. No calculation, source declaration, user label or persisted
project is transformed.

The transform accepts only the current static literal grammar and rejects extra
statements, invalid entries, missing catalogs or unsupported structure. It reads
JSON literals without executing source text. It serializes the records in their
existing insertion order, packs their UTF-8 bytes and independently decodes the
result before emitting JavaScript. Any mismatch stops the build. A single
virtual decoder module serves both catalogs, and the emitted records retain the
same `Object.freeze` boundary as their authored versions.

The encoder is build tooling. It is not shipped to the browser. Neither the
plugin nor the decoder fetches data, reads browser storage or selects a language.
There is no added dependency, service endpoint or asynchronous loading step.

## Small fixed stream format

The catalog payload is an internal build representation, not an interchange or
user-import format. It contains a four-byte big-endian expanded UTF-8 length,
followed by literal and backward-copy tokens:

| Token | Contents |
| --- | --- |
| `0..127` | Copy `tag + 1` following literal bytes |
| `128..191` | Copy `(tag & 63) + 3` bytes from distance `nextByte + 1` |
| `192..255` | Copy `(tag & 63) + 3` bytes from the following two-byte big-endian distance |

Backward copies may overlap, which represents repeated text without a second
copy in the payload. The encoder uses a deterministic hash-chain traversal,
searches at most 128 candidates and limits matches to 66 bytes. References never
reach farther than 65,535 bytes. Expanded data is bounded to 262,144 bytes.

A fixed 85-character printable ASCII alphabet carries the bytes without quote
or backslash escaping. Each five-character word stores four bytes; a leading
word records the exact packed byte count. The decoder checks input length,
alphabet, word overflow, declared byte count and zero padding before expansion.
It then checks output size, literal bounds, token completion, backward distance
and exact final length. UTF-8 decoding is fatal and preserves a leading BOM.

The decoder allocates at most one bounded output buffer and one bounded packed
buffer. It is synchronous and uses only standard strings, integer arithmetic,
typed arrays, `DataView` and `TextDecoder`. This is a lossless byte-size tradeoff;
the production asset gate continues to measure gzip separately and still applies
its original 270,000-byte startup ceiling.

## Verification

Permanent baseline hashes bind all **907** English-keyed Turkish/German label
pairs and all **67** messages in each of the three foundation catalogs. Tests
import the emitted modules and compare every key, translation, insertion order,
runtime export and outer freeze against the original source exports. The core
source files remain unchanged, so these hashes also detect accidental content
edits during a future packaging refactor.

Additional checks cover hand-authored literal/copy fixtures, overlapping copies,
ASCII-armoring boundaries, BOM and astral Unicode, deterministic varied strings,
LF/CRLF reproducibility, the maximum expansion, malformed framing, bad UTF-8 and
rejection of executable or unsupported catalog statements. Existing localization
tests remain required. The full production browser gate verifies that language
switching, offline use and every prior interface continue to work.

The existing product budgets and dependency manifests are unchanged. Exact byte
totals are recorded by the normal production asset gate for each final build.
