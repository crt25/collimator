# Review (stage 4): Modes and task config

Reviewed on 2026-12-03 by a session that did not write the tests. Filters 3 to 5 by reading. Filters 1 and 2 were run again on all four spec files after the review edits (three specs were edited, the fourth uses the page object that got new getters). Report: `../../filter-report-2026-12-03-modes-task-config-review.txt`.

Result: 31 candidates, **26 keep, 3 hold, 2 deleted**. No test is unstable: each of the 29 remaining tests is 1/1, then 10/10 on Desktop and 10/10 on iPad Mini landscape. Types clean, lint clean, no unawaited expectation, no `waitForTimeout`.

| Test | Spec | Scenario | F1 | F2 Desktop / iPad | F3 valuable | F4 right | F5 conforms | Verdict |
|---|---|---|---|---|---|---|---|---|
| writes the stage interaction setting into the exported task | EditTaskConfig | S19 | ok | 10/10, 10/10 (round 1) | **no: duplicate** | not judged | not judged | **delete** |
| exports the maximum execution time in milliseconds and shows it in seconds | EditTaskConfig | S24 | ok | 10/10, 10/10 | yes (F5, F11, C1) | yes | yes | keep |
| shows the assertion settings even when the task has no assertion blocks | EditTaskConfig | S22 | ok | 10/10, 10/10 | yes (F9) | known quirk? (Q7) | yes | **hold** |
| ticks the variable and custom block boxes when all blocks are allowed | EditTaskConfig | S17 | ok | 10/10, 10/10 | yes after the fix (F3) | yes | yes | keep |
| clears the variable and custom block boxes when no blocks are allowed | EditTaskConfig | S17 | ok | 10/10, 10/10 | yes (F3) | yes | yes | keep |
| allows variable blocks each time all blocks are allowed | EditTaskConfig | S18 | ok | 10/10, 10/10 | yes (C3) | bug test B6, `test.fail()` with comment | yes | keep |
| restores the block limits and the stage interaction when the task config is closed without saving | EditTaskConfig | S20 | ok | 10/10, 10/10 | yes after the fix (F6) | yes | yes | keep |
| shows the saved maximum execution time again when the task config is closed without saving | EditTaskConfig | S26 | ok | 10/10, 10/10 | yes (F12) | bug test B7, `test.fail()` with comment | yes | keep |
| exports a maximum execution time of zero as zero | EditTaskConfig | S25 | ok | 10/10, 10/10 | yes (F12) | known quirk? (Q8) | yes | **hold** |
| exports an empty maximum execution time as null | EditTaskConfig | S25 | ok | 10/10, 10/10 | yes (F12) | known quirk? (Q8) | yes | **hold** |
| keeps a correct solution correct when the task config is saved again | EditTaskConfig | S23 | ok | 10/10, 10/10 | yes (F10) | bug test B5, `test.fail()` with comment; control probed | yes | keep |
| shows students no button to add an extension and only the code tab | SolveModes | S2, S4 | ok | 10/10, 10/10 | yes (G2, R7) | yes | yes after the fix | keep |
| locks the stage for students when the task does not allow interaction (was: "... unless the task allows interaction") | SolveModes | S8 | ok | 10/10, 10/10 | yes (G8) | yes | yes after the rename | keep |
| lets students use the stage when the task allows interaction | SolveModes | S9 | ok | 10/10, 10/10 | yes (G9) | yes | yes | keep |
| shows the stage and its controls only when the page is asked for them | ShowControls | S10 | ok | 10/10, 10/10 | yes (R6; the existing test is not awaited) | yes | yes | keep |
| shows no tab and no button to add an extension | ShowControls | S2, S4 | ok | 10/10, 10/10 | yes (R7) | yes | yes | keep |
| shows the code, costumes and sounds tabs | ModeControls | S4 | ok | 10/10, 10/10 | yes (R7) | yes | yes | keep |
| shows the buttons to add a sprite and a backdrop, and to delete a sprite | ModeControls | S5 | ok | 10/10, 10/10 | yes (control of G4) | yes | yes after the fix | keep |
| lets the editor change the position of a sprite | ModeControls | S6 | ok | 10/10, 10/10 | yes after the fix (control of G5) | yes | yes after the fix | keep |
| leaves the stage open to clicks | ModeControls | S8 | ok | 10/10, 10/10 | yes (G8) | yes | yes | keep |
| lets the editor move a block | ModeControls | S11 | ok | 10/10, 10/10 | yes (control of the two show tests) | yes | yes | keep |
| rejects a maximum execution time that is out of range or not a whole number | ModeControls | S25 | ok | 10/10, 10/10 | yes (F12) | yes | yes after the fix | keep |
| hides the task config button in full screen and shows it again after | ModeControls | S12, S3 | ok | 10/10, 10/10 | yes | yes | yes after the fix | keep |
| shows students no button to add or delete a sprite or a backdrop | ModeControls | S5 | ok | 10/10, 10/10 | yes (G4) | yes | yes after the fix | keep |
| shows the position of a sprite to students without letting them change it | ModeControls | S6 | ok | 10/10, 10/10 | yes (G5) | yes | yes after the fix | keep |
| shows no task config button to students | ModeControls | S3 | ok | 10/10, 10/10 (round 2) | **no: duplicate** | not judged | not judged | **delete** |
| hides the motion blocks when students select the stage | ModeControls | S7 | ok | 10/10, 10/10 | yes (G7; the existing test is not awaited) | yes | yes | keep |
| switches between full screen and the normal view | ModeControls | S12 | ok | 10/10, 10/10 | yes (G10; the existing test is not awaited) | yes | yes | keep |
| does not let a block be moved on /show | ModeControls | S11 | ok | 10/10, 10/10 | yes (R4; the existing test cannot fail) | yes | yes after the fix | keep |
| does not let a block be moved on /show?showStage | ModeControls | S11 | ok | 10/10, 10/10 | yes (R4) | yes | yes after the fix | keep |
| shows the assertion state without any click | ModeControls | S13 | ok | 10/10, 10/10 | yes (G13) | yes | yes after the fix | keep |

No test failed, so there is no first error to list. Nothing was left unrun.

## The holds (a human decides)

1. `shows the assertion settings even when the task has no assertion blocks` (EditTaskConfig, S22, Q7). The form hides the enable box and the time field unless the assertions extension is loaded (`TaskConfig.tsx:272`), and the test shows that on `/edit` they are there for a task without any assertion block. Either the editor loads the extension on purpose (then the gate never hides anything in edit and the test is right), or the fields should be hidden. Keep if intended; otherwise a bug test that expects no fields.
2. `exports a maximum execution time of zero as zero` (EditTaskConfig, S25, Q8). `min="0"` allows zero, so the form does what its markup says, but a limit of 0 ms is of no use to a task.
3. `exports an empty maximum execution time as null` (EditTaskConfig, S25, Q8). An empty field is saved as `NaN` and exported as `null`. The comment in the test says a submission then stops the run at once: that part is read from the code (`setTimeout` with `null`), no test and no probe shows it. If the maintainers call this a bug, the test becomes a bug test that expects the form to refuse an empty field or to keep the old value.

The load side of the same values (a `crt.json` with `0` or `null`) is Q14, held in module 5.

## Deleted

- `writes the stage interaction setting into the exported task` (EditTaskConfig.spec.tsx). Duplicate: `exports the block limit, the stage interaction and the freeze state the editor has set` (EditTaskExport.spec.tsx, kept in the review of module 5) ticks the same box, saves, and expects the same `enableStageInteractions: true` in the exported `crt.json`. Row S19 now names that test.
- `shows no task config button to students` (ModeControls.spec.tsx). Duplicate: the existing `cannot open task config` (Solve.spec.tsx) awaits `openTaskConfigButton` `toHaveCount(0)` on `/solve` with the same task; only its second expectation is not awaited. Row S3 names it.

No copy of the deleted tests is kept in the state folder; both can be rewritten from these descriptions.

## Fixes made in the review

All in untracked files. The script was run on all four specs afterwards.

- **ModeControls, locators out of the tests.** The tests held raw locators (`getByRole("button", { name: "Choose a Sprite" })`, `[class*="delete-button_"]`, `[class*="sprite-info"] input`, `getByTestId("assertion-state")`). They are getters of `page-objects/modes-page.ts` now: `addSpriteButton`, `addBackdropButton`, `deleteSpriteButton`, `spriteInfo.x`, `assertionState`. The file used `RpcPage` and `ModesPage` side by side for the same page; it uses `ModesPage` only.
- **ModeControls, the two show tests.** They carried the ids of two task blocks as strings. They load the task with `TestTaskPage.load` and use `taskBlocks.catActor`, like the edit test next to them and the existing `cannot move blocks`. Because the load now resets the zoom, the drag was probed again: on `/show` and `/show?showStage`, Desktop and iPad, the press lands on `rect.blocklyMainBackground` and both stacks move 60 px together. So the drag is live and the tests would see a stack that moves alone.
- **ModeControls, `lets the editor change the position of a sprite`.** `fill` does not need pointer events, so the test passed whether or not the field was locked. It also expects the field not to have `pointer-events: none`, the opposite of what the solve test expects.
- **ModeControls, structure.** The describe `/edit full screen` held one test with the same `beforeEach` as `/edit controls`; the test is in `/edit controls` now.
- **EditTaskConfig, controls.** `ticks the variable and custom block boxes ...` first expects both boxes not ticked (the task has neither key); without that a box that starts ticked would pass. `restores the block limits ...` expects the label `0` after "Disallow all blocks" and before the close, so the `7` at the end can only come from the restore.
- **EditTaskConfig, comments.** "Known bug candidate" of the B7 test is the confirmed B7. The inline comment of the B5 test described the fault the mapping predicted (a new baseline), not what the app does (an empty result); it says what the test relies on. The zero test has the quirk note the null test already had.
- **SolveModes.** `tabs` was only counted (`toHaveCount(1)`) under a title that says "only the code tab"; it is compared by text, `["Code"]`. `locks the stage for students unless the task allows interaction` only shows the locked half, the test after it shows the other; renamed to `... when the task does not allow interaction`.
- Not changed: the line endings (EditTaskConfig, ModeControls and `modes-page.ts` have CRLF, SolveModes and ShowControls LF; prettier is clean when told the line ending, eslint is clean). The `beforeEach` of ShowControls does not open the page, because its tests open two urls; the tests do it.

## Probe of the B5 test

The test had no control: nothing showed that `getTask` returns the passed assertion when the form is *not* saved a second time, so the empty result could have come from `getTask` itself. Probe (a temporary spec, deleted; Desktop, build target, 3 runs each, same result every run), same steps as the test up to the first run with one passed assertion, then:

| Step before `getTask` | passed | failed |
|---|---|---|
| nothing | 1 | 0 |
| open the task config, close with the X | 1 | 0 |
| open the task config, Save | 0 | 0 |

So the second Save is the cause, and B5 stands as logged.

## Notes for later stages

- **Not pinned by any passing test** (rows are T because another part of them is tested):
  - S17, leaf F3: that a config box writes its own key. Only the bug tests of B6 and B8 read `allowedBlocks.variables` in the export, and both are expected to fail; nothing reads `customBlocks`, and the label of a variable or custom block after a tick is not read. A mutant that swaps the two keys or drops the write of one box survives. First target of the mutation stage for this module (mutant ideas for F3 exist).
  - S3: no task config button on `/show?showStage` (the mapping asked for it).
  - S5: duplicate and export of a sprite (context menu); only add and delete are read.
  - S5, S6, S8 on `/show?showStage`: sprite buttons, sprite info lock and stage lock are read on `/edit` and `/solve` only. S13 and S10 are the only show rows with a stage.
  - S24: "used" (the time limit reaching `getSubmission`) is not read here; module 1 has the over-time test (Q2).
  - S25: for `200`, `1.5` and `-1` the test reads `input.validity` and that the form stays open after Save with `-1`; that nothing was written to the config is not read.
- **All-negative tests.** `shows students no button to add or delete a sprite or a backdrop` and `shows no tab and no button to add an extension` only expect counts of 0. They rest on the page being drawn when the load is answered, and on the edit tests that show the same locators find something. A renamed class or button title would make them pass for nothing; the edit counterparts would fail then.
- **Bug tests.** `test.fail()` covers the whole test, so a broken setup whose failure is an expectation also counts as the expected failure. B5 has the probe above; B6 and B7 have no control in the test (same remark as for B1, B4, B8, B9).
- **Record stage:** `bugs.md` names the B6 test "ticks the variable blocks box each time all blocks are allowed", its title is "allows variable blocks each time all blocks are allowed"; add the B5 control; mark Q7 and Q8 as held; `scope.md` row 6: 26 kept, 3 held, 2 deleted.
- **Layout, for a human.** `ModeControls.spec.tsx` has tests of three routes in three describes ("/edit controls", "/solve controls in detail", "/show controls in detail"), while the repo has one spec file per route with one describe, and SolveModes and ShowControls already exist for two of the routes. Folding them is a move of code only; it was not done here because the reports and `coverage.md` name the tests by file.
- `page-objects/modes-page.ts` is shared with `EditTaskExport.spec.tsx` (module 5), which uses `taskConfig` only; the new getters do not touch it. `rpc-page.ts` is still used by other specs.
