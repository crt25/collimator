# Review: Target pane and sprites (stage 4)

Done 2026-12-08 by a fresh agent that did not write the tests. Filters 1 and 2 come from the script report `filter-report-repair1.txt` (Edit and Solve, 13:22 on 2026-12-04, newer than every spec file and `page-objects/target-pane.ts`) and `filter-report-r1.txt` (Show, unchanged since round 1). Filters 3 to 5 by reading, following `filtering-test-candidates` steps 3 to 6. Filter 3 measure (characterization): the test pins the observable behavior of a scenario row that no other test pins, and its assertions can fail.

## Important: the spec files are tracked now

`SolveTargetPane.spec.tsx`, `EditTargetPane.spec.tsx`, `ShowTargetPane.spec.tsx` and `page-objects/target-pane.ts` are no longer untracked: they are in commit `390cdca5` ("test(scratch): add characterization tests for the scratch app", 2026-12-04 18:38, made by the user after the filter stage). `git diff HEAD` on them is empty. The rule "never edit tracked files" therefore forbids applying the review's edits in this stage. **No spec file was changed.** The cosmetic fixes below are listed for a human to apply (or to approve that a later agent applies them). No test is deleted, so no removal is pending.

## Verdicts

Counts: 68 tests, 64 keep, 4 hold, 0 delete. Hints of the script: none (no unawaited expects, no waitForTimeout, lint clean, tsc clean in these files).

### SolveTargetPane.spec.tsx (31)

| Test | Row | F1 | F2 Desktop / iPad | F3 | F4 | F5 | Verdict |
|---|---|---|---|---|---|---|---|
| lists one tile per sprite in task order and leaves the stage out | S1 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| selects the first sprite after the load | S2 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| shows the costume of a sprite on its tile | S3 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| shows the minimal stage tile with the backdrop count and no add button | S4 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| selects another sprite when its tile is clicked | S7 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| shows the blocks of the first sprite again when its tile is clicked again | S8 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| highlights a sprite on the stage when its tile is clicked | S9 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| does not highlight anything when the stage tile is clicked | S9 | ok | 10/10, 10/10 | ok (weak, see notes) | ok | ok | keep |
| selects the stage when the minimal stage tile is clicked | S10 | ok | 10/10, 10/10 | ok (Solve.spec "can select the stage" has unawaited expects, pins nothing) | ok | ok | keep |
| shows an empty and disabled sprite info while the stage is selected | S11 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| keeps the scroll and zoom of the workspace of a sprite while another is selected | S14 | ok | 10/10, 10/10 | ok (zoom only) | ok | cosmetic: name says scroll | keep (rename pending) |
| does not undo into the history of another sprite after a sprite switch | S15 | ok | 10/10, 10/10 | ok | ok (Scratch clears the undo stack on a switch) | ok | keep |
| shows the values of a sprite to students without letting them change them | S16 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| lets students reorder the sprites by dragging a tile | S37 | ok | 10/10, 10/10 | ok | **known quirk? (Q23)** | ok | **hold** |
| copies a block dropped on another sprite into it | S38 | ok | 10/10, 10/10 | ok (SolveBlockLimitsMore sees the count only; this pins the opcode in the submission) | ok | ok | keep |
| keeps the block in the source sprite and leaves it the editing target | S39 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| copies the whole stack when its top block is dropped on another sprite | S40 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| places a copy at the top left of a sprite that was never opened | S41 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| places a copy by the zoom stored for a sprite that was opened | S42 | ok | 10/10, 10/10 | ok (weak, see notes) | ok | ok | keep |
| lets the receiving tile glow until the pointer leaves it | S43 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| raises the other sprites and not the edited one during a block drag | S44 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| does not copy a block dropped on the tile of the edited sprite | S45 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| does not copy a block dropped on the minimal stage tile | S46 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| moves a block dragged from the toolbox onto another sprite there without keeping it | S49 | ok | 10/10, 10/10 | ok (SolveBlockLimitsMore pins the counter only; this pins where the block ends up) | ok | ok | keep |
| does not copy a block that the limit refuses and does not make the tile glow | S50 | ok | 10/10, 10/10 | ok (the "one copy, not two" part repeats SolveBlockLimitsMore; the no-glow part is new) | ok | ok | keep |
| takes the raised look off the tiles after a copy that the limit refuses | S50, B18 | ok | 10/10, 10/10 | ok | ok: test.fail with the correct behavior and a comment | ok | keep |
| does not select a tile that was dragged a little and keeps the order of the sprites | S56 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| works with a single sprite | S57 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| shows the sprites of a task that is loaded into a page that already has one | S58 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| offers students no context menu on a tile | S25 | ok | 10/10, 10/10 | ok (weak, see notes) | ok | ok | keep |
| covers the sprite pane with the stage in full screen | S6 | ok | 10/10, 10/10 | ok | ok | ok | keep |

### EditTargetPane.spec.tsx (35)

| Test | Row | F1 | F2 Desktop / iPad | F3 | F4 | F5 | Verdict |
|---|---|---|---|---|---|---|---|
| shows the full stage tile, the add menus and the delete button of the selected sprite only | S5 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| selects the stage when the full stage tile is clicked | S12 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| shows an empty and disabled sprite info while the stage is selected | S11 | ok | 10/10, 10/10 | ok (edit renders the editable sprite info, solve the read-only one) | ok | ok | keep |
| shows the position of the selected sprite in the position blocks of the toolbox | S13 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| moves the sprite to the x and y typed into the sprite info | S17 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| applies the size and direction typed into the sprite info | S18 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| hides and shows the sprite with the buttons of the sprite info | S19 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| applies the rotation style chosen in the direction popover | S20 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| renames the selected sprite and its tile | S21 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| gives a sprite renamed to a name that is taken another name | S22 | ok | 10/10, 10/10 | ok | ok (the VM's unique-name rule, as in Scratch) | ok | keep |
| deletes the selected sprite at once, without a confirmation | S23 | ok | 10/10, 10/10 | ok | **known quirk? (Q24)** | ok | **hold** |
| selects the stage after the last sprite was deleted | S24 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| offers duplicate, export and delete in the context menu of a tile | S25 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| duplicates a sprite with its blocks and selects the copy | S26 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| deletes a sprite that is not selected from its context menu | S27 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| exports a sprite as a sprite3 file named after it | S28 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| opens the sprite library and closes it again | S29 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| adds the sprite chosen in the library and selects it | S30 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| returns to the code tab after a sprite from the library was added | S30, B19 | ok | 10/10, 10/10 | ok | ok: test.fail with a comment | ok | keep |
| adds an empty sprite and selects it when Paint is chosen | S31 | ok | 10/10, 10/10 | ok | ok | cosmetic: helper `PaneBlocks` | keep (fix pending) |
| opens the costumes tab after Paint | S31, B19 | ok | 10/10, 10/10 | ok | ok: test.fail with a comment | ok | keep |
| adds one random sprite when Surprise is chosen | S32 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| adds a sprite named after an uploaded image file | S33 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| adds one sprite for every uploaded file | S34 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| adds no sprite and shows no message for an upload that is not a sprite file | S35 | ok | 10/10, 10/10 | ok | **known quirk? (Q21)** | ok | **hold** |
| leaves anchor elements in the page for every sprite export | S28 (suspected defect 4) | ok | 10/10, 10/10 | ok | **known quirk? (Q22): pins a leak** | ok | **hold** |
| reorders the sprites when a tile is dragged onto another | S36 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| reorders the sprites after one of them was renamed | S36 (suspected defect 10) | ok | 10/10, 10/10 | ok | ok | ok | keep |
| copies a block dropped on another sprite without a limit | S48 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| copies a block dropped on the full stage tile to the stage | S47 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| copies a costume dragged onto another sprite to it | S51 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| duplicates a costume dropped on its own sprite | S52 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| raises every tile, the edited one too, while a costume is dragged | S53 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| copies a sound dragged onto another sprite to it | S54 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| copies a costume dropped on the full stage tile as a backdrop | S55 | ok | 10/10, 10/10 | ok | ok | ok | keep |

### ShowTargetPane.spec.tsx (2)

| Test | Row | F1 | F2 Desktop / iPad | F3 | F4 | F5 | Verdict |
|---|---|---|---|---|---|---|---|
| shows the sprite tiles and the stage tile with the stage | S6 | ok | 10/10, 10/10 (round 1) | ok | ok | ok (own `open` helper instead of `beforeEach`: the URL differs per test, acceptable) | keep |
| shows no sprite tile and no stage tile without the stage | S6 | ok | 10/10, 10/10 (round 1) | ok | ok | ok | keep |

## Held tests (need a human)

All four pass 10/10; they are held by filter 4 because they pin behavior that may be unintended. A human decides per quirk: intended (then keep) or bug (then the test asserts the correct behavior under `test.fail()` and the quirk becomes a B number).

- Q23, Solve "lets students reorder the sprites by dragging a tile": students change the sprite order in solve and it reaches the submission; every other sprite change is hidden in solve.
- Q24, Edit "deletes the selected sprite at once, without a confirmation": no confirmation and no restore for a teacher.
- Q21, Edit "adds no sprite and shows no message for an upload that is not a sprite file": a failed upload is silent.
- Q22, Edit "leaves anchor elements in the page for every sprite export": pins a DOM leak (stray `<a>` per export). Most likely a bug; if so, the test should assert that no anchor stays and be marked `test.fail()`.

## Cosmetic fixes found (not applied: the files are tracked)

1. `EditTargetPane.spec.tsx` line 772: the helper `function PaneBlocks(...)` is PascalCase and a function declaration, while the other helpers of the file and of the repo are camelCase arrow constants. Fix: drop the helper and write line 444 as `expect(TargetPanePage.blocksOf(sprite3)).toHaveLength(0);`, or rename it to `const blockCount = (...)`.
2. `SolveTargetPane.spec.tsx` line 222: the name "keeps the scroll and zoom of the workspace of a sprite while another is selected" promises scroll, but the test checks the zoom only (scroll cannot be set on the iPad project). Fix: rename to "keeps the zoom of the workspace of a sprite while another is selected" and update row S14 of coverage.md.
3. `SolveTargetPane.spec.tsx`: the stage is selected with `page.selectStage()` in one test (line 192) and `pane.selectStage()` in another (line 179). Same method (inherited); harmless, optional to unify.

## Weak spots (kept, but noted for the mutation stage)

- S42, "places a copy by the zoom stored for a sprite that was opened": asserts only that the copy is not at (44, 44). The observed position after two zoom-in clicks is (-3, -19) on both projects (coverage.md); pinning it would make the test stronger. A mutant that puts the copy anywhere else but (44, 44) survives.
- S9, "does not highlight anything when the stage tile is clicked": no highlight exists before the click either, so the test only fails if the stage click creates one. A stronger form clicks Sprite2 first (highlight 1), then the stage.
- S25 solve, "offers students no context menu on a tile": `toHaveCount(0)` passes at once; a menu that opened a few frames late would be missed. The Edit test shows the same right click opens the menu in edit, which is the control.
- B18 bug test: a failing setup also passes under `test.fail()`; its setup is the S50 test, which passes on its own.
- S14: Sprite2's own default scale is not checked (not observable without a block).

## Not run

Nothing was run in this stage: the last script reports are newer than the spec files and the page object, and no spec file was changed.
