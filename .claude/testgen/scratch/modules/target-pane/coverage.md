# Scenario coverage: Target pane and sprites

One row per scenario of the mapping. T: tested, a named test would fail for it. P: partly tested. W: only a weak test that cannot fail (unawaited `expect`, always equal values). TODO: no test yet. B: blocked, something was tried and the reason is written down. Nothing may stay TODO or W when a module is called done (see SKILL.md, No shortcuts).

Mapping: [mapping.md](mapping.md)

Spec files (new, untracked, in `apps/scratch/src/__tests__/`): `SolveTargetPane.spec.tsx` (route /solve), `EditTargetPane.spec.tsx` (/edit), `ShowTargetPane.spec.tsx` (/show). Page object: `page-objects/target-pane.ts` (`TargetPanePage.attach(pwPage)`, `tileStates`, `tinyWav`).

Test names are abbreviated with the file prefix: Solve = SolveTargetPane, Edit = EditTargetPane, Show = ShowTargetPane. "(bug)" means the test asserts the correct behavior under `test.fail()`.

| # | Scenario | Status | Test or what is missing |
|---|---|---|---|
| S1 | Tiles in task order, no stage | T | Solve: lists one tile per sprite in task order and leaves the stage out |
| S2 | First sprite selected after load | T | Solve: selects the first sprite after the load |
| S3 | Tile shows the costume of its sprite | T | Solve: shows the costume of a sprite on its tile (Sprite2 gets another costume through `changedTask`: in the test task both sprites wear the same one, the prediction "the two src differ" was wrong for the fixture) |
| S4 | Minimal stage tile in solve | T | Solve: shows the minimal stage tile with the backdrop count and no add button |
| S5 | Edit: full stage tile, add menus, delete button on the selected tile only | T | Edit: shows the full stage tile, the add menus and the delete button of the selected sprite only |
| S6 | Show with stage has the pane; show without stage and full screen: see note | T | Show: shows the sprite tiles and the stage tile with the stage; Show: shows no sprite tile and no stage tile without the stage; Solve: covers the sprite pane with the stage in full screen. The mapping said the pane is not rendered in full screen: it is rendered and covered by the full screen stage (the test checks `elementFromPoint`) |
| S7 | Click on a tile selects the sprite | T | Solve: selects another sprite when its tile is clicked |
| S8 | Back to the first sprite shows its blocks | T | Solve: shows the blocks of the first sprite again when its tile is clicked again |
| S9 | Highlight on the stage after a sprite click, none after a stage click | T | Solve: highlights a sprite on the stage when its tile is clicked; Solve: does not highlight anything when the stage tile is clicked (highlight = `div` in `stage_frame-wrapper`) |
| S10 | Minimal stage tile selects the stage | T | Solve: selects the stage when the minimal stage tile is clicked |
| S11 | Stage selected: sprite info empty and disabled | T | Solve and Edit: shows an empty and disabled sprite info while the stage is selected |
| S12 | Edit: full stage tile selects the stage, tab reads Backdrops | T | Edit: selects the stage when the full stage tile is clicked |
| S13 | Toolbox position blocks follow the sprite | T | Edit: shows the position of the selected sprite in the position blocks of the toolbox |
| S14 | Scroll and zoom kept per sprite | T | Solve: keeps the scroll and zoom of the workspace of a sprite while another is selected (zoom only: scroll cannot be set on the iPad project, see S42) |
| S15 | Undo history does not cross a sprite switch | T | Solve: does not undo into the history of another sprite after a sprite switch |
| S16 | Solve: sprite info shows values, cannot be changed | T | Solve: shows the values of a sprite to students without letting them change them |
| S17 | Edit: x and y typed move the sprite | T | Edit: moves the sprite to the x and y typed into the sprite info |
| S18 | Edit: size and direction typed are applied | T | Edit: applies the size and direction typed into the sprite info |
| S19 | Edit: hide and show buttons | T | Edit: hides and shows the sprite with the buttons of the sprite info |
| S20 | Edit: rotation style buttons | T | Edit: applies the rotation style chosen in the direction popover |
| S21 | Edit: rename | T | Edit: renames the selected sprite and its tile |
| S22 | Edit: rename to a taken name | T | Edit: gives a sprite renamed to a name that is taken another name (prediction held: `Sprite3`) |
| S23 | Edit: delete button, no confirmation | T | Edit: deletes the selected sprite at once, without a confirmation (Q24) |
| S24 | Edit: deleting the last sprite selects the stage | T | Edit: selects the stage after the last sprite was deleted |
| S25 | Edit: context menu items; solve: none | T | Edit: offers duplicate, export and delete in the context menu of a tile; Solve: offers students no context menu on a tile |
| S26 | Edit: duplicate | T | Edit: duplicates a sprite with its blocks and selects the copy (copy is `Sprite3` and is selected) |
| S27 | Edit: delete from the context menu, sprite not selected | T | Edit: deletes a sprite that is not selected from its context menu |
| S28 | Edit: export downloads `<name>.sprite3` | T | Edit: exports a sprite as a sprite3 file named after it |
| S29 | Edit: library opens and closes | T | Edit: opens the sprite library and closes it again |
| S30 | Edit: library sprite added and selected, back on the code tab | T | Edit: adds the sprite chosen in the library and selects it; Edit: returns to the code tab after a sprite from the library was added (bug, B19) |
| S31 | Edit: Paint adds an empty sprite and opens the costumes tab | T | Edit: adds an empty sprite and selects it when Paint is chosen; Edit: opens the costumes tab after Paint (bug, B19) |
| S32 | Edit: Surprise adds one random sprite | T | Edit: adds one random sprite when Surprise is chosen (library assets are served locally by `serveLibraryAssets`; the tab check is in the B19 test of S30) |
| S33 | Edit: upload of an image adds a sprite named after the file | T | Edit: adds a sprite named after an uploaded image file |
| S34 | Edit: several files, one sprite each | T | Edit: adds one sprite for every uploaded file |
| S35 | Edit: upload that is not a sprite file | T | Edit: adds no sprite and shows no message for an upload that is not a sprite file (Q21) |
| S36 | Edit: tile drag reorders | T | Edit: reorders the sprites when a tile is dragged onto another; Edit: reorders the sprites after one of them was renamed (suspected defect 10: no fault) |
| S37 | Solve: students can reorder too | T | Solve: lets students reorder the sprites by dragging a tile (confirmed: order changes and is in the submission, Q23) |
| S38 | Solve: block dropped on another sprite is copied | T | Solve: copies a block dropped on another sprite into it |
| S39 | Source sprite keeps the block and stays the editing target | T | Solve: keeps the block in the source sprite and leaves it the editing target |
| S40 | Top block copies the whole stack | T | Solve: copies the whole stack when its top block is dropped on another sprite |
| S41 | Copy at the top left of a never opened target | T | Solve: places a copy at the top left of a sprite that was never opened (x 44, y 44 as predicted) |
| S42 | Copy in the corner of an opened and moved target | T | Solve: places a copy by the zoom stored for a sprite that was opened. Changed from "scrolled" to "zoomed": a mouse wheel scrolls an empty or small workspace on Desktop only, on the iPad project nothing moves (probed), the zoom buttons work on both. Observed copy position after two zoom-in clicks: (-3, -19) |
| S43 | Receiving tile glows until the pointer leaves | T | Solve: lets the receiving tile glow until the pointer leaves it |
| S44 | During a block drag the other sprites are raised, the edited one is not | T | Solve: raises the other sprites and not the edited one during a block drag |
| S45 | Drop on the edited sprite's tile is not copied | T | Solve: does not copy a block dropped on the tile of the edited sprite |
| S46 | Solve: drop on the stage tile is not copied | T | Solve: does not copy a block dropped on the minimal stage tile (Stage and Sprite2 stay empty) |
| S47 | Edit: drop on the full stage tile is copied | T | Edit: copies a block dropped on the full stage tile to the stage |
| S48 | Edit: drop on another sprite copies without a limit | T | Edit: copies a block dropped on another sprite without a limit |
| S49 | Toolbox block dropped on a sprite is copied there, not kept | T | Solve: moves a block dragged from the toolbox onto another sprite there without keeping it (a request for the submission right after the drop made the result unstable, so it reads the two workspaces; see Notes) |
| S50 | Copy that the limit refuses | T | Solve: does not copy a block that the limit refuses and does not make the tile glow; Solve: takes the raised look off the tiles after a copy that the limit refuses (bug, B18). Prediction wrong: the tile does not glow, it stays raised |
| S51 | Edit: costume dragged onto another sprite is copied | T | Edit: copies a costume dragged onto another sprite to it |
| S52 | Edit: costume on its own sprite is duplicated | T | Edit: duplicates a costume dropped on its own sprite |
| S53 | Edit: every tile raised during a costume drag | T | Edit: raises every tile, the edited one too, while a costume is dragged |
| S54 | Edit: sound dragged onto another sprite is copied | T | Edit: copies a sound dragged onto another sprite to it (the sound is uploaded into Sprite1 through the sounds tab first) |
| S55 | Edit: costume on the full stage tile becomes a backdrop | T | Edit: copies a costume dropped on the full stage tile as a backdrop |
| S56 | A tile dragged a little is not selected by the click | T | Solve: does not select a tile that was dragged a little and keeps the order of the sprites |
| S57 | One sprite | T | Solve: works with a single sprite |
| S58 | Task loaded later into the same page | T | Solve: shows the sprites of a task that is loaded into a page that already has one |

Counts: 58 of 58 scenarios have a test, 0 blocked, 0 open. No S59: the `Language` type of the RPC has only `en` and `fr`, no right-to-left language, so leaf F6 has no surface.

Leaves without a surface (not scenario rows): D6 (restore of a deleted sprite: no menu bar renders the restore) and G5 (backpack drops: the backpack is never rendered).

## Probes done in this stage

- Highlight element: `[class*="stage_frame-wrapper"] > div` (class `stage_frame`), present after a sprite click, absent before and after a stage click.
- Context menu: opens with `click({ button: "right" })` on the tile (radix menu, role `menu`, items `duplicate`, `export`, `delete`).
- Direction popover: opens on a click in the direction input; buttons titled `All Around`, `Left/Right`, `Do not rotate` (exported `rotationStyle`: `left-right`, `don't rotate`). Typing into size and direction works with `fill` and Enter.
- Default names: duplicate of Sprite1, Paint and library add all give the next free `SpriteN` (`Sprite3` here); the duplicate is selected.
- Tab after Paint and after a library add: the tabs do not move (see B19 in bugs.md). Cause read in the source: `activeTabIndex` is not passed to `Gui.tsx` of the components, so react-tabs is uncontrolled and `activateTab` does nothing visible.
- `BLOCK_DRAG_END` when the limit refuses: the drag end does not reach the editor (the tile is not told, nothing glows) and the `raised` state of the tiles stays (B18).
- The sprite tile classes (css modules, hash after the name): `sprite-selector-item_is-selected`, `sprite-selector_raised`, `sprite-selector_receivedBlocks`; stage tile: `stage-selector_is-selected`, `stage-selector_raised`.
- `countBlocksInSubStack` of the page object counts the blocks below the top block, not the top block itself (a lone block gives 0).
- The `raised` class is the sign that the editor has seen the block over the pane (it is set from the drag update with `isOutside`), so the drag helpers wait for it before the mouse up. The full stage tile never gets `raised` during a block drag.
- Nothing in the page object offers `scrollBlockIntoView` for Sprite2: `startBlockDragOver` uses it for the dragged block.

## Bugs and quirks of this module (entered in bugs.md)

- B18: sprites stay raised after a copy that the limit refuses (test.fail in Solve).
- B19: the tab does not change after Paint or after a library sprite was added (two test.fail in Edit).
- Q21: an upload the editor cannot read gives no message (Edit test, passing).
- Q22: every sprite export leaves anchor elements in the body (Edit test, passing).
- Q23: students can reorder the sprites by dragging a tile, and the order is in the submission (Solve test, passing).
- Q24: a sprite is deleted at once, with no confirmation and no undo (Edit test, passing).
- Suspected defect 3 of the mapping (the tile glows for a refused copy) is not true; the real behavior is B18.
- Suspected defects 8 (flyout covers the copy), 6 (stale hovered target on touch) and 2 (`!hoveredTarget` never returns) were not exercised.
- Observed and not asserted: a block dragged from the toolbox onto another sprite was left in the workspace of the source sprite in about one run in six on Desktop when the test read the submission right after the drop (the submission request redraws the workspace while the VM still has the temporary block). The test now reads the workspaces instead.

## Notes for the next stages

- Run with `SCRATCH_TEST_TARGET=build`, `--retries=0`. 6 repeats of the whole SolveTargetPane file on both projects (372 runs) and 3-4 repeats of the Edit and Show files passed after the changes below.
- Stability lessons (apply to new tests of the module): a request for the submission or the export right after a drag can disturb the drag result, so look at the workspaces first (click the receiving sprite, wait for the count) and read the project afterwards; wait for the `raised` class of the target tile before the mouse up; keep a block by its `data-id` when it is dragged twice (its DOM position changes); the mouse wheel does not scroll small workspaces on the iPad project.

## Review (stage 4, 2026-12-08)

Verdicts per test in [review.md](review.md). 68 tests: 64 keep, 4 hold, 0 delete. Held (filter 4, "known quirk?"): Solve "lets students reorder the sprites by dragging a tile" (Q23, S37); Edit "deletes the selected sprite at once, without a confirmation" (Q24, S23); Edit "adds no sprite and shows no message for an upload that is not a sprite file" (Q21, S35); Edit "leaves anchor elements in the page for every sprite export" (Q22). Every scenario row keeps its test (no row loses its only test through a delete).

The spec files and `page-objects/target-pane.ts` are tracked since commit 390cdca5 (2026-12-04 18:38, made by the user), so the review changed none of them. Two cosmetic fixes wait for a human: the helper `PaneBlocks` in EditTargetPane.spec.tsx (camelCase arrow or inline `toHaveLength(0)`), and the name of the S14 test in SolveTargetPane.spec.tsx (it checks zoom only, the name says "scroll and zoom").

## Record (stage 5, 2026-12-08)

- Scenarios: 58 total, 58 tested, 0 blocked, 0 open (`testgen-state.mjs check` prints open: 0).
- Tests: 68 (Solve 31, Edit 35, Show 2): 64 keep, 4 hold (Q21, Q22, Q23, Q24), 0 delete. Bug tests with `test.fail()`: 3 (B18 in Solve; B19 twice in Edit). `test.slow()`: 4 (Solve 1, Edit 3).
- Bugs of this module: B18, B19. Quirks: Q21 to Q24. B1 seen again as suspected defect 7, not logged twice. No new entry in the record stage; bugs.md (section "Redundancy and gaps", module 8 entry) now also lists the weak tests of the review.
- Checked in this stage (read-only): the four files are in `git ls-files` with last commit 390cdca5 and no diff against HEAD; counts of `test.fail()`/`test.slow()` match. Nothing was run.
- For a human: decide Q21, Q23, Q24 (intended?) and Q22 (bug?); approve the two cosmetic fixes in the tracked files (review.md, "Cosmetic fixes found").
- For the mutation stage: start with the weak spots listed in review.md (S42, S9, solve S25, S14) and the 39 fault-tree leaves of mapping.md that were uncovered before this module's tests; D6 and G5 have no surface.
