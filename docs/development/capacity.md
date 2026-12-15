# PR40C FIX1 build capacity acceptance

Exact accepted PR40B commit `cba6c2f617568e0d7ebe87e32341fc20dfe9da84a09a8a611e611ecdb2fdf6d6`, Pages artifact 16830170928, web run 49430898219. Its full 109-file core distribution (separate from the seven-file hosted annex) was independently measured with the actual static production decoder. The original shell is `285faf96d558b92cf3917eadd5072d34` and its distribution fingerprint is `b8adeae2562e2dbb08728d50bbff894902f3d9de9a5855cfd57d3f32d9639d58`.

| Metric | Accepted baseline (bytes) | PR40C requirement |
| --- | ---: | ---: |
| Total offline | 1199407 | <=1189407 |
| Startup raw | 601699 | <=601699 |
| Startup gzip estimate | 260856 | <=260856 |
| Largest JavaScript chunk | 218211 | <=218211 |
| Initial presentation data | 68144 (3 files) | unchanged |

The minimum offline reduction of 10000 bytes is an incremental acceptance target, not a measured candidate result. Existing hard limits (1200000 total offline, 800000 initial raw, 270000 initial gzip and 500000 largest JS) stay in force. No core offline functionality, locale or asset class is intentionally dropped. Absolute size and relative improvement are separate from UI latency.

The build-only changes adopt the Production Mastery 01-performance shared city chunk grouping and longer repeated-string pooling with a delimited constant table when shorter. Do not pool literal `.oe-data` references because the existing independent asset decoder checks these references. Ordinary vendor chunks are still excluded except the existing React framework group. The existing AST parsing, directive preservation and static-cycle refusal remain. No scientific or application source edits, dependencies or new SDK exports. Shared-lab refactoring is deferred to the owner/Studio slice to avoid needless capture changes.

Five focused compactor behavior tests cover evaluated keys, receiver semantics, optional chaining, separator collisions, escaped Unicode/quotes, deterministic output, literal presentation references and cycle/eval rejection. Six Python tests exercise relative capacity, raw preflight binding, and compiler replay refusal. The native and CI capacity gate remeasures actual production bytes and matches the original preflight. The independent clean Linux online/offline compiler gate remains and its two reports must match. Preserve every existing 4033 core case, 248 named browser tasks with zero warnings, own-project and hosted studio checks, detached unified contracts and final exact native/live Pages byte equality. No new output counts or fingerprints are assumed before the build. Native rechecks occur before promotion and after synchronization.

A local static rewrite experiment on the already emitted PR40B JS is not a candidate build. It indicates potential raw reduction but does not establish output semantics, gzip improvement or capacity acceptance. Locked npm dependencies and Node 24 were unavailable in the preparation environment. Candidate native and CI results are required. The production source remains a candidate until the exact acceptance receipt.

## Windows thermal record transport follow-up

The exact initial PR40C candidate `2e0a98bcd730d7673b014f38132c47517483b01977c192baa28de887e4937371` (tree `52ec3868f7f39c664b4ddfd6c74dd20afc92224ece7e6b48463056662138589c`) passed candidate web run 49438639992 and SDK run 49438640031. The actual CI capacity artifact 16832202536 measured 1,137,177 offline bytes, a 62,230-byte saving; startup gzip 255,203 bytes, a 5,653-byte saving. All 248 named tasks passed, including actual thermal record replay. Native Windows serial verification stopped at thermal record open after its first two thermal checks. The exact application error was not logged, so the root cause is not established. Main remains PR40B.

FIX1 leaves the application, build optimizations, scientific engines, and capacity requirements unchanged from PR40C. The thermal test now waits for Page download completion and stable original on-disk bytes, verifies both the valid and altered file selections through browser SHA-256, and calls the real application open action once for each selection. Fresh selection retries are bounded and permitted only for NotReadableError before the open; no application retry, substitute file, test skip or deadline increase. The corrupt record must fail with the exact numerical replay mismatch, not a transport error. Both online and offline download receipts and both selection receipts are independently checked in the existing raw browser gate. Failure output captures the actual thermal panel state and error. All 248 identities remain unchanged. Five new Node transport contract tests and an additional Python evidence test cover rejection paths. Fresh Windows and exact-commit CI acceptance are mandatory; the original candidate's CI is not acceptance of FIX1.
