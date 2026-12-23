# Scenario coverage: Modes and task config

One row per scenario of every mapping. T: tested, a named test would fail for it. P: partly tested. W: only a weak test that cannot fail (unawaited `expect`, always equal values). TODO: no test yet. B: blocked, something was tried and the reason is written down. Nothing may stay TODO or W when a module is called done (see SKILL.md, No shortcuts).

Mapping: [mapping.md](mapping.md)

| # | Scenario | Status | Test or what is missing |
|---|---|---|---|
| S1 | Edit shows the add-extension button | T | existing: can load assertions extension |
| S2 | Solve and show have no add-extension button | T | SolveModes: no button to add an extension |
| S3 | Task config button only in edit | T | existing: can use button to allow the usage of all blocks (edit), cannot open task config (solve, first expectation awaited); ModeControls: hides the task config button in full screen and shows it again after. The candidate "shows no task config button to students" was deleted in the review as a duplicate of the existing solve test. Not pinned: no button on /show?showStage |
| S4 | Tabs per mode | T | ModeControls: edit tabs; SolveModes: solve tab; ShowControls: show tabs |
| S5 | Target pane controls per mode | T | ModeControls: add and delete sprite buttons in edit, none in solve |
| S6 | Sprite info locked outside edit | T | ModeControls: sprite position editable in edit, not in solve |
| S7 | Stage selector in solve and show | T | ModeControls: selecting the stage hides the motion blocks (awaited) |
| S8 | Stage interactivity by mode | T | ModeControls: leaves the stage open to clicks (edit); SolveModes: locks the stage for students when the task does not allow interaction |
| S9 | Stage interactive in solve when the task allows | T | SolveModes: lets students use the stage when the task allows it |
| S10 | Show: stage only with the showStage parameter | T | ShowControls: stage only with showStage |
| S11 | Show: blocks cannot be moved, with and without stage | T | ModeControls: block cannot be moved on /show with and without the stage; the editor can move one |
| S12 | Full screen in every mode | T | ModeControls: full screen in solve and edit (task config button hidden in full screen) |
| S13 | Assertions switched on automatically outside edit | T | ModeControls: assertion state shown in show without any click |
| S14 | Edit toolbox shows blocks the config disallows, solve hides them | T | EditBlockLimits + existing |
| S15 | Allow all blocks button | T | existing + EditTaskConfig |
| S16 | Disallow all blocks button | T | existing + EditTaskConfig |
| S17 | Buttons set the checkboxes; checkboxes write their own key | T | EditTaskConfig: ticks the variable and custom block boxes when all blocks are allowed; clears them when no blocks are allowed. The half "a box writes its own key" has no passing test: only the bug tests of B6 and B8 read `allowedBlocks.variables` in the export, and nothing reads `customBlocks` (leaf F3, see review.md) |
| S18 | Shared constants of the two buttons | T | EditTaskConfig: allows variable blocks each time all blocks are allowed (bug B6, `test.fail`) |
| S19 | Stage-interaction checkbox writes the flag and exports it | T | EditTaskExport (module 5): exports the block limit, the stage interaction and the freeze state the editor has set. The candidate "writes the stage interaction setting into the exported task" of EditTaskConfig was deleted in the review as a duplicate of it |
| S20 | Close (X) restores the config | T | EditTaskConfig: restores the block limits and the stage interaction on close |
| S21 | Assertions box: initial state and Save | T | existing: can disable assertion mode |
| S22 | Assertions fields hidden when the extension is not loaded | T | EditTaskConfig: shows the assertion settings even without assertion blocks (quirk Q7) |
| S23 | Saving again with assertions on does not re-baseline | T | EditTaskConfig: keeps a correct solution correct when saved again (bug B5) |
| S24 | Maximum execution time: shown, written in ms, exported, used | T | EditTaskConfig: exports the maximum execution time in milliseconds |
| S25 | Maximum execution time validation | T | ModeControls: out of range and not a whole number rejected by the form; EditTaskConfig: zero and empty |
| S26 | Close (X) after typing a time, reopen | T | EditTaskConfig: shows the saved maximum execution time again (bug B7) |
| S27 | Config defaults and sharing between loads | T | EditTaskExport: the next task starts from the defaults (bug B8) |

## Review

Stage 4, 2026-12-03: verdict per test in [review.md](review.md). 31 candidates, 26 keep, 3 hold, 2 deleted.

## Record

Record stage of 2026-12-03. `testgen-state.mjs check` prints total 27, tested 27, blocked 0, open: 0.

- Scenarios: 27 tested, 0 blocked, 0 open.
- New tests of the module, counted in the files: 29 in 4 untracked spec files (EditTaskConfig 10, ModeControls 14, SolveModes 3, ShowControls 2; the two `/show` drag tests of ModeControls come from one loop over two urls). 31 were written; verdicts of the review: 26 keep, 3 hold, 2 deleted (duplicates: `writes the stage interaction setting into the exported task`, row S19 now rests on the EditTaskExport test; `shows no task config button to students`, row S3 rests on the existing `cannot open task config`). Three tests are marked `test.fail`, all in EditTaskConfig: B5, B6, B7.
- Holds, a human decides (all 10/10 on both projects): `shows the assertion settings even when the task has no assertion blocks` (S22, Q7); `exports a maximum execution time of zero as zero` and `exports an empty maximum execution time as null` (S25, Q8). The rows stay T: the tests exist and pass; the hold is about whether the behavior is intended. S22 has no other test; S25 also has the kept test of the refused values.
- Rows that rest on tests outside this module's spec files: S1, S21 and parts of S3, S15, S16 on existing tracked tests of `Edit.spec.tsx` and `Solve.spec.tsx` (`can load assertions extension`, `can disable assertion mode`, `cannot open task config`, `can use button to allow the usage of all blocks`, `can use button to allow the usage of no blocks`); S14 on `EditBlockLimits.spec.tsx` (module block-limits, reviewed, kept); S19 and S27 on `EditTaskExport.spec.tsx` (module task-load-save, reviewed: the export test kept, the three B8 bug tests kept).
- Rows of other modules that rest on this module's tests, none reopened by the review: assertions S17 (the B5 test, kept); block-limits S24 in part (the EditTaskConfig tests of the two buttons, kept); block-freezing S23 (the two `/show` drag tests of ModeControls, kept); task-load-save S16, second half (`lets students use the stage when the task allows interaction`, SolveModes, kept). The mappings of target-pane and toolbox-generation name ModeControls tests as existing coverage; all of those were kept and none was renamed. The only rename of the review is in SolveModes (`locks the stage for students when the task does not allow interaction`); no other module names the old title.
- Bugs and quirks of the module in `../../bugs.md`: B5, B6, B7 (bug tests here), B8 in part (tests in EditTaskExport), Q7, Q8. Nothing new in the review or in this stage. Corrected in this stage: the title of the B6 test, the B5 control probe, Q7 and Q8 marked as held, Q8 says which half is seen and which is read, the three "suspected" entries of module 6 (two confirmed as B5 and Q8, D6 to D11 listed as not exercised), a module 6 entry under "Redundancy and gaps".
- Differences between the mapping and the app, all logged: S22 expected the assertion fields hidden without the extension, the app shows them (Q7); S23 expected a failed result after the second Save (new baseline), the app gives an empty one (B5); S18 expected the form and the config to disagree after "Disallow all" twice, the app loses the variable blocks on the second "Allow all" (B6).
- Known gaps, not open rows (from the review): a config box writing its own key, `variables` and `customBlocks` (S17, leaf F3: only bug tests read `variables`, nothing reads `customBlocks`); no task config button on `/show?showStage` (S3); duplicate and export of a sprite (S5); sprite buttons, sprite info lock and stage lock on `/show?showStage` (S5, S6, S8); the time limit reaching `getSubmission` (S24, "used"; module 1 has the over-time test); that a refused time leaves the config unchanged (S25); what an exported `null` or `0` does to a run (Q8, read only); candidate defects D6 to D11 of the mapping; no control for the setup of the B6 and B7 bug tests.
- Nothing was run in this stage. The last full-count script report is `../../filter-report-2026-12-03-modes-task-config-review.txt` (16:35; all four spec files, 29 tests 1/1 and 10/10 on Desktop and iPad Mini landscape), newer than the spec files (EditTaskConfig, ModeControls, SolveModes 16:26; ShowControls 2026-12-02) and than `page-objects/modes-page.ts` (16:25). Shared untracked helpers: `page-objects/modes-page.ts` (also used by EditTaskExport of module 5, `taskConfig` only), `rpc-helpers.ts`, `tasks/task-builders.ts`. No tracked file of the repo is changed; nothing is committed.
- For the mutation stage: `mutant-ideas.json` has 14 ideas. The expected outcomes in mapping.md ("Mutants file") were written before the tests; with the tests of this module most of the "survive" ideas should now be killed, except the F3 ideas (see the gap above). On the iPad project a drag on a block of the test task must be preceded by `scrollBlockIntoView`, or the press lands on the toolbox flyout.

## History of the filter stage

Notes of state.json that later rounds superseded, moved here in the record stage so the state file only says what holds now.

- Filter run of 2026-12-02 (`filter-report-2026-12-02.txt`), ModeControls only (15 tests): all 10/10 on both projects except `lets the editor move a block`, Desktop 20/20 alone, iPad Mini landscape 0/10 (line 133: expected offset -199.05, received -139.05, the block had not moved).
- Filter round 1, 2026-12-03 (`...-round1.txt`): EditTaskConfig, SolveModes, ShowControls (16 tests): accepted, types clean, 1/1 and 10/10 on both projects, no hints, lint clean. Module: 31 tests, 1 below the full pass count.
- Repair 1 (`...-repair1.txt`): the test was wrong, not the app; no bug logged. On iPad Mini landscape (1024x768) the middle of the top block of the editable stack is at x 292 and the toolbox flyout covers x 61 to 312, so the press landed on `path.blocklyFlyoutBackground`; on Desktop the middle is at x 384. Fix: `page.scrollBlockIntoView(visualTopOfEditableStack)` before the drag and an expectation that the grab point is right of the toolbox (same cure as `dragStackBelow` in `freezing-helpers.ts`). The two `/show` tests were probed for a vacuous pass: `/show` has no flyout, the press lands on the workspace background and the drag pans the workspace 60 px, both stacks together, on both projects.
- Filter round 2 (`...-round2.txt`): ModeControls after the repair, 15 tests 1/1 and 10/10 on both projects. Module: 31 tests, none below the full pass count.
- Review (`...-review.txt`): after its edits all four specs, 29 tests, 1/1 and 10/10 on both projects.
