# External city proposal V1 (PR37E / OE-130)

## Review and consent

An external tool may propose a sparse edit to the twelve existing shared-city parameters. It has no write permission, authentication, trusted source declaration, or authority to commit. The proposal is a separate, bounded UTF-8 JSON file with suffix `.oeproposal` (8192 bytes maximum), not a project archive. Its exact four fields are `kind` (`openenviro-city-proposal`), `schemaVersion` (1), `baseSha256` (SHA-256 of the canonical, validated active V1 `project.json` bytes), and `edits` (a nonempty object mapping allowed internal parameter keys to changed canonical decimal **strings**). No title, geography, source record, result, executable instruction, unknown operation or approval flag is accepted. The complete base document identity includes project ID, monotonic live revision, model identity, location, values and provenance. The digest is integrity/identity matching, not a signature or independent scientific verification. Same-content old revisions in one live owner are refused. An identical document deliberately recreated in a fresh owner is not distinguished across sessions by this file format.

Capture the current active project in the shared project dialog and export its existing `.openenviro` archive. Prepare `edits.json`, for example:

```json
{"baseWasteRate":"1.2","recyclingFraction":"0.3"}
```

Values use canonical units from `projectContracts.ts`: 0.3 is a fraction (30%), 1.2 is kg/person/day, growth is a fraction/year. No locale grouping, missing/null edit, implicit defaults or hidden conversions. The same finite/integer/domain validation and checked live engine apply. From the repository root, the local producer (Node 24) accepts the real archive and edits file and writes a new file only if the calculated result is ready:

```cmd
node tools/projects/city_proposal.mjs ACTIVE.openenviro EDITS.json OUTPUT.oeproposal
```

The command never invokes a provider, modifies a project or overwrites an existing output. It independently checks the V1 archive and reports `PREVIEW_ONLY` with its local calculated summary. The proposal contains the base digest and requested values, not archived results or source metadata. External tools must use the exact current capture, not an edited draft export. When sharing an archive externally, review its private project metadata and source notes first.

Open the existing shared project dialog and choose the `.oeproposal` in its import file control. The current document is captured at import start; strict duplicate/unsafe-key JSON parsing, exact base hash, canonical decimal parsing and the checked live replay prepare the preview without live or persistent writes. Show the proposed daily/annual quantities and original-to-proposed parameter values in canonical units. No externally claimed results or sources are displayed as verified. Changed values use the existing user-declared provenance only upon consent; unchanged values keep their original provenance. Invalid schedules or numerical loss cannot be applied. A separate unsaved project draft disables proposal application; save any needed work, capture the active project and reimport. The existing expert draft confirmation is also respected. Only explicit Apply in the incoming preview calls the existing live owner with the captured revision. The same active project ID is retained; a successful operation creates a new revision, enters existing undo/redo history and consumes the preview. New city edits after capture invalidate approval. Ordinary V1 archive import still makes a new project copy and retains its original replay behavior. No implicit save, lab mutation, proposal auto-apply, model-provider integration or multi-device synchronization is introduced.

## Size and acceptance

PR37D used 1,199,274 of the 1,200,000 byte offline budget. Reuse the existing project-file preview and strict parser. Eliminate redundant binary-to-base85-to-binary conversions in both fixed generated presentation asset runtimes: the same bounded DEFLATE decoder now directly consumes their exact emitted bytes, with checked input size and byte offset. Keep the existing text transport for build/standalone compilation tests, the original generated content, data loading boundaries, all styles, and the exact hard asset budgets. This is not a new compression format, an executed production-size measurement, or executable content packing.

Preserve all 3854 accepted core case identities. Add 19 proposal cases (metadata and source identity, invalid and malicious edits, exact owner consent, new revision/undo, independently calculated mass, checked rejection, actual archive-to-file producer) and 3 binary transport cases (independent DEFLATE, nonzero offset, malformed and oversized input, unchanged content). Retain the prior real browser inventory and expand its existing project task with actual active archive export, proposed daily result, visible old/new inputs, dirty-draft refusal, declined/approved application, same ID/new revision, undo and stale refusal. Full locked lint, build/asset gate, installed SDK, native browser, exact candidate and main CI, and live bytes remain mandatory.

This is the first external consent slice for shared city parameters only. Durable whole-live ownership, recovery after process termination, uncoordinated writers, V8/V9 detached models and broader solver numerical bounds remain open. A later bounded physical-flow adapter may reuse these guards without treating the entire OE-130 track as globally complete. Independent scientific acceptance remains blocked.
