# Recover a release after main has advanced

If a release stops at `MAIN_FAST_FORWARD_PUSHED`, preserve the detached worktree, original reports, status, failed run ID and first private backup. An installer that expects the previous main commit cannot safely restart at this point. A Pages deployment may have finished while SDK checks were still running.

## Identify the failure

1. Compare the local owner branch, the retained candidate, its sole parent, the expected tree, the remote candidate branch and remote main. Stop on any unexplained difference. Do not reset or force-push.
2. Match the push event, branch, commit and workflow for each run. Candidate and main can have identical commit IDs and different results. Save the failed job ID before a retry.
3. Read the failed step and verify the diagnostic artifact digest. For Connect, check `report.json`, including the command, runtime and return code. Inspect both streams for that command. A Linux subprocess return code of `-11` indicates termination by SIGSEGV. Empty streams do not establish which component was responsible.
4. Replay the same batch in an isolated checkout with the same runtime and network restrictions. Compare the complete output to a successful run. If a repeatable defect is found, fix it through a new reviewed change. Never discard an input, skip parity or treat a passing replay as proof of a root cause.
5. For a suspected intermittent process failure, rerun the failed job on the same workflow run. Verify the latest attempt, the full workflow conclusion and the actual acceptance report. Record both attempts. Stop if the failure persists.

## Finish the interrupted transaction

- Check the original backup receipt, archive digest, snapshot, source inventory and raw evidence. Keep the originals unchanged. Write the recovery status, reports and new backup to a separate directory.
- Require the complete candidate and main workflow sets for the same commit. Revalidate local SDK, Connect, browser, science and capacity evidence. Compare the live Pages manifest, core files and optional annex against the local staged build.
- Publish only the allowlisted native receipt on the validation branch and read it back. If a receipt already exists, require identical content. Keep the product branches unchanged.
- Fast-forward the clean local main from the exact parent. If already synchronized, verify the exact commit and tree. Recheck the evidence after synchronization. Verify the new backup bytes and final status before declaring completion.
- Exercise rejection of wrong branches, wrong run IDs, changed evidence, changed backups and unsaved edits. Test interruption after local synchronization and duplicate execution after completion.

## PR43D example

The [Ubuntu Connect job](https://github.com/SimplePuddin/openenviro/actions/runs/50975211379/job/157369951150) stopped during `parity-typescript-1` with return code `-11`. The first batch contained 16 synthetic cases. Both output files were empty. Twelve isolated Linux replays with Node 24.24.0 produced identical bytes. The [main SDK workflow](https://github.com/SimplePuddin/openenviro/actions/runs/50975211379) passed after a [single job retry](https://github.com/SimplePuddin/openenviro/actions/runs/50975211379/job/157382038443) on the same commit. Both parity batches matched the candidate and Windows results. The process failure remains unexplained.

The [validation receipt](https://github.com/SimplePuddin/openenviro/blob/validation/receipts/6d07e14e10cf0057f536214fbe52859b2169660803490b3a62d414df408a6ab2.json) now records the same commit, successful main runs and live Pages byte match. The maintainer confirmed the final Windows status after synchronization and backup. Check both records when resuming a release. The receipt is published before the local steps finish.
