# Main anaerobic digestion workspace (PR17)

The AD route in the main application is loaded explicitly. The navigation, launcher, focused mode and all-laboratories view share the same route. English, Turkish and German use the existing language and decimal-draft conventions. The independent mode begins without implied inputs. The explicitly selected glucose example is original synthetic teaching data, not plant measurement.

## Scope and transaction boundary

- Independent settings are evaluated by the unchanged [AD model](../models/anaerobic-digestion.md), and a ready result exports a bounded replayable AD JSON record.
- A connected-city preview reads actual MRF and upstream captures. Optional water scope is included only when requested. It checks city identity/revision, bridge identity and included laboratory tokens before and after lazy loading, and again before opening.
- Opening a preview creates a detached copy of the [V8 project](ad-project.md), with no AD defaults. It does not call city application, persist data, or credit diversion. Subsequent edits to the live city never silently modify that copy. Re-capture when a newer snapshot is needed.
- A verified V7 import starts an empty AD draft. A verified ready V8 import reproduces its included inputs. A V8 with no AD settings and a ready V7 base can start a new draft. Other incomplete/conflicting model settings are rejected by this editor without editing the original file. Standalone records require the independent calculate operation.
- MRF linked feed preserves exact terminal and component identities; component route fractions, volatile solids, degradability, conversion, CHONS and provenance require explicit declarations. The original V8 conflict guard prevents double routing into marketed products or landfill.
- Editing invalidates the displayed calculation and download permission. One-time undo restores only the prior local draft after opening or replacement; later field edits clear that undo. No hidden saved record, reallocation, annual digestate handling, biological kinetics, site approval or combined financial credit.

## Acceptance

Run the existing full native installer, which retains V1–V8 archive, scientific parity, Connect, lint, SDK, security, actual browser and exact Pages acceptance. The new source-only controller, capture and generated-module tests are additive. The production browser gate includes 12 additional checks, covering independent and linked reference calculations, missing/invalid/zero inputs, verified files, actual connected preview, responsive language/theme states, and real offline replay.

Production optimization shares only repeated evaluated strings and ordinary property keys in generated ES modules; field names and model identities are not mangled. No dynamic evaluation or executable packing is added. All emitted files remain in the manifest and existing byte budgets. Static chunk cycles stop the build; the full existing product regression remains mandatory.

External scientific acceptance remains open. No registry publication, DOI, measured plant claim or stable release is implied.
