# Live project dependency contract (PR36A / OE-120)

Scope: the existing twelve project parameters and three city calculation nodes. This is a bounded integration of the reviewed universal-kernel concept, not a new general physical solver or scientific certification.

- `projectDependency.ts` shares canonical units, domains, stable IDs and descriptions with the existing registry and assigns direct reader IDs. In particular, the design year directly affects selection, not the annual calculation. Downstream invalidation follows the ordered graph. Unknown parameters, duplicate dependencies, cycles and missing producers are rejected.
- The live Project Workspace calls `replayKernelProject`; only a result issued by this adapter can authorize reuse. The graph decides whether prior work may be reused and checks the existing executor's actual execution/reuse receipt. A disagreement fails closed. Missing and invalid inputs expose no old numerical result. No external execution, storage writes, or new persisted schema are introduced by this adapter.
- Connect `explain_parameter` uses the same live registry, keeps suggested values null, and pins the updated metadata source and adapter. All other Connect model fingerprints are unchanged.
- The existing replay already optimized annual reuse when the design year changed. This increment makes that behavior explicit and testable; it does not claim a measured speed increase.

## Compatibility decision

The reviewed prototype's replacement executor would change source hashes embedded in historical material, transport, water and MRF model identities. Re-signing historical identities without migration could reject old archive records. Keep `projectContracts.ts`, `projectReplay.ts`, existing schemas, model identities, numerical engines, archive encoding and all V1-V9 replay paths byte-for-byte unchanged. Only live project previews and parameter explanations use the added adapter. The three standalone studio builds remain pinned to their accepted bytes. No registry publication or version change is authorized.

## Acceptance and remaining work

The additive suite tests all twelve parameter edits, ordered invalidation, graph validation, provenance-only changes, forged/invalid cache rejection, legacy full-replay equality, direct independent mass calculations and 100 mixed edits across five synthetic profiles. All previous test identities must still execute and pass on the required Node 24 and SDK matrix. The existing production budgets and 248 browser checks remain mandatory; the candidate is not a native or deployment pass before fresh evidence.

F04 is addressed in the live registry; the old metadata is retained only for compatibility. F05 direct SDK numeric overflow behavior and remaining F06 input underflow domains need explicit versioned boundary contracts, not a silent change to historical numerical functions. OE-130 transaction ownership and OE-210 physical flow ownership remain open. External scientific, archive and stable acceptance remain open.
