# Diagnosing Windows browser downloads

If the last stage was `MAIN_FAST_FORWARD_PUSHED`, follow [post-promotion recovery](post-promotion-recovery.md) before starting another installation. Check which job failed and preserve the first private backup.

Use this guide when a Studio export stops a release. Keep the failed candidate, original browser files, private backup and failure report. Do not rerun a previous installer to obtain a different outcome. Diagnose the failed step before changing the test. A later passing step identifies progress through that step only.

## What happened and how to test it

| Incident | Observation | Repair and regression |
| --- | --- | --- |
| PR42W municipal reports and PR42X investment | Repeated exports hit a source or destination existence assertion. The assertion did not identify which path existed. | Give each click a fresh directory. Keep separate evidence names and refuse replacement. Check the original form, not a regenerated report. |
| PR42Y project archive | The editor timed out during independent archive inspection. The timeout alone did not establish which read failed. | Wait for the completed download. Verify the original bytes with a detached browser file control before a single real editor selection. See project transfer tests (`tools/project_archive_transport.test.mjs`). |
| PR43A process export | The AD JSON parser reached end of input. The old check allowed a visible path and an idle UI to satisfy readiness while a file could still be empty or partial. | FIX1 paired each click with completion and stable bytes. Test an empty file, a partial file, a full file and permanently malformed JSON. The subsequent Windows run passed AD and reached accounting. |
| PR43A FIX1 accounting | The shared incoming directory contained `downloads.htm` and `downloads.htm.crdownload` before the next export. An assertion required the entire directory to be empty. The producer of those files was not established. | FIX2 sets a fresh browser directory before each click and checks only the intended source and its partial path. Keep unrelated files untouched. Reject unrelated page download events, including one named `downloads.htm`. Enforce the exact inventory in the separate evidence directory. |
| PR43A FIX2 feed split | Windows passed the Scientific Studio gate, then stopped before the zero-share export. The combined source and destination assertion cannot identify which path existed. | FIX3 gives each click a new inbox. Test the same suggested name across preset, zero, full, limited and restored inputs. Leave an old file behind and verify five distinct retained results. |

## Rules for a new export

1. Register the page download observer before any export. Use the shared tracker (`tools/studios/download_sync.mjs`) with the same page session. Configure the new directory before the click. Fail if the intended source, its partial file or the retained destination already exists.
2. Trigger the action once. Require the expected suggested filename, a unique GUID and a terminal completed event. Reject cancellation, conflicting progress and unclaimed page events. Never accept a fixed delay or a directory listing as proof of completion.
3. Read a regular, stable, nonempty file. Require the received byte count and any nonzero total to match. Write those exact bytes with exclusive creation, read them back and record their SHA-256. Retain each same-name export separately. Never retry a content assertion or invent a missing result.
4. Verify the expected file inventory, identities and bytes independently on replay. Preserve the numerical, consent, accessibility and external-request checks. For a real file selection, retry only a transient read failure before the application action, with identical original bytes.
5. Keep terminal logs, user paths, private projects and backups out of public commits and issues. Record the failing step, observed facts, uncertainty, smallest repair, regression and evidence level. Distinguish local checks from owner Windows acceptance and exact-commit deployment.

## Reproduce before release

These commands target the PR43A FIX2 checkout with Node 24. The documentation branch is based on the last accepted PR42Z release and does not ship the proposed patch. The second command needs the pinned scientific Python environment, installed web dependencies, Chromium and a new output path outside the checkout.

```sh
node --test --test-reporter=tap tools/studios/browser_transport.test.mjs tools/project_archive_transport.test.mjs tools/science/studio/studio_downloads.test.mjs
python -B tools/unified/gate.py --out ../oe-unified-check
python -B tools/unified/gate.py --verify-only --out ../oe-unified-check
```

For PR43A FIX3, require all 35 Studio exports (`tools/science/studio/scientific_studio_evidence.py`) and 111 browser tasks. Inspect a private copy of the report and compare the event GUID, filename, size and hash against the retained file. On a disposable copy, truncate the AD file or duplicate a GUID. Each change must make verification fail. Confirm that the original evidence still passes. See the capture helper (`tools/science/studio/studio_downloads.mjs`) and Windows regression cases (`tools/science/studio/studio_downloads.test.mjs`).

The unified gate alone does not run the separate split, investment, municipal, assistant and impact checks. Run each with a fresh output directory. For example, run `node tools/science/studio/verify_split.mjs <solver-python> <fresh-output> <modules>` with the built buyer module. Check the five JSON receipts and the project receipt against the six retained files. A stale destination must stop the test before the click. Preserve the original directory for diagnosis.

## Evidence after the repair

The [PR43A FIX3 native receipt](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/e9b257e35e7327dc4d002dcd66cfe7a4111fc3a14049670de96998f8409b8145.json) matches the repaired source tree. The [PR43B](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/ef9710bd2c07a00ad90a7ba6dbfd5cd8e4dfa8013c1b98c1b0a125e0c321646a.json) and [PR43C](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/dbbb2690ff8d16b520345ef69c7bc15e2f6e850bf3ea3a2950f8788cca6213cd.json) receipts also record successful deployments. The original combined assertion cannot tell us which file existed. Keep both collision cases in the regression suite.

For municipal exports, check the nine browser download events and their original files. Verify the separate PDF returned by `Page.printToPDF` through its header, end marker, page count and retained digest. A PDF returned as bytes does not emit a download event. Check that the final directory contains exactly the nine downloads and that PDF.
