# Recover and review a city project

Use **Save recovery file** in the local Scientific Studio after approving a revision. Keep the resulting `.oecity` file somewhere private. It includes city inputs, sources, facility settings if present and the undo and redo stacks for this project. Closing the local server still ends the working session. Unsaved drafts, other open projects, the activity log, calculation outputs and consent are outside this file.

## Resume work

1. Start the local Scientific Studio and open the project workspace. Select the recovery file, then **Review recovery**.
2. Check the project identity, input values, SHA-256 and counts for undo and redo. If the original is open, the preview uses a separate identity for every state in the restored copy. Cancel leaves the workspace unchanged.
3. Save the local copy. To resume a facility study, review the inputs and approve the calculation again. Recalculate the downstream process, schedule and investment reviews you need. Keep the original V1–V9 archives for other labs.

## Compare and transfer

Open **Project files** from the bottom of the published app or from the studio catalog. Choose a file to preview. Select an undo or redo state to see how its values compare with the current city inputs. Download always returns the whole original file. For a project with facility settings, the profile button exports only the current revision to review in Decision Studio.

The page checks file structure and a checksum. A matching checksum does not authenticate the author or validate engineering assumptions. The local editor validates all states against the core readers and replays the selected city before showing the approval step. Typed or modified files can be refused even if the page shows a preview.

**Privacy.** Saving an unencrypted browser copy is optional. It is available to scripts on the same origin and can be lost when browser data is cleared. Avoid saving on shared devices. Choose **List copies** after returning or changing tabs. The list holds up to twelve distinct files, keyed by the full file digest. Delete asks for confirmation. Keep an independent disk copy. A downloaded viewer can preview a selected file offline. Storage can be unavailable or separate under a local file URL.

## Format and limits

The first two LF-terminated lines contain `OE-CITY/1` and the lowercase SHA-256 of the remaining bytes. The body is compact sorted UTF-8 JSON with current, past and future entries. Each entry holds exactly doc and facility. The last member of each stack is the next undo or redo state. The revision counter advances on undo and redo, so its value is independent of stack depth. At most twenty history states, one current state and 1 MiB total are accepted. Larger projects retain individual city and profile exports. The application never writes into an imported file.

## Verification

Exercise a complete local server restart, both stacks, same-ID collisions, cancellation, stale saves, a foreign historical identity, corrupt checksums, a rehashed invalid document and injected results. Compare actual downloads with the city and profile readers. Verify a browser reload, exact export bytes, deletion, direct offline reopening, script identity, three languages and nine layouts. Browser storage and the optional HTML live outside the PWA cache. The PWA links load the additional page on request.

The next integration work covers shared lab editing, numerical entry in the remaining tools and additional measured offline capacity. This package makes no change to engineering models or external scientific acceptance.
