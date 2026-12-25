# Diagnosing Windows browser downloads

If the last stage was `MAIN_FAST_FORWARD_PUSHED`, follow [post-promotion recovery](post-promotion-recovery.md) before starting another installation. Check which job failed and preserve the first private backup.

Use this guide when a Studio export stops a release. Keep the failed candidate, original browser files, private backup and failure report. Do not rerun a previous installer to obtain a different outcome. Diagnose the failed step before changing the test. A later passing step identifies progress through that step only.

## What happened and how to test it

| Incident | Observation | Repair and regression |
| --- | --- | --- |
| PR42W municipal reports and PR42X investment | Repeated exports hit a source or destination existence assertion. The assertion did not identify which path existed. | Give each click a fresh directory. Keep separate evidence names and refuse replacement. Check the original form, not a regenerated report. |
| PR42Y project archive | The editor timed out during independent archive inspection. The timeout alone did not establish which read failed. | Wait for the completed download. Verify the original bytes with a detached browser file control before a single real editor selection. See [project transfer tests](../../tools/project_archive_transport.test.mjs). |
| PR43A process export | The AD JSON parser reached end of input. The old check allowed a visible path and an idle UI to satisfy readiness while a file could still be empty or partial. | FIX1 paired each click with completion and stable bytes. Test an empty file, a partial file, a full file and permanently malformed JSON. The subsequent Windows run passed AD and reached accounting. |
| PR43A FIX1 accounting | The shared incoming directory contained `downloads.htm` and `downloads.htm.crdownload` before the next export. An assertion required the entire directory to be empty. The producer of those files was not established. | FIX2 sets a fresh browser directory before each click and checks only the intended source and its partial path. Keep unrelated files untouched. Reject unrelated page download events, including one named `downloads.htm`. Enforce the exact inventory in the separate evidence directory. |
| PR43A FIX2 feed split | Windows passed the Scientific Studio gate, then stopped before the zero-share export. The combined source and destination assertion cannot identify which path existed. | FIX3 gives each click a new inbox. Test the same suggested name across preset, zero, full, limited and restored inputs. Leave an old file behind and verify five distinct retained results. |

## Rules for a new export

1. Register the page download observer before any export. Use [the shared tracker](../../tools/studios/download_sync.mjs) with the same page session. Configure the new directory before the click. Fail if the intended source, its partial file or the retained destination already exists.
2. Trigger the action once. Require the expected suggested filename, a unique GUID and a terminal completed event. Reject cancellation, conflicting progress and unclaimed page events. Never accept a fixed delay or a directory listing as proof of completion.
3. Read a regular, stable, nonempty file. Require the received byte count and any nonzero total to match. Write those exact bytes with exclusive creation, read them back and record their SHA-256. Retain each same-name export separately. Never retry a content assertion or invent a missing result.
4. Verify the expected file inventory, identities and bytes independently on replay. Preserve the numerical, consent, accessibility and external-request checks. For a real file selection, retry only a transient read failure before the application action, with identical original bytes.
5. Keep terminal logs, user paths, private projects and backups out of public commits and issues. Record the failing step, observed facts, uncertainty, smallest repair, regression and evidence level. Distinguish local checks from owner Windows acceptance and exact-commit deployment.

## Reproduce before release

Run from the checkout with Node 24. The second command needs the pinned scientific Python environment, installed web dependencies, Chromium and a new output path outside the checkout.

```sh
node --test --test-reporter=tap tools/studios/browser_transport.test.mjs tools/project_archive_transport.test.mjs tools/scenario_library_transport.test.mjs tools/science/studio/studio_downloads.test.mjs
python -B -m unittest discover -s tools/development -p test_browser_gate_evidence.py
python -B tools/unified/gate.py --out ../oe-unified-check
python -B tools/unified/gate.py --verify-only --out ../oe-unified-check
```

For PR43A FIX3, require all 35 [Studio exports](../../tools/science/studio/scientific_studio_evidence.py) and 111 browser tasks. Inspect a private copy of the report and compare the event GUID, filename, size and hash against the retained file. On a disposable copy, truncate the AD file or duplicate a GUID. Each change must make verification fail. Confirm that the original evidence still passes. See the [capture helper](../../tools/science/studio/studio_downloads.mjs) and [Windows regression cases](../../tools/science/studio/studio_downloads.test.mjs).

The unified gate alone does not run the separate split, investment, municipal, assistant and impact checks. Run each with a fresh output directory. For example, run `node tools/science/studio/verify_split.mjs <solver-python> <fresh-output> <modules>` with the built buyer module. Check the five JSON receipts and the project receipt against the six retained files. A stale destination must stop the test before the click. Preserve the original directory for diagnosis.

## Evidence after the repair

The [PR43A FIX3 native receipt](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/e9b257e35e7327dc4d002dcd66cfe7a4111fc3a14049670de96998f8409b8145.json) matches the repaired source tree. The [PR43B](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/ef9710bd2c07a00ad90a7ba6dbfd5cd8e4dfa8013c1b98c1b0a125e0c321646a.json) and [PR43C](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/dbbb2690ff8d16b520345ef69c7bc15e2f6e850bf3ea3a2950f8788cca6213cd.json) receipts also record successful deployments. The original combined assertion cannot tell us which file existed. Keep both collision cases in the regression suite.

For municipal exports, check the nine browser download events and their original files. Verify the separate PDF returned by `Page.printToPDF` through its header, end marker, page count and retained digest. A PDF returned as bytes does not emit a download event. Check that the final directory contains exactly the nine downloads and that PDF.

## Scenario library import and unrelated worker output

The PR43E Windows browser run timed out at `library count 6` after creating and exporting three saved scenarios. A JSON read by Node had matched the saved records. The old test immediately assigned the file to the input and waited for a count. It did not capture browser readability, the change event or an application error. The original cause remains unknown.

- Find the first `OPENENVIRO BROWSER GATE FAILED` line in the raw browser log and inspect the stack above it. Browser tasks can finish after another task fails. A later thermal receipt with the deliberately altered mass and a numerical rejection is expected.
- Subscribe before the backup click. Require one completed download in its own directory and compare the actual byte count, digest and original three records. Restore the previous download location for the next export.
- The scenario manager clears its input and imports immediately. Probe the original file in a detached input first. Only a transient `NotReadableError` can trigger a new selection there, with three attempts in total. Assign the path to the application once. Observe the file in capture phase without consuming the change event. A failed application import must stop the run.
- Require a matching length and SHA-256 across the download, probe and actual change event. Check that the three originals are intact, the three copies retain their scenarios, all six IDs differ and the offline reload preserves the records. A count alone cannot demonstrate a correct import.
- Regressions include a stalled count, a cancelled download, a changed file, a busy or stale view, a duplicate event and six incorrect records. Run the scenario library transport tests, the browser evidence unit tests and the full production browser gate. Retain all 248 check identities.

## A separate Connect failure on Windows

The [installed MCP suite](https://github.com/SimplePuddin/openenviro/actions/runs/50996864454/job/157440314377) passed 42 of 43 cases. Case 34 missed its three-second deadline after stdin closed. The source run and both Ubuntu runs passed. The failed artifact cannot establish exactly when the worker started or what delayed exit.

On disconnect, signal cancellation before awaiting SDK teardown. Include queued dispatches and active computations, let concurrent shutdown paths await the same worker termination, then drain the child output before testing for a late response. Test both immediate EOF and EOF after a controlled worker enters its synchronous loop. Require a normal process exit within three seconds and no response for the cancelled request in each run. Keep the original timeout and require all 43 source and installed tests. Preserve diagnostics for both failures separately. A successful hosted check cannot replace a failed local check.

## Academy backup validation on Windows

The PR43E FIX1 candidate passed both hosted workflows, including [Windows Connect](https://github.com/SimplePuddin/openenviro/actions/runs/51024868932/job/157533817001). The local run had already preserved three scenario records and imported three copies. It later stopped at `backup validation and confirmation` in `verifyAcademy`, before promotion. Keep the two imports separate when reviewing a failure.

The original check parsed a downloaded backup in Node, reset the disposable history, selected a file and waited for a confirmation button. A failed browser read shows an alert instead. In a separate Chromium experiment, making the application's file read reject produced the same timeout in the old check. The original Windows log did not contain the alert or a browser file read result. Its exact cause remains unknown.

- Use a fresh profile and a new directory. Subscribe before the export. Check the completed download, its byte count and both attempts against the stored history. Verify the actual file in a detached browser input **before reset**. Only a transient `NotReadableError` on this detached input permits another probe, with a maximum of three attempts.
- Confirm reset explicitly. Wait for empty history, no reset prompt and an enabled input. Observe the actual change event without consuming it. Check the filename, length and SHA-256 against the original bytes. Stop on a read error, stale view, early write or disabled confirmation. Never resubmit the application's file to get past an error.
- Require two attempts before reset, zero after reset, zero while the restore is awaiting confirmation, then the two original attempts after one confirmation. Verify the same records after offline reload. The city library must remain unchanged.
- Check the first failure and the last observed state in the private browser log. Require both `ACADEMY DOWNLOAD RECEIPT` and `ACADEMY RESTORE RECEIPT` before accepting the Academy check. Keep the separate scenario receipts and all 248 browser checks.
- The ten other workspace selectors use a detached read before the application receives each file. This verifies transport only. Readable but damaged archives must still reach the editor and fail its original validation.

Run `node --test --test-reporter=tap tools/academy_backup_transport.test.mjs` and `python -B -m unittest discover -s tools/development -p test_browser_gate_evidence.py` from the FIX2 checkout. Exercise both serial and parallel production browser runs. A passing hosted candidate still needs the full Windows checks before promotion and live verification.

## Verify a recovered release across all environments

On PR43E FIX2 the [candidate web run](https://github.com/SimplePuddin/openenviro/actions/runs/51114208341) and [candidate SDK run](https://github.com/SimplePuddin/openenviro/actions/runs/51114208324) passed. Both [main web](https://github.com/SimplePuddin/openenviro/actions/runs/51117978439) and [main SDK](https://github.com/SimplePuddin/openenviro/actions/runs/51117978561) passed on the same commit. The [native receipt](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/7a24e8f3684db45170af41dfbcd42f83a2e3e3d7c74516553ea46263ec0c7d83.json) confirms 248 browser checks, zero responsive warnings and a byte match for the live application.

Keep the single-selection scenario and Academy checks. A delayed file read can produce the same timeout as a rejected import. Check the first read error, selected bytes, confirmation and restored identities before changing any wait. The original Windows cause remains unconfirmed. For the separate MCP exit case, check test 34 and all 43 results in both source and installed reports on Windows and Ubuntu. All four sets passed on FIX2. A public receipt precedes the final local sync and backup. Confirm those separately with the operator.

## Check the comparison scope before diagnosing a failed browser assertion

The PR43F preparation test first expected only current capacity in the lower electricity case. In the ten-year teaching example, a zero annual fee and zero upfront payment make both contracts tie with the current plan. The four-option result must contain `current annual upfront`. The start-year scan compares the two payment options and reports the benchmark separately, so it must contain `annual upfront`. Keep exact winner assertions in each view. A single-winner expectation still applies to the priced control.

For a failure after a download, identify the first failed assertion and inspect the actual selected terms. Changing a timeout or retrying a transfer cannot correct an expected set of winners. The regression is in `tools/science/studio/verify_timing.mjs` in PR43F. Run `timing_audit.py` and the real Studio browser check with `--timing` in a fresh evidence directory. Verify Windows acceptance separately.

## Preserve all equal choices through release verification

PR43F passed the [candidate web](https://github.com/SimplePuddin/openenviro/actions/runs/51173047799), [candidate SDK](https://github.com/SimplePuddin/openenviro/actions/runs/51173047519), [main web](https://github.com/SimplePuddin/openenviro/actions/runs/51176528199) and [main SDK](https://github.com/SimplePuddin/openenviro/actions/runs/51176528747) runs on the same commit. The [native receipt](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/c1d1778510cd2107f108ec61ac98afc3cd8b9e45ea8575488bdc7adcba54b768.json) confirms the live byte comparison and 248 browser checks. The operator confirmed the final Windows status separately.

Keep the [zero-price example](PR43F_TIMING.md) in the browser checks. Compare exact costs before formatting. Assert the full set of tied alternatives within the scope of each view. Preserve distinct tariffs even if the example sends zero tonnes. Check that the zero-fee edit invalidates the previous result before the next calculation.

## Check the keyboard event before changing a consent timeout

PR43G passed the [candidate web](https://github.com/SimplePuddin/openenviro/actions/runs/51194166579), [candidate SDK](https://github.com/SimplePuddin/openenviro/actions/runs/51194166320), [main web](https://github.com/SimplePuddin/openenviro/actions/runs/51196823824) and [main SDK](https://github.com/SimplePuddin/openenviro/actions/runs/51196823977) checks on the [same source](https://github.com/SimplePuddin/openenviro/commit/60e866c4b64763ab7ef0464ae05fda84a8edebbaa1fc509e33c8c0e84bb272fd). Keep both winners in the zero-delivery example, including when documenting a more expensive alternative.

During PR43H preparation, the first consent test reached the enabled checkbox and timed out before requesting the brief. The generic key helper sent the string `Space` as both key and code. Chromium needs the single space character as the key and `Space` as the code for this control.

1. Focus the actual checkbox. Send key down and key up with `key: ' '`, `code: 'Space'` and virtual key 32.
2. Verify that the checked state changed and that the action stays disabled until the user has chosen both a plan and any required date.
3. Revoke consent and verify that both download links disappear. Change the choice while a response is in flight and verify that the previous files never become available. Keep the original deadline.
4. Open each exported HTML file offline and compare its printed plan and JSON digest with the matching download. Check script-free output, both price cases, and all tied starts.

## Check one saved ledger without importing it

The [PR43H acceptance receipt](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/e726aaac1acbc1180fd9388394b155e5918c25e7f1abe512211abb9130c4ee52.json) and the [web](https://github.com/SimplePuddin/openenviro/actions/runs/51218832355) and [SDK](https://github.com/SimplePuddin/openenviro/actions/runs/51218832281) runs identify the same source.

Use the detached readability probe before assigning the original path once to the verification control. Keep the separate period import receipts. Confirm that the selection itself sends no request. After the explicit action, compare the original bytes with the local request and require both totals and the original digest. Check an invalid digest, a changed year, a changed amount, a different offer and a duplicate member. Clear the file while a response is held and verify the result stays empty. Keep each failure and its first diagnostic in the private evidence directory.

## PR43J · Keyboard activation before download

The first local Chromium exercise stopped before any download. Focus reached the collapsed methane summary, but Enter with only a key name and a virtual key code left the native details element closed. Send a carriage return as keydown text and follow with keyup. Assert that the details element opened before requesting any export. The real browser check is in [verify_methane_comparison.mjs](../../tools/science/studio/verify_methane_comparison.mjs). Exercise both pipe and WebSocket transports. Keep each download in its own fresh directory. Bind the original city file to a successful detached browser read, then submit the selected file to the application once. Reject changed evidence without retrying the application.

The [PR43I receipt](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/a8208a442f4e5bab8758f2e87867f1688079255649c7d58c400d74b011efbd46.json) records remote acceptance of the original annual ledger replay. A native receipt predates final local synchronization and backup.

In the first cost comparison screenshot, a four-digit year wrapped onto two lines even though the viewport and overflow checks passed. Keep the year column wide enough and prevent line breaks in row headings. In each language and width, check the text range of each year for a single rendered line. Keep the table horizontally scrollable on smaller screens.

## PR43N · Navigation before the first download

The original Windows leg of [SDK Readiness](https://github.com/SimplePuddin/openenviro/actions/runs/51493249652) stopped on Page.navigate after the browser had connected. No completed task identified an export failure. The Windows retry passed on the same commit. That evidence cannot establish why the first navigation stalled.

An isolated Linux WebSocket exercise reproduced a way to reach the same deadline. Start the Scientific Studio server, hold one idle loopback connection open, then navigate to the root in a new browser. The single server waited up to 30 seconds on the first connection. The browser command stopped at 20 seconds. The controls without the idle socket navigated normally. PR43O waits at most one second for initial readability, retains the original timeout for an active request and serializes access to the workspace. The [regression](../../tools/science/studio/capital_audit.py) holds an idle connection open while checking the exact JavaScript response to a second connection. Preserve the original browser deadline, session checks, transfer proofs and refusal handling.

## PR43P · Saved ledger becomes unreadable after selection

On Windows, the first PR43P candidate stopped in the localized ledger check after rejecting a different offer. The browser reported an invalid file instead of a match. The old message covered several failure paths and did not identify the underlying exception.

A controlled WebSocket run reproduced this symptom on Chromium. In a disposable copy of the previous test, advance the modification time of the English JSON by five seconds between selection and the explicit check. Confirm the disk bytes still equal the original transfer. Chromium rejected a later read of the old File with NotReadableError and sent zero check requests. An unchanged control passed. This experiment does not establish the Windows cause.

FIX1 reads one bounded copy on selection and keeps it in memory for this check. Selecting a file sends no request. Changing the printed digest invalidates the result. Clearing, pinning A or selecting another file releases the current selection. A late read cannot restore a discarded selection. After editing a file on disk, clear it and select it again.

Repeat the metadata experiment on a disposable run after the selection digest appears. The explicit check must send the exact original bytes once. In the [browser test](../../tools/science/studio/verify_ledger.mjs), compare the detached probe, actual input digest, disk contents and outgoing bytes. A disk content change, unreadable selection, unexpected response or stale result must still fail the gate. Preserve the first diagnostic with the language, operation, phase and request count. Never retry the application or replace its input with a reserialized record.

## PR43Q site report

Select the original HTML in the report form. Previewing it in a separate browser tab is optional. The form captures the selected bytes before review, records their digest and requires an explicit check. Recompute against the same city, allocation, capital plan, profile and roads. The checker reads only a bounded settings record, never executes imported content and compares the complete regenerated file. Loading the verified draft clears consent and results. Replacing the selection, editing the form or leaving the panel invalidates pending work.

Retain the original downloads, altered negative case, selection receipts, native completion records and three offline prints with the private evidence. Use the same download and selection checks for pipe and WebSocket. File modification times do not establish content identity.

## PR43R exercise

Capture the actual Studio HTML before switching the browser offline. Download progress, reopen the exercise and use the same retained JSON for detached checks and selection. The damaged file must fail. Under delayed reading, changing year invalidates the selection before the read resolves. The delay belongs only to the application input. Delaying the detached probe as well would prevent the test from ever reaching the application. Cancellation must keep prior progress. After confirmation compare all answers, their recomputed grades and the original export bytes.
