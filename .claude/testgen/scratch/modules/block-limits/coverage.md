# Scenario coverage: Block limits and config

One row per scenario of every mapping. T: tested, a named test would fail for it. P: partly tested. W: only a weak test that cannot fail (unawaited `expect`, always equal values). TODO: no test yet. B: blocked, something was tried and the reason is written down. Nothing may stay TODO or W when a module is called done (see SKILL.md, No shortcuts).

Mapping: [mapping.md](mapping.md)

| # | Scenario | Status | Test or what is missing |
|---|---|---|---|
| S1 | Solve load: limited, unlimited, unlisted | T | existing: loads the allowed blocks correctly |
| S2 | Task blocks are not counted | T | existing (implicit) |
| S3 | Add blocks one by one up to the limit, then one more | T | existing: reduces number of allowed blocks |
| S4 | Disabled state at the limit | T | SolveBlockLimits: disables the block of a type whose limit is used up |
| S5 | Remove a student block | T | existing: removing student-added blocks increases the limit |
| S6 | Delete a stack holding several blocks of one opcode | T | SolveBlockLimits: gives back every block of a deleted stack |
| S7 | Drag a student block onto another sprite | T | existing: dragging a block onto another sprite |
| S8 | Drag onto a sprite at the limit | T | SolveBlockLimitsMore: does not copy a block to another sprite when its limit is used up |
| S9 | Paste a stack with a block at its limit | T | existing: cannot paste a stack containing a block at its usage limit |
| S10 | Paste a stack with two blocks of the same opcode, one slot left | T | SolveBlockLimits: rejects a pasted stack with two blocks of a type with one left |
| S11 | Paste a stack containing an unlisted opcode | T | SolveBlockLimitsMore: rejects a pasted stack with blocks the task does not list, accepts one it does |
| S12 | Flyout block dropped directly onto a sprite thumbnail | T | SolveBlockLimitsMore: counts a block dragged from the toolbox onto another sprite once |
| S13 | Switch sprite keeps the global count | T | SolveBlockLimits: counts the blocks of all sprites |
| S14 | Undo and redo of add and delete | T | SolveBlockLimits: undo and redo |
| S15 | Remount keeps the count | T | SolveBlockLimits: keeps the number of blocks left when the language changes |
| S16 | Run with a clone | T | SolveAssertionScenarios: blocks counted once while a clone is alive (bug B10) |
| S17 | Block config modal cannot be opened in Solve | T | SolveBlockLimitsMore: does not open the block config for students (awaited) |
| S18 | Edit load: all blocks visible, labels from the config | T | existing + EditBlockLimits: lets the editor use a block students may not |
| S19 | Edit: set unlimited, then disabled | T | existing: arbitrary number |
| S20 | Edit: set a fixed number | T | existing: fixed number |
| S21 | Edit: reopen the modal shows the current config | T | EditBlockLimits: shows the limit of the loaded task when the block config is opened |
| S22 | Edit: adding blocks does not change the label | T | EditBlockLimits: keeps the label when the editor adds it |
| S23 | Edit: a block with limit 0 stays draggable | T | EditBlockLimits: lets the editor use a block students may not |
| S24 | Allow all and allow none from the task config | T | existing + EditTaskConfig |
| S25 | Variables and custom blocks | T | SolveToolboxCategories (categories), CustomBlocks (make a block, no counter, input drag into the workspace: bug B12, input dropped on the stage: bug B14, control in edit) |

## Repair after the filter run (2026-12-03, round 2)

- `CustomBlocks.spec.tsx`: the B12 bug test was unstable because of the test, not the app. Two causes, both probed in the browser: (1) the drop point was a fixed 200 px right of the input, which is on the stage on the iPad screen (workspace ends at x = 597), where the refused copy is never taken back (new bug B14); (2) `expect.poll(...).toBe(1)` could see the copy in the about 20 ms between the drop and the undo. The helper `dragReporterOut(pwPage, "workspace" | "stage")` now drops just below the definition (empty on both screens; further down the copy lands in the input of `move 10 steps` on Desktop), and `settledCopiesOfInput` reads the number once it has not changed for 500 ms. The bug test also checks the submission (`copiesOfInputInSubmission`).
- New test for B14 in the same file (dropped on the stage). It belongs to row S25.
- Filters 1 and 2 were run on `CustomBlocks`, `SolveBlockLimits` and `EditBlockLimits` (report: `../../filter-report-2026-12-03-block-limits-round2.txt`): 14 tests, all 1/1, 10/10 Desktop, 10/10 iPad Mini landscape, no hints, lint clean. With the report of 2026-12-02 for `SolveBlockLimitsMore` and `SolveToolboxCategories` (unchanged since), every test of the module is at the full count.

## Review (stage 4, 2026-12-03, by a fresh agent, filters 3 to 5 by reading)

Filter 2 counts are Desktop plus iPad Mini landscape, 10 runs each. Reports: `../../filter-report-2026-12-03-block-limits-review.txt` (CustomBlocks, SolveBlockLimits, EditBlockLimits, rerun after the review edits: 14 tests, all 1/1 and 10/10 + 10/10, no hints, lint clean) and `../../filter-report-2026-12-02.txt` (SolveBlockLimitsMore, SolveToolboxCategories, unchanged since).

| Test | File | Row | F1 | F2 | F3 valuable | F4 right | F5 conforms | Verdict |
|---|---|---|---|---|---|---|---|---|
| disables the block of a type whose limit is used up | SolveBlockLimits | S4 | ok | 20/20 | yes: the only test that reads `disabled-block-button` and `non-interactive` | yes | yes | keep |
| gives back every block of a deleted stack | SolveBlockLimits | S6 | ok | 20/20 | yes (3 back at once) | yes | yes | keep |
| rejects a pasted stack with two blocks of a type that has one left | SolveBlockLimits | S10 | ok | 20/20 | yes (count per type; the existing paste test has one block per type) | yes | yes | keep |
| counts the blocks of all sprites when another sprite is selected | SolveBlockLimits | S13 | ok | 20/20 | yes, after a fix (below) | yes | yes | keep |
| keeps the number of blocks left when the language changes | SolveBlockLimits | S15 | ok | 20/20 | yes (the existing locale test has no student block) | yes | yes | keep |
| gives a block back when its addition is undone and takes it again when redone | SolveBlockLimits | S14 | ok | 20/20 | yes | yes | yes | keep |
| keeps the label of a limited block when the editor adds it | EditBlockLimits | S22 | ok | 20/20 | yes | yes | yes | keep |
| lets the editor use a block that students may not use | EditBlockLimits | S18, S23 | ok | 20/20 | yes | yes | yes | keep |
| shows the limit of the loaded task when the block config is opened (renamed) | EditBlockLimits | S21 | ok | 20/20 | yes (prefill of a limited and of an unlimited block) | yes | yes, after the rename | keep |
| does not copy a block to another sprite when its limit is used up | SolveBlockLimitsMore | S8 | ok | 20/20 | yes | yes | yes | keep |
| rejects a pasted stack with blocks the task does not list, and accepts one it does | SolveBlockLimitsMore | S11 | ok | 20/20 | yes | yes | yes | keep |
| counts a block dragged from the toolbox onto another sprite once | SolveBlockLimitsMore | S12 | ok | 20/20 | yes (7 to 6: fails when refused and when counted twice) | yes | yes; the drag is written with the mouse in the test because the tracked page object has no method for it | keep |
| does not open the block config for students | SolveBlockLimitsMore | S17 | ok | 20/20 | yes: same intent as `cannot open block config menu` in Solve.spec.tsx, whose expectation is not awaited and cannot fail, so not a duplicate | yes | yes | keep |
| lets a student make a custom block when the task allows custom blocks | CustomBlocks | S25 | ok | 20/20 | yes | yes | see the note on the file | keep |
| gives custom blocks and variable blocks no counter | CustomBlocks | S25 | ok | 20/20 | yes, after a fix (below) | yes | see note | keep |
| lets a student drag the input of a custom block out of its definition | CustomBlocks | S25, B12 | ok | 20/20 (as expected failure) | yes, the only test of B12 | bug test: asserts the correct behavior, `test.fail()`, comment says what is wrong | see note | keep |
| shows the copies of the input that are in the submission after the input was dropped on the stage | CustomBlocks | S25, B14 | ok | 20/20 (as expected failure) | yes, the only test of B14 | bug test, `test.fail()`, comment | see note | keep |
| lets the editor drag the input of a custom block out of its definition | CustomBlocks | S25 (control of B12) | ok | 20/20 | yes: shows that the drag helper works, so the B12 failure is the app | yes | see note | keep |
| shows the variables and my blocks categories when the task allows them | SolveToolboxCategories | S25 | ok | 20/20 | yes | yes | yes | keep |
| shows neither category when the task allows neither | SolveToolboxCategories | S25 | ok | 20/20 | yes | yes | yes | keep |
| shows only the category the task allows | SolveToolboxCategories | S25 | ok | 20/20 | yes | yes | yes | keep |

21 tests in the 5 spec files: 21 keep, 0 hold, 0 delete. (The filter note in state.json says 25 tests; 25 is the number of scenarios. The files hold 6 + 3 + 4 + 5 + 3 = 21.) No test failed, so there is no first error to list. Nothing was left unrun.

Fixes made in the review:

- `CustomBlocks.spec.tsx`, "gives custom blocks and variable blocks no counter": the second expectation looked for a counter on `procedures_definition`, a block that is never in the toolbox, so it could not fail, and nothing was asserted about variable blocks although the title names them. Probed in the browser (solve, variables and custom blocks allowed, after Make a Block): the toolbox holds `procedures_call` (the custom block; category null, shape stack) and `data_setvariableto`, `data_changevariableby`, `data_showvariable`, `data_hidevariable` (category data), none with a `block-config-button`. The test now first expects `procedures_call` and `data_setvariableto` in the toolbox and then no counter on either.
- `SolveBlockLimits.spec.tsx`, "counts the blocks of all sprites when another sprite is selected": the label was `6` before the click on Sprite2, so the last expectation could pass before the toolbox was drawn again. It now waits for the empty workspace of Sprite2 first.
- `EditBlockLimits.spec.tsx`: the title "shows the current limit when the block config is opened again" was renamed; the test opens the form once per block on a loaded task and never a second time.

Notes for later stages and for a human:

- `CustomBlocks.spec.tsx` has two top-level `describe` blocks (`/solve custom blocks` and `/edit custom blocks`), against the convention of one route per file. Accepted: the edit test is the control of the B12 bug test and shares its helpers. The file also keeps its locators in file-level helpers and not in a page object; the tracked page objects cannot be changed and no helper for custom blocks exists. Move both when the tests are adopted.
- In the two bug tests `test.fail()` covers the whole test, so a failure in the setup (Make a Block) would also count as the expected failure. The edit control test and the first two tests of the file use the same setup and would show it.
- S21 is pinned for a loaded task only. The mapping also names "set 5, save, open again" and candidate defect 3 (the limit input prefilled with `0` or `-1` for a disabled or an unlimited block); no test reads the input value in those cases. Target for the mutation stage (leaf A4).
- The tests of refused actions (S10, S11, the second drag of S8) expect an unchanged count right after the action, like the existing paste test. They are stable, but only a mutant tells a refusal apart from "not yet applied": check that the mutants of D3, D4 and D5 are killed.
- S16 (B10) is still pinned only by the test in `SolveAssertionScenarios.spec.tsx` (a spec of module 1, not in this module's `specs`). It was not judged or moved here: moving it needs the clone fixture and page object of module 1 and a new filter run. Open for a human or the record stage.

## Record (stage 5, 2026-12-03)

- Scenarios: 25 tested, 0 blocked, 0 open. Tests written for this module: 21 in five untracked spec files (SolveBlockLimits 6, EditBlockLimits 3, SolveBlockLimitsMore 4, CustomBlocks 5, SolveToolboxCategories 3): 21 keep, 0 hold, 0 delete.
- Rows that rest on tests outside this module's spec files: S1, S2, S3, S5, S7, S9, S19, S20 (existing tracked tests in `Solve.spec.tsx` and `Edit.spec.tsx`), S18 and S24 in part (existing; S24 also `EditTaskConfig.spec.tsx` of module modes-task-config), S16 (the B10 bug test in `SolveAssertionScenarios.spec.tsx` of module assertions, verdict hold there: "move it to block limits"; not moved, see state.json).
- Bugs of this module in `../../bugs.md`: B10 (clone counted twice; test in the module 1 spec), B12 and B14 (`CustomBlocks.spec.tsx`, `test.fail`). No quirks.
- Candidate defects 3 to 7 of the mapping are still unconfirmed; 1 and 2 became B10 and B12.

## History of the filter stage

Notes of state.json that later rounds superseded, moved here in the record stage so the state file only says what holds now. Each is as it was written.

- Filter run of 2026-12-02 (filter-report-2026-12-02.txt in the scope folder), filters 1 and 2 on the last batch: Bug test for B12 ('lets a student drag the input of a custom block out of its definition', marked test.fail): the bug shows only 4/10 on Desktop (3/20 alone) and 0/10 on iPad, so the drag often works. B12 is not confirmed as written: check the drag helper and the counter before keeping the bug.
- Filter stage: repair these (round 1 of 3), then rerun the script on the changed files.
- Filter round 1 (2026-12-03): the script was NOT run again; the report of 2026-12-02 23:19 is newer than every spec file of the module (newest: CustomBlocks.spec.tsx, 2026-12-02 16:32), so its results were reported. That report covers only 3 of the 5 spec files: SolveBlockLimitsMore (4 tests), CustomBlocks (4 tests), SolveToolboxCategories (3 tests). Filter 1: all three in the expected place and discovered, no type errors. Filter 2: 10 of 11 tests 1/1, then 10/10 on Desktop and 10/10 on iPad Mini landscape. Below the full count: only the B12 bug test in CustomBlocks.spec.tsx (1/1 single run; 4/10 Desktop, 0/10 iPad; 3/20 alone on Desktop; the report prints no first error for it, since it is test.fail and a 'failure' means the drag worked and the test passed unexpectedly). Hints: no unawaited expectations and lint clean for the module's files.
- GAP: SolveBlockLimits.spec.tsx (6 tests) and EditBlockLimits.spec.tsx (3 tests) are in no saved filter report in the scope folder (not in filter-report-2026-12-02.txt, nor in the three reports of 2026-12-03). Filters 1 and 2 are still to be run on these two files before the filter stage can be set to done; include them in the round 2 run.
