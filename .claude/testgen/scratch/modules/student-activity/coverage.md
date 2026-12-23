# Scenario coverage: Student activity tracking

One row per scenario of every mapping. T: tested, a named test would fail for it. P: partly tested. W: only a weak test that cannot fail (unawaited `expect`, always equal values). TODO: no test yet. B: blocked, something was tried and the reason is written down. Nothing may stay TODO or W when a module is called done (see SKILL.md, No shortcuts).

Mapping: [mapping.md](mapping.md)

Spec files (all untracked, in `apps/scratch/src/__tests__/`): `SolveStageActivity.spec.tsx` (stage controls, not-reported cases, sending), `SolveBlockActivity.spec.tsx` (block gestures: create, move, delete, change), `EditStudentActivity.spec.tsx`, `ShowStudentActivity.spec.tsx`. Helpers: `activity-helpers.ts`, `page-objects/activity-page.ts`. The title of a test is given without its describe.

| # | Scenario | Status | Test or what is missing |
|---|---|---|---|
| S1 | Green flag while solving is reported | T | SolveStageActivity: reports the green flag with an empty payload and the project |
| S2 | Every press of the green flag is reported | T | SolveStageActivity: reports every press of the green flag |
| S3 | Stop while solving is reported with an empty payload and a snapshot | T | SolveStageActivity: reports the stop button with an empty payload and the project |
| S4 | Stop is reported even when nothing runs | T | SolveStageActivity: reports the stop button when nothing runs |
| S5 | Shift-click on the green flag is not a run | T | SolveStageActivity: does not report a shift-click on the green flag (asserts the turbo mode label as the positive step, and no `postSolutionRun`) |
| S6 | The green flag snapshot is the student's current project | T | SolveStageActivity: sends the project of the student with the green flag (one more `motion_movesteps` than in the snapshot of the first press) |
| S7 | A teacher's stage controls are not reported | T | EditStudentActivity: does not report the green flag and stop of a teacher (task loaded first; the `exportTask` response is the anchor) |
| S8 | A viewer's stage controls are not reported | T | ShowStudentActivity: does not report the green flag and stop of a viewer (task loaded first; the `getHeight` response is the anchor) |
| S9 | A new block dropped on the empty canvas is reported as created | T | SolveBlockActivity: reports a new block on the empty canvas as created |
| S10 | A lone new block produces no move activity | T | SolveBlockActivity: does not report a lone new block as moved |
| S11 | The snapshot of a create contains the new block | T | SolveBlockActivity: sends the project with the new block when a block is created |
| S12 | A new block attached to a stack is reported as created, then as moved | T | SolveBlockActivity: reports a new block attached to a stack as created and then as moved |
| S13 | A pasted stack is reported as created | T | SolveBlockActivity: reports a pasted stack as one created block (probe result: one `create` for the top block, no `move`) |
| S14 | A creation the block limit rejects is not reported | T | SolveBlockActivity: does not report a pasted block that the block limit rejects |
| S15 | A block pulled out of a stack is reported as moved, with its old parent | T | SolveBlockActivity: reports a block pulled out of a stack as moved, with its old parent (probe result: exactly one `move`) |
| S16 | A whole stack of two or more blocks dragged elsewhere is reported as moved without parents | T | SolveBlockActivity: reports a dragged stack of two blocks as moved, without parents |
| S17 | A lone block dragged elsewhere is not reported | T | SolveBlockActivity: does not report a lone block that is dragged to another place |
| S18 | A block moved from one stack into another is reported with both parents | T | SolveBlockActivity: reports a block moved from one stack into another as two moves (the app differs from the mapping: two `move` activities, the first with the old parent and `newParentId: null`, the second with `oldParentId: null` and the new parent; no activity has both. Quirk Q17) |
| S19 | A new block inserted between two blocks: the block below it is re-parented | T | SolveBlockActivity: reports the block below an inserted block as moved to its new parent (probe result: create, move of the new block, move of the block below, move of the new block again) |
| S20 | A block dropped into the C-shape of a lone block | T | SolveBlockActivity: reports a new block dropped into the body of a lone repeat block as moved (`test.fail`, bug B16) |
| S21 | The snapshot of a move shows the new structure | T | SolveBlockActivity: sends the new structure of the stacks when a block is moved |
| S22 | A student's single block dragged to the toolbox is reported as deleted | T | SolveBlockActivity: reports a block dragged to the toolbox as deleted |
| S23 | A deleted stack lists the blocks below the top one | T | SolveBlockActivity: lists the blocks below the top one when a stack is deleted |
| S24 | The snapshot of a delete no longer has the block | T | SolveBlockActivity: sends the project without the block when a block is deleted |
| S25 | A reverted deletion of a task block is not reported as deleted | T | SolveBlockActivity: does not report a stack of the task that is dragged to the toolbox and put back (probe result: no activity at all, not even a move) |
| S26 | Deleting a block out of the middle of a stack with the keyboard | T | SolveBlockActivity: reports a block deleted from the middle of a stack with the keyboard, after the move of the block below it |
| S27 | A dropdown choice is reported as a block change | T | SolveBlockActivity: reports a choice in a dropdown as a change of the block that holds the dropdown (names the menu shadow block, quirk Q18; `group` is `""`) |
| S28 | A field change is reported only after about a second | T | SolveBlockActivity: reports a changed field only after a second (stopped clock) |
| S29 | Typing a number is reported once, not per keystroke | T | SolveBlockActivity: reports a typed number once, not once for every key; and the bug test SolveBlockActivity: reports a typed number with the value the field had before the edit (`test.fail`, bug B17, suspected defect 1) |
| S30 | Changes of two different fields are both reported | T | SolveBlockActivity: reports the changes of two different fields one after the other |
| S31 | A pending field change is sent at once when another block action follows | T | SolveBlockActivity: reports a changed field at once, and first, when another block action follows |
| S32 | A field changed and changed back within a second | T | SolveBlockActivity: reports a field that was changed and changed back within a second as one change (quirk Q19) |
| S33 | The snapshot of a change has the new value | T | SolveBlockActivity: sends the project with the new value when a field is changed |
| S34 | A field change is still reported when the student switches sprite right after it | T | SolveBlockActivity: reports a changed field at once when the student selects another sprite |
| S35 | Loading a task sends no activity | T | existing: Solve.spec "resets to the initial state when running" (first assertion, posted methods are `loadTask` and `postTaskStarted`); also SolveStageActivity: reports no activity when a task is loaded (reads the activities after `postTaskStarted`) |
| S36 | Switching sprites sends no activity, and tracking goes on once per action afterwards | T | SolveStageActivity: reports a block once when the student switches sprites back and forth |
| S37 | A block created on another sprite is reported with that sprite's snapshot | T | SolveStageActivity: sends the project of the sprite on which the block is created |
| S38 | Undo of a student's action is not reported | T | SolveStageActivity: does not report an undone action (quirk Q15; the snapshot of the stop already lacks the block) |
| S39 | Clicking a script to run it is not reported | T | SolveStageActivity: does not report a click on a script |
| S40 | A workspace comment is not reported | T | SolveStageActivity: does not report a comment on the workspace |
| S41 | A comment added to a block | T | SolveStageActivity: does not report a comment that is added to a block (probe result: nothing is posted, so the predicted `blockChange` with `element: "comment"` does not happen; suspected defect 6 is not reachable from a comment) |
| S42 | A teacher's block edits are not reported | T | EditStudentActivity: does not report the blocks a teacher creates, changes and deletes (clock stopped, then 2 s passed, then the `exportTask` response) |
| S43 | Tracking continues after the language changes | T | SolveStageActivity: reports a created block once after the language is changed (the anchor is the green flag, the stop button has a French title) |
| S44 | Every activity is its own request | T | SolveStageActivity: sends every activity as a request of its own |
| S45 | A block action before any task was loaded cannot be sent and does not break the editor | B | Tried: (1) the toolbox of `/solve` without a task is empty ("All blocks are disabled"), so `createNewStack` finds no block; (2) a block made with the editor's own interface (`Blockly.getMainWorkspace().newBlock(...)` for `motion_movesteps`, `procedures_definition` and `data_setvariableto`, probed in the browser): the block limits refuse every block ("Block ... is not allowed, blocking addition of stack"), the event is not tracked and no error is logged, the block is not on the canvas. So the create sender cannot run before a task; the same catch of the sender is pinned by S47. The green flag sender before a task is S46 |
| S46 | The green flag before any task was loaded cannot be sent | T | SolveStageActivity: logs an error when the green flag cannot be reported (console error of the sender, nothing posted; the unhandled rejection of the run request is pinned as quirk Q16) |
| S47 | An activity the platform answers with an error is logged and the next one is still sent | T | SolveStageActivity: logs the error of the platform and goes on reporting |
