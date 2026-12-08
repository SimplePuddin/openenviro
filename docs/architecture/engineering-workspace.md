# Connected engineering workspace — PR07

The lazy **Connected engineering project** dialog captures the actual effective
inputs of the mounted Landfill Builder and Gas Simulator together with the
committed shared city project. Its scope is
[EngineeringProject](engineering-project.md); file framing, hashes and independent
replay are defined in [Engineering archive](engineering-archive.md).

Capture and application require an already active Connected City. Inspection
and download do not switch modes, apply inputs, write browser storage or fetch a
source URL. The dialog displays all shared values and source declarations, all
canonical engineering inputs with units, six summary quantities and every row of
the five bounded annual/phase tables. Material names are shown as authored user
text. Interface labels and model warnings support EN, TR and DE. Result tables
scroll within the dialog at narrow widths rather than widening the page.

## Two real adapters

`engineeringBridge.ts` has exactly two slots. `useLandfillDesign` registers the
actual successful landfill input, and `GasLab` registers the actual successful
gas input. Each adapter exposes a snapshot and a pure preparation function. A
layout effect refreshes its closures on each committed render; identity-checked
cleanup cannot unregister a later registration. Neither adapter reads fabricated
preset values or copies a scientific formula.

`engineeringLabAdapters.ts` converts canonical input units to the existing
control strings. It copies material records and explicitly checks all required
finite values before returning a prepared patch. Positive site/capacity values
that would underflow to zero in hectare/MW controls are rejected before any write.
Percentage conversions can differ by a final floating-point bit; archive result
comparison uses the documented numerical tolerance.

The adapters update only the recorded engineering controls and their sizing or
potential mode. They retain:

- Hidden independent population, waste and calendar drafts.
- The local landfill source/reference-year and gas waste-source selectors.
- Dormant manual base dimensions when automatic sizing is applied.
- Dormant manual L0/methane fraction when Buswell mode is applied.
- Inspection-year sliders and every unrelated laboratory state.

Every imported/applied engineering group is marked `EDITED_ASSUMPTIONS`, including
an equal-valued application. A stored historical or synthetic declaration cannot
promote an applied record to a trusted local source. Capture reports the current
local declaration with an explicit unverified-source note.

## Prepare, confirm, commit

A preview remembers the shared project revision and both complete raw draft
change tokens. File inspection records these before awaiting file verification.
The tokens include engineering values, preserved independent fields, relevant
local source selectors, modes and source-basis state. A later local edit must be
reviewed again before application, even when it leaves an effective solver value
unchanged.

Application forks a new shared project identity, reparses and replays the full
engineering record, and prepares both adapters before changing anything. A failed
second preparation therefore cannot partially update the first model. The city
editor then asks its existing dirty-draft confirmation when necessary. Declining
keeps the city and both engineering drafts intact.

On acceptance, the bridge checks the raw tokens again and invokes the shared
revision-checked city callback before either prepared model setter. A rejected
revision leaves both laboratories untouched. The remaining setter phase contains
only the already prepared React state updates; the city, landfill and gas updates
run in the same synchronous React event. No asynchronous read, calculation or
validation occurs between those setters.

## Guarded restoration

The dialog retains one successful application transaction. It can restore the
previous committed shared project and exact previous landfill/gas raw drafts and
source-basis states only while the shared revision and all engineering tokens
still match the post-application state. It is a one-time restoration, and a new
successful engineering application replaces the prior candidate.

A shared-city edit or shared-only undo/redo invalidates the revision guard.
Independent mode disables capture, application and revert; a mode change alone
does not rewrite the shared revision or the retained drafts. An engineering edit
invalidates its raw token guard. Returning an
inspection slider to another year is not a model edit: the transaction never
writes that slider. Revert uses the same dirty-city confirmation and commit
guards as application.

This is separate from the original shared-project history, which still changes
only the shared project. Accepted unsaved city-editor text is not included in the
restoration snapshot; the confirmation explicitly authorizes replacing it. No
claim is made that the new record or revert represents a whole independent
laboratory session.

## Permanent validation

Pure adapter and bridge tests cover unit conversion, dormant-field retention,
material copying, absent required values, conversion underflow, stale previews,
rejected shared revisions, second-adapter preparation failure, exact one-time
restoration and stale-restoration rejection. Review tests require one visible row
for every canonical input, explicit unit metadata and authored labels for every
portable table column.

The additive browser helper exercises the real controls, file inputs and
downloads, independently checks a simple mass/capacity/FOD benchmark, compares all
recorded settings and complete annual tables, and verifies dirty-edit decline,
application, restoration, stale and invalid inputs, tampered archives,
localization, narrow layouts, native-dialog keyboard behavior and offline replay.
The pre-existing shared-project and laboratory checks retain their original scope.
