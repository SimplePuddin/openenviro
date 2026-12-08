# Shared project workspace — PR06

PR06 connects the guided starter, central city editor, parameter provenance,
annual calculation and portable archive through one explicit shared project
record. The supported scope is the **twelve shared city parameters**. Independent
laboratory settings, raw population imports, routes, compost chemistry, facility
design, landfill geometry, gas operation, policy comparisons and costs are not
restored from this record. The UI states this boundary before editing, saving or
importing. It does not infer those engineering inputs from a population or a
source label.

## User workflow and ownership

Open **City Scenario → Shared project record**. The dialog captures the current
shared project into an isolated editable preview. A missing field remains null;
an invalid field has no result. Neither state falls back to an earlier valid
result. Field labels, percent units, range/missing diagnostics and source origins
are visible in English, Turkish and German. The six summary values distinguish
design-year daily/annual quantities from lifetime landfill mass.

| Action | Effect |
| --- | --- |
| Capture active project | Replace the local preview with the active document and its revision |
| Edit or review | Recalculate a preview; leave the applied city and browser storage unchanged |
| Apply preview | Validate the whole transaction, then replace the central shared city and its provenance |
| Undo / redo shared change | Restore a bounded shared-project snapshot and assign a new active revision |
| Save preview locally | Write one explicit browser checkpoint of the current structurally valid preview |
| Resume saved preview | Read that checkpoint into the preview, without applying it |
| Export preview | Download the current structurally valid preview as `openenviro-project.openenviro` |
| Inspect an archive | Check framing, integrity, schema and replay; display a separate incoming preview |
| Apply imported copy | Create a new project ID and explicitly apply the reviewed incoming document |
| Edit imported copy | For a missing or domain-invalid archive, create a new ID and load its inputs/sources into an editable preview without applying |

An import preview exposes all twelve incoming canonical values, registry units,
origins and source references, together with source declarations. The editable
preview above it is the current local draft; the incoming record has its own
label and disclosure. A rejected file clears the incoming preview. Hash checks
alone do not enable Apply: recorded results must reproduce with the supported
model. Missing or domain-invalid documents may be archived with their blocked
status, but cannot become an applied city. Invalid scalar text in the editor
cannot be exported as a document.

**Edit imported copy** lets an unfinished portable project be completed. It
retains every supplied value and source declaration, including explicit nulls,
and changes no active city or storage. Correcting the editable preview enables
the normal explicit Apply action only when the model is ready.

`CityProvider` remains the only owner of the applied shared workspace. Its
synchronous transaction reference prevents a second queued UI event from using
an obsolete session value. Project Apply includes the revision captured when
the preview was prepared; an intervening shared commit requires a fresh capture.
The existing city form's dirty-edit confirmation also protects project apply,
archive apply and history navigation. A declined confirmation retains the
active city and both drafts.

The current Connected City / Independent Labs mode is retained across apply,
undo and redo. Mode changes themselves create no project revisions. Existing
independent lab components remain mounted with their local input state. Shared
adapters feed the same connected calculations as before; restoring a shared
project does not reconstruct the lab-local inputs.

## Versioned document and parameter provenance

The private document has kind `openenviro-project`, `schemaVersion: 1`, a safe
ID, title, city/country labels, positive bounded revision, model identity, twelve
parameter records, and at most 32 source declarations. Runtime parsing requires
exact plain-object fields and rejects unsupported properties, accessors,
malformed strings, unsafe IDs, nonfinite values, broken source references and
unknown model identity. It returns a fresh record rather than mutable global
state. The active session and history snapshots are deeply frozen.

| Origin | Meaning |
| --- | --- |
| `missing` | No supplied value: exactly `value: null` and `sourceId: null` |
| `synthetic` | Explicit teaching assumption, not a measured city quantity |
| `user` | User-declared value, without independent verification |
| `legacy` | Value retained from a supported old city scenario; original provenance is unverified |
| `published` | Value accompanied by declared publication context; import does not verify that claim |

Every nonmissing value references a source of the same kind. A source records
title, publisher, URL, licence declaration, period, geography and note. Published
sources require nonempty publication context. No URL is fetched, no geographic
label selects data or regulations, and no licence text grants redistribution
rights. The ledger is read-only in this version. File export is local/private;
there is no public publication action or server upload.

An explicit numeric edit in the project dialog becomes `user` provenance, even
if the entered value equals its previous number. Clearing it becomes `missing`.
Untouched fields retain their exact original values and source references. The
older city editor reports numerically changed fields to the same transaction
path, preserving all other origins. Guided Apply supplies its structured draft
origins directly; source classification is never reconstructed from an English
provenance note. Old CityScenario V1 JSON remains an honest `legacy` input when
no structured per-field origins accompany it.

Fractions are canonical in the document. UI percentages are a presentation
adapter, and untouched fields are not reconstructed from rounded display text.
Population accepts the existing CityScenario V1 domain: any finite nonnegative
model population, including fractional legacy projections. The guided new-
project workflow separately retains its whole-person constraint. Changing a
source label cannot change whether a numeric population is valid.

## Actual execution graph

`projectDocument.ts` is the internal facade. `projectSchema.ts` owns structural
validation and provenance edits; `projectReplay.ts` owns the three-node execution
graph and replay. This split keeps the graph and preview work out of the initial
browser path. The graph describes the implemented shared-city calculation, not
an all-laboratory model registry.

| Node | Input dependencies | Actual calculation or adapter |
| --- | --- | --- |
| `annual-waste-v1` | Eleven projection values excluding design year | Existing `projectLandfillSchedule` annual rows |
| `design-selection-v1` | Annual rows and design year | Select the design row; expose six shared summary indicators |
| `city-lab-inputs-v1` | Annual rows, selected design row and projection | Existing population, waste, fleet-load, compost-load, landfill and gas-input shapes |

No new annual mass formula is introduced. Tests compare every annual row and
every adapter field with `calculateCityScenario` for all five synthetic scales.
The model identity is `city-planning-v1`. Its fingerprint binds the normalized
LF source bytes of `packages/core/src/cityScenario.ts` and
`packages/core/src/landfillWaste.ts` through a sorted compact JSON map keyed by
those full relative paths. The resulting digest is
`sha256:09ab9839ad11d16f81cefae467927c399461885d502ea4b9492d459dc5e9b5ac`.
A permanent regression recomputes it from the actual source files. The complete
source hashes, archive result shape and cross-language tolerance are documented
in [the archive format](project-archive.md).

Replay exposes `READY`, `MISSING_INPUT` or `INVALID`, along with structured
issues and null outputs for blocked states. Missing identity/parameters are
reported before calculation; year ordering, inclusive 200-year horizon and
nonfinite calculations remain explicit failures. Zero is a supplied value.

Selective reuse accepts only an immutable replay object previously created in
this JavaScript process. A private `WeakSet` records those objects. An imported
or cloned result cannot become a trusted cache. A design-year edit reuses annual
rows and recalculates selection/adapters; a projection edit recalculates all
nodes. Identity or source-only edits reuse the three numerical outputs while
refreshing scenario identity. `modelRun.executed` and `modelRun.reused` are local
diagnostics and are not stored as portable results. The graph utility rejects
duplicate node IDs, missing producers, cycles and more than 32 nodes.

## Revisions, history and persistence

`projectTransactions.ts` owns pure session transitions. Each successful shared
apply, undo or redo increments the active session revision; failed validation
changes nothing. History stores at most twenty prior and twenty redo snapshots.
A new apply after undo discards the redo branch. Restored content receives the
new active revision rather than rolling back the revision counter. Revisions
are local session sequence values, not a distributed merge protocol. Neither
history nor mode is included in an archive or local checkpoint.

The checkpoint keys are separate from `openenviro.city-scenarios.v1`:

| Key | Contents |
| --- | --- |
| `openenviro.shared-project.v1` | One explicitly saved shared-project preview |
| `openenviro.guided-draft.v1` | One explicitly saved unfinished wizard, including step, raw strings and edit markers |

Reading checks the same strict JSON and schema boundaries used when writing.
The 512 KiB JSON limit is measured in UTF-8 bytes, including on write, so a large
multilingual record cannot be saved successfully and fail only when reopened.
Corrupt records, unknown versions, quota failures and blocked storage leave the
previous stored bytes intact. A saved raw token is compared immediately before
the single `setItem`; an intervening change is rejected. This is **best-effort
stale-tab detection**, not a fully atomic multi-tab compare-and-swap guarantee.

Reload deliberately starts the synthetic Medium City shared workspace. It does
not automatically apply either checkpoint or restore independent lab inputs.
Resume prepares a preview which still needs explicit Apply. Checkpoint data is
available only in that browser profile and origin; an exported file is the
portable copy. The old scenario library key, records, JSON and sharing formats
remain unchanged.

The guided dialog and project dialog load on their first explicit open and stay
mounted afterward. Close/Escape returns focus to the persistent entry button
and keeps the current page draft. Guided **Save unfinished draft** persists
even invalid raw text for correction after reload. Its parser preserves missing
fields and rejects false “untouched” markers whose visible value differs from
the original. Restoring that draft never applies it or silently fills defaults.

## Acceptance and remaining boundaries

Focused tests cover strict schema/source boundaries, exact legacy retention,
all five engine/adaptor comparisons, model identity, null and zero semantics,
ordering/horizon/overflow, graph errors, selective reuse and fake-cache
rejection, changed-field provenance, atomic in-memory transitions, immutable
history, revision conflicts and bounded branching. Checkpoint tests cover quota
and access failure, corruption, duplicate/unknown JSON, stale-token conflict,
UTF-8 oversize, raw invalid guided persistence and false untouched markers.
The separate archive suite covers framing, integrity and adversarial replay;
the browser suite checks real file download/import, dirty-edit protection,
undo/redo, native dialog focus, localized layouts and real offline reload.

Public SDK exports, package versions and existing numerical solver files are
unchanged. There is no universal plugin engine, arbitrary project graph loader,
automatic source discovery, live measurement validation or complete lab-session
restore. The LandGEM external reference discrepancy, third-party source rights,
independent scientific review and archival DOI remain separate unresolved gates.

See [guided creation](guided-project.md), [expert startup provenance](expert-provenance.md)
and [portable archive verification](project-archive.md).
