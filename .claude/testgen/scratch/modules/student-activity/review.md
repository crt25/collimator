# Review (stage 4, filters 3 to 5, by reading): Student activity tracking

Filters 1 and 2: see filter-report-round1.txt and filter-report-round2.txt. All 47 tests pass 10/10 on Desktop and iPad after the round-2 repair (test.slow() on three tests). Tests still unstable after the repair rounds: none.
Filter 3 by reading: every scenario row S1-S44, S46, S47 has its own test, no test repeats another one, no unawaited expectation, no waitForTimeout (script hints clean), every anchor (activitiesUntilStop, response of exportTask/getHeight) can fail. S35 is also asserted incidentally in Solve.spec, the dedicated test is kept.
Filter 5: names are lowercase sentences, one describe per file, page object (ActivityPage) and helpers (activity-helpers, rpc-helpers) used, prettier clean, lint and types clean (round 2). No cosmetic fix and no structural finding. Nothing deleted.

| Test (file) | Row | Verdict | Note |
|---|---|---|---|
| SolveStageActivity: reports the green flag with an empty payload and the project | S1 | keep | |
| reports every press of the green flag | S2 | keep | |
| reports the stop button with an empty payload and the project | S3 | keep | |
| reports the stop button when nothing runs | S4 | keep | |
| does not report a shift-click on the green flag | S5 | keep | |
| sends the project of the student with the green flag | S6 | keep | |
| reports no activity when a task is loaded | S35 | keep | |
| reports a block once when the student switches sprites back and forth | S36 | keep | slow() |
| sends the project of the sprite on which the block is created | S37 | keep | slow() |
| does not report an undone action | S38 | HOLD | known quirk? Q15, undo is not reported |
| does not report a click on a script | S39 | keep | |
| does not report a comment on the workspace | S40 | keep | |
| does not report a comment that is added to a block | S41 | keep | |
| reports a created block once after the language is changed | S43 | keep | |
| sends every activity as a request of its own | S44 | keep | |
| logs an error when the green flag cannot be reported | S46 | HOLD | known quirk? the second half pins Q16 (unhandled rejection of the run request before a task) |
| logs the error of the platform and goes on reporting | S47 | keep | |
| EditStudentActivity: both tests | S7, S42 | keep | |
| ShowStudentActivity: does not report the green flag and stop of a viewer | S8 | keep | |
| SolveBlockActivity: new block on the empty canvas / lone new block / project with new block | S9, S10, S11 | keep | |
| reports a new block attached to a stack as created and then as moved | S12 | keep | |
| reports a pasted stack as one created block | S13 | keep | |
| does not report a pasted block that the block limit rejects | S14 | keep | |
| reports a block pulled out of a stack as moved, with its old parent | S15 | keep | |
| reports a dragged stack of two blocks as moved, without parents | S16 | keep | |
| does not report a lone block that is dragged to another place | S17 | keep | |
| reports a block moved from one stack into another as two moves | S18 | HOLD | known quirk? Q17, no activity has both parents |
| reports the block below an inserted block as moved to its new parent | S19 | HOLD | known quirk? the move of the new block is reported twice (create, move, move, move); not yet in bugs.md as a quirk |
| reports a new block dropped into the body of a lone repeat block as moved | S20 | keep | test.fail, bug B16, asserts correct behavior |
| sends the new structure of the stacks when a block is moved | S21 | keep | |
| reports a block dragged to the toolbox as deleted | S22 | keep | |
| lists the blocks below the top one when a stack is deleted | S23 | keep | |
| sends the project without the block when a block is deleted | S24 | keep | |
| does not report a stack of the task that is dragged to the toolbox and put back | S25 | keep | |
| reports a block deleted from the middle of a stack with the keyboard, after the move of the block below it | S26 | keep | |
| reports a choice in a dropdown as a change of the block that holds the dropdown | S27 | HOLD | known quirk? Q18, the change names the shadow menu block |
| reports a changed field only after a second | S28 | keep | slow() |
| reports a typed number once, not once for every key | S29 | HOLD | known quirk? line `blockId not.toBe(idOf(block))` pins Q18 (shadow block named) |
| reports a typed number with the value the field had before the edit | S29 | keep | test.fail, bug B17 |
| reports the changes of two different fields one after the other | S30 | keep | |
| reports a changed field at once, and first, when another block action follows | S31 | keep | asserts the menu block type (Q18) only as part of an ordering check |
| reports a field that was changed and changed back within a second as one change | S32 | HOLD | known quirk? Q19, the platform is told of a change from a value it never saw |
| sends the project with the new value when a field is changed | S33 | keep | |
| reports a changed field at once when the student selects another sprite | S34 | keep | its payload also names the shadow block (Q18) |

Counts: 47 tests, keep 40, hold 7, delete 0.
For a human: the 7 holds are all behavior that may be intended or may be a defect: Q15, Q16, Q17, Q18 (S27, S29), Q19 and the doubled move of S19 (new, add as a quirk in the record stage). If a hold is confirmed as intended, the test is kept as it is; if it is a defect, the test is rewritten to assert the correct behavior with test.fail().
