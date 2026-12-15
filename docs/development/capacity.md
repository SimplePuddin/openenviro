# PR40C build capacity acceptance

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
