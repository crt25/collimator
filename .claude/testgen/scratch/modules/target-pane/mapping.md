# Module 8: target pane and sprites of the scratch app

Draft, built by reading code and test bodies in `collimator/apps/scratch` (paths below are relative to it). Nothing here was run: the "Observable" column says what a test should be able to see, the expected values are predictions from the code. Where the app disagrees, the test records the app and the difference goes to the bug log.

## Module

**Purpose:** the pane below the stage that lists the sprites and the stage, lets the user pick the editing target, shows (edit: changes) the sprite properties, adds, deletes, duplicates, exports and reorders sprites in edit mode, and receives blocks, costumes and sounds that are dragged onto a sprite.

### Source files

| File | Lines | What it does |
|---|---|---|
| `src/containers/customized-scratch-containers/TargetPane.tsx` | 1-456 | redux container. Sprite info handlers (94-114), delete with restore registration (115-126), duplicate (127-129), export (130-143), select and highlight (144-149), surprise (150-162), paint (163-176), library add (180-188), file upload (189-223), block drop on a sprite (`handleBlockDragEnd` 227-243, `shareBlocks` 244-279), asset and sprite drops (`handleDrop` 280-342), state and dispatch mapping (385-446) |
| `src/components/customized-scratch-components/target-pane/TargetPane.tsx` | 1-206 | layout. Full `StageSelector` when `isStageSelectorVisible`, else `MinimalStageSelector` (129-152); wrapper `data-testid="stage-selector"` (188); sprite library modal when `spriteLibraryVisible` (192-198) |
| `src/components/customized-scratch-components/sprite-selector/SpriteSelector.tsx` | 1-216 | sprite info (disabled when the selected id is not a sprite, 126-130; wrapped in `WithoutInteraction` when `!isSpriteInfoEnabled`, 155-159), the sprite list, the add-sprite action menu (175-210: upload, surprise, paint, library) |
| `src/components/customized-scratch-components/sprite-selector/SpriteList.tsx` | 1-185 | one tile per sprite; `receivedBlocks` (81-84) and `raised` (87-102) classes; reorder placeholder (106-109); delete, duplicate and export handlers passed only when their flag is set (129-137) |
| `src/components/MinimalStageSelector.tsx` | 1-67 | the stage tile of solve and show: label, thumbnail, backdrop count, click. `raised`, `receivedBlocks`, `onMouseEnter` are never passed by `TargetPane` |
| `src/components/WithoutInteraction.tsx` | 1-7 | `div.non-interactive` (`index.global.css:99-112`, `pointer-events: none`) |
| `src/components/customized-scratch-components/gui/Gui.tsx` | 449-481 | the only place the pane is rendered: inside `isStageEnabled`, all six flags equal `canEditTask` (470-475) |
| `src/containers/customized-scratch-containers/Blocks.tsx` | 662-676 (`onTargetsUpdate`), 761-821 (`onWorkspaceUpdate`) | what a sprite switch does to the workspace: toolbox XML of the new target, workspace reloaded from the target's XML, scroll and zoom restored from `workspaceMetrics.targets[id]`, undo stack cleared; x and y of the edited sprite written into the toolbox blocks (debounced 100 ms, line 260) |
| `src/blocks/helpers.ts` | 20-103 | the limit check on the `endDrag` event with `isOutside` (block dragged to a sprite). Owned by the block-limits module; listed because it decides whether the copy counts |
| `src/utilities/scratch-student-activities/scratch-block/lifecycle.ts` | 41-67 | limit label refresh after a drag to a sprite. Owned by block limits |

Submodule code the module calls and that fixes the behavior (read-only, not mutated): `scratch-gui/src/containers/sprite-selector-item.jsx` (click, hover sets `hoveredTarget.sprite`, delete without confirmation because `withDeleteConfirmation` is not passed, drag recognizer), `components/sprite-selector-item/sprite-selector-item.jsx` (delete button only when `selected && onDeleteButtonClick`; context menu content only when one of the three handlers exists), `containers/stage-selector.jsx` (hover and drop on the stage, edit mode only), `lib/sortable-hoc.jsx` (calls `onDrop` with `newIndex` when a drag ends inside the list), `reducers/hovered-target.js` (`setHoveredSprite` resets `receivedBlocks`), `containers/target-highlight.jsx` (a positioned div over the stage, new key per highlight).

### Modes

| | edit | solve | show?showStage | show (code only) | full screen |
|---|---|---|---|---|---|
| pane rendered | yes | yes | yes | no (`isStageEnabled` false) | no (`isPlayerOnly` branch, `Gui.tsx:241`) |
| stage tile | full `StageSelector` (add backdrop menu, hover, drops) | `MinimalStageSelector` | minimal | - | - |
| sprite info | editable | `non-interactive` | `non-interactive` | - | - |
| add sprite menu | yes | no | no | - | - |
| delete button, context menu | yes | no | no | - | - |
| select a sprite, drag a tile, block drop on a tile | yes | **yes** (no flag guards them) | select yes; block drags are blocked by `cannotInteractWithBlocks` | - | - |

### Surfaces a test can reach

- `page.getSpriteSelectorItem(name)` (`page-objects/scratch-editor.ts:164`): the tile `div`. Its class list carries the states: `sprite-selector-item_is-selected_*`, `sprite-selector_raised_*`, `sprite-selector_receivedBlocks_*` (css modules, `localIdentName: [name]_[local]_[hash]`, `next.config.ts:138`), and `sprite-selector_placeholder_*` on the wrapper during a reorder.
- `page.stage` = `getByTestId("stage-selector")`: a `display: contents` wrapper around either stage tile. Selected state: `stage-selector_is-selected_*` on the child.
- Sprite info: `[class*="sprite-info"] input` (name, x, y, size, direction; used in `ModeControls.spec.tsx:74`), buttons `title="Show sprite"` / `"Hide sprite"`.
- Add menu: `getByRole("button", { name: "Choose a Sprite" })`, hover shows "Upload Sprite", "Surprise", "Paint"; the hidden file input `input[type=file][accept*=".sprite3"]` takes `setInputFiles`.
- Delete button: `[class*="delete-button_"]` on the selected tile. Context menu: right click on a tile, items "duplicate", "export", "delete".
- `page.dragBlockToSprite(block, name)` (`scratch-editor.ts:177`), `page.blocksOfCurrentTarget`, `page.getBlockInToolbox(opcode)`, `page.selectStage()`.
- Tabs (`ModesPage.attach(pwPage).tabs`): the costumes tab label is "Costumes" or "Backdrops", and the selected tab shows which tab a handler activated.
- State the app gives when asked: `getSubmission` in solve (project.json with every target's blocks, block `x`/`y` of top blocks, costumes, target order: helpers in `rpc-helpers.ts`, `submission-helpers.ts`), the export in edit (`EditTaskExport.spec.tsx` reads the exported zip), `getTask`. `targetNames` is reported by the task-started message (`SolveRpc.spec.tsx:106`).
- Stage highlight: the `TargetHighlight` div inside the stage (class from `stage.css`, absolute position). The class name was not checked: probe the stage DOM after a click on a tile.
- Download event of Playwright for the sprite export.
- Not reachable: `vm` and the redux store are not on `window`.

### Fixtures today

| Task | Targets (name, blocks, costumes, x) |
|---|---|
| `tasks/test-task` | Stage (0 blocks, 1 backdrop); Sprite1 (11 blocks, 2 costumes, x 0); Sprite2 (0 blocks, 1 costume, x 150). Limits: movesteps 7, turnright 2, goto unlimited. Frozen and appendable stacks in Sprite1. No sounds anywhere. |
| `tasks/assertion-task-two-sprites` | Stage; Sprite1 (5 blocks); Sprite2 (4 blocks), both at x 0 |
| `tasks/assertion-task`, `test-failing-task` | one sprite |

### Existing tests that touch the module

| Test | What it pins |
|---|---|
| `Solve.spec`: "dragging a block onto another sprite reduces the limit" | the limit label after a copy to Sprite2 (the one test the decomposition counted) |
| `SolveBlockLimitsMore.spec`: "does not copy a block to another sprite when its limit is used up" | label, and Sprite2 holds 1 block after two drags (select Sprite2, count) |
| `SolveBlockLimitsMore.spec`: "counts a block dragged from the toolbox onto another sprite once" | label only |
| `SolveBlockLimits.spec`: "counts the blocks of all sprites when another sprite is selected" | label after a click on Sprite2 |
| `SolveBlockFreezing.spec`: "keeps frozen and appendable stacks closed after another sprite was selected" (`test.fail`, bug B1) | freeze marks after Sprite2 and back |
| `ModeControls.spec`: "shows the buttons to add a sprite and a backdrop, and to delete a sprite" (edit) | add button, backdrop button, delete button visible |
| `ModeControls.spec`: "lets the editor change the position of a sprite" | x input accepts 25 |
| `ModeControls.spec`: "shows students no button to add or delete a sprite or a backdrop" | the three are absent in solve |
| `ModeControls.spec`: "shows the position of a sprite to students without letting them change it" | x is 0, `pointer-events: none` |
| `ModeControls.spec`: "hides the motion blocks when students select the stage" | click on the minimal stage tile selects the stage |
| `Solve.spec:53`, `Show.spec:42` (`selectStage`), `Solve.spec:176`, `ShowRpc.spec:68` (stage tile text "Scène"), `ShowControls.spec:44-51`, `ShowOnlyCode.spec:44` (wrapper present or absent; line 44 of ShowOnlyCode is unawaited) | stage tile presence and translation |
| `SolveTaskCases.spec`: "selects the sprite of a submission that is named in the request" | editing target set by `subTaskId` (RPC module) |
| `SolveAssertionScenarios.spec`: stop-button tests | read size, direction and the show/hide buttons of the sprite info |

No test reads the tile list, the selected tile, the highlight classes, the position of a copied stack, or uses any of the edit-mode sprite actions (rename, delete, duplicate, export, add, upload, reorder, asset drops).

## Scenario table

"Today" uses `tasks/test-task` unless another fixture is named. `TestTaskPage.load` on the route in the first word.

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S1 | The pane lists one tile per sprite, in task order, without the stage | solve, load | tile names are `Sprite1`, `Sprite2` (the `sprite-name` elements inside the sprite list), 2 tiles | none |
| S2 | The first sprite is the selected one after load | solve, load | Sprite1 tile has the `is-selected` class, Sprite2 and the stage tile do not | none |
| S3 | Each tile shows the costume of its sprite | solve, load | each tile has an `img` with a non-empty `src`; the two `src` differ | none |
| S4 | Solve shows the minimal stage tile | solve, load | `stage-selector` contains "Stage", "Backdrops" and the count `1`; no "Choose a Backdrop" button | partly: ModeControls "shows students no button..." (button absent), Solve.spec:176 (translated label) |
| S5 | Edit shows the full stage tile and the sprite controls | edit, load | "Choose a Backdrop" and "Choose a Sprite" buttons visible, delete button on the selected tile only (count 1, inside the Sprite1 tile) | ModeControls "shows the buttons to add a sprite and a backdrop, and to delete a sprite" (does not check which tile) |
| S6 | Show with stage has the solve pane; show without stage and full screen have none | `/show?showStage`, `/show`, solve + `enableFullScreen` | sprite tiles count 2 / 0 / 0; `stage-selector` count 1 / 0 / 0 | ShowControls.spec:44-51 (wrapper only); full screen none |
| S7 | Clicking a sprite tile makes it the editing target | solve, click Sprite2 | Sprite2 tile selected, Sprite1 not; `blocksOfCurrentTarget` count 0; sprite info name `Sprite2`, x `150` | partly: SolveBlockLimits "counts the blocks of all sprites..." (label only), SolveBlockLimitsMore (count in Sprite2) |
| S8 | Coming back to the first sprite shows its blocks again | solve, click Sprite2, click Sprite1 | `blocksOfCurrentTarget` count `task.blocksOfMainTarget` (11), info name `Sprite1`, x `0` | none (the freezing test clicks both but checks marks) |
| S9 | Selecting a sprite highlights it on the stage, selecting the stage does not | solve, click Sprite2; reload, click the stage tile | a highlight box element appears inside the stage after the sprite click; none after the stage click | none |
| S10 | Clicking the minimal stage tile selects the stage | solve, `selectStage()` | stage tile child has `is-selected`, no sprite tile has it; toolbox has no `motion_movesteps`; workspace has 0 blocks | ModeControls "hides the motion blocks when students select the stage" (toolbox only) |
| S11 | With the stage selected the sprite info is empty and disabled | solve and edit, select the stage | name input value `""` and disabled; x input empty | none |
| S12 | Edit: clicking the full stage tile selects the stage | edit, click the stage tile (not its add button) | stage tile selected; second tab reads "Backdrops" | none |
| S13 | The toolbox position blocks follow the edited sprite | solve or edit, click Sprite2 (x 150) | the x field of `motion_gotoxy` (and `motion_glidesecstoxy`, `motion_setx`) in the flyout shows `150`; back on Sprite1 `0`. Needs a task that allows these blocks in solve (test-task lists only movesteps, turnright, goto) or edit mode, where the toolbox is complete | none |
| S14 | Scroll and zoom of the workspace are kept per sprite | solve, zoom in twice on Sprite1 (zoom-in control), click Sprite2, click Sprite1 | the width of a Sprite1 block is the zoomed width, not the width after `resetZoom`; Sprite2 opens at its own (default) scale | none |
| S15 | The undo history does not cross a sprite switch | solve, append a block in Sprite1, click Sprite2, click Sprite1, press `ControlOrMeta+Z` | block count of Sprite1 stays 12 | none |
| S16 | Solve: the sprite info shows the values and cannot be changed | solve, load | x `0`, `pointer-events: none`; name input shows `Sprite1`; after click Sprite2 the values change (covered by S7) | ModeControls "shows the position of a sprite to students without letting them change it" |
| S17 | Edit: x and y typed into the sprite info move the sprite | edit, fill x 25 and y -40, Enter | inputs keep the values; the exported project.json has `x: 25, y: -40` for Sprite1 | ModeControls "lets the editor change the position of a sprite" (x input only, no export) |
| S18 | Edit: size and direction typed into the sprite info are applied | edit, fill size 50, direction 45 (the direction field opens a dial popover; type and Enter) | inputs show 50 and 45; export has `size: 50, direction: 45` | none |
| S19 | Edit: the hide and show buttons change the visibility | edit, click "Hide sprite", then "Show sprite" | export `visible: false` after hide, `true` after show | none |
| S20 | Edit: the rotation style buttons in the direction popover are applied | edit, open the direction popover, click "Left/Right" | export `rotationStyle: "left-right"` for Sprite1 | none |
| S21 | Edit: renaming the selected sprite renames its tile | edit, fill the name input with `Cat`, Enter | tile names `Cat`, `Sprite2`; export target name `Cat` | none |
| S22 | Edit: renaming to a name that is taken | edit, rename Sprite1 to `Sprite2` | record what the app shows (prediction: the VM makes the name unique, e.g. `Sprite3`; the input shows the final name) | none |
| S23 | Edit: the delete button removes the selected sprite at once, without a confirmation | edit, click the delete button on Sprite1 | tile names `Sprite2` only, no confirmation prompt appeared; Sprite2 is selected; export has two targets | none |
| S24 | Edit: deleting the only sprite left selects the stage | edit, delete Sprite1 then Sprite2 | 0 tiles; stage tile selected; sprite info disabled; add-sprite button still there | none |
| S25 | Edit: the context menu of a tile offers duplicate, export and delete; solve offers none | edit: right click the Sprite2 tile; solve: the same | edit: three menu items with these texts; solve: no such menu item in the page | none |
| S26 | Edit: duplicate copies the sprite with its blocks | edit, context menu of Sprite1, "duplicate" | 3 tiles; the new tile's name (record it, prediction `Sprite3`); selecting it shows 11 blocks; Sprite1 still selected or not: record | none |
| S27 | Edit: delete from the context menu removes a sprite that is not selected | edit, context menu of Sprite2, "delete" | tile names `Sprite1`; Sprite1 still selected with 11 blocks | none |
| S28 | Edit: export downloads the sprite | edit, context menu of Sprite1, "export", wait for the download | suggested file name `Sprite1.sprite3`; the file is a zip that contains `sprite.json` | none |
| S29 | Edit: the add button opens the sprite library and it can be closed | edit, click "Choose a Sprite", then the close button of the modal | the library modal (heading "Choose a Sprite") is visible, then gone; tile count unchanged | none |
| S30 | Edit: a sprite chosen in the library is added and selected, on the code tab | edit, open the library, click the first item | 3 tiles, the new one selected, selected tab "Code". The library downloads the costume from the asset host: if the test machine has no network, serve the asset with `page.route` | none |
| S31 | Edit: "Paint" adds an empty sprite and opens the costumes tab | edit, hover the add button, click "Paint" | 3 tiles; new tile selected; its name (record, prediction `Sprite3`); selected tab "Costumes" | none |
| S32 | Edit: "Surprise" adds one random sprite | edit, hover the add button, click "Surprise" | 3 tiles, selected tab "Code". Same network note as S30 | none |
| S33 | Edit: uploading an image file adds a sprite named after the file | edit, `setInputFiles` on the sprite file input with `tasks/test-task/<costume>.svg` copied as `robot.svg` | 3 tiles, one named `robot`; the "importing" alert is gone at the end; selected tab "Code" | none |
| S34 | Edit: uploading several files adds one sprite per file | edit, `setInputFiles` with two svg files | 4 tiles; alert gone | none |
| S35 | Edit: uploading a file that is not an image or sprite | edit, `setInputFiles` with a text file named `broken.sprite3` | tile count unchanged; the importing alert does not stay (record what the app shows, including a possible error alert) | none |
| S36 | Edit: dragging a tile onto another reorders the sprites | edit, mouse down on Sprite2 tile, move in steps onto the Sprite1 tile, up | tile names `Sprite2`, `Sprite1`; export target order Stage, Sprite2, Sprite1 | none |
| S37 | Solve: students can reorder the sprites too | solve, same drag | record: prediction is that the order changes (no mode check in `handleDrop`, the tile drag is not gated); `getSubmission` project.json target order | none |
| S38 | Solve: a block dropped on another sprite is copied into it | solve, append movesteps to the editable stack, `dragBlockToSprite(added, "Sprite2")`, click Sprite2 | Sprite2 workspace has 1 block with opcode movesteps (`blocksOfCurrentTarget`), and the submission lists it under Sprite2 | SolveBlockLimitsMore "does not copy a block to another sprite when its limit is used up" (count 1 after two drags); Solve.spec (label) |
| S39 | The source sprite keeps the block and stays the editing target | solve, same drag, no click afterwards | Sprite1 tile still selected; `blocksOfCurrentTarget` still 12 and the dragged block is back at its place in the stack (connected: `countBlocksInSubStack` of the stack top unchanged) | none |
| S40 | Dragging the top block copies the whole stack | solve, `createNewStack("motion_goto")`, append movesteps to it, drag the stack top to Sprite2, click Sprite2 | Sprite2 has 2 blocks in one stack | none |
| S41 | The copy lands at the top left of a target that was never opened | solve, S38 without ever selecting Sprite2, then `getSubmission` | the copied top block in Sprite2 has `x: 44, y: 44` (30 px / default scale 0.675, rounded by the serializer; record the value) | none |
| S42 | The copy lands in the visible corner of a target that was opened and scrolled | solve, click Sprite2, scroll its workspace (mouse wheel), click Sprite1, do S38, `getSubmission` | x and y differ from S41 by the scroll (record; `(-scrollX + 30) / scale`) and the block is visible without scrolling when Sprite2 is selected | none |
| S43 | The receiving tile glows after the drop until the pointer leaves it | solve, drag as in S38 but inspect before moving the mouse away, then move to the workspace | Sprite2 tile has the `receivedBlocks` class after mouse up; not after the pointer left | none |
| S44 | During a block drag the other sprites are raised, the edited one is not | solve, start the drag as `dragBlockToSprite` does, stop before mouse up | Sprite2 tile has the `raised` class, Sprite1 tile not; after the drop none has it | none |
| S45 | A block dropped on the tile of the edited sprite is not copied | solve, drag the added block onto the Sprite1 tile | block count 12, movesteps label unchanged (6), no `receivedBlocks` class | none |
| S46 | Solve: a block dropped on the stage tile is not copied | solve, drag the added block onto `stage-selector`, then `selectStage()` | stage workspace has 0 blocks; label unchanged. (Prediction: the minimal tile never sets the hovered target. If the hovered target still holds the last sprite the pointer crossed, the copy goes there: check Sprite2 as well.) | none |
| S47 | Edit: a block dropped on the stage tile is copied to the stage | edit, drag a block of Sprite1 onto the full stage tile, click the stage | stage workspace has 1 block | none |
| S48 | Edit: a block dropped on another sprite is copied, with no limit | edit, drag `visualTopOfEditableStack` to Sprite2, click Sprite2 | 2 blocks in Sprite2; Sprite1 keeps 11 | none |
| S49 | A block dragged from the toolbox straight onto a sprite is copied there and not left in the workspace | solve, the drag of SolveBlockLimitsMore "counts a block dragged from the toolbox...", then count both sprites | Sprite1 count 11 or 12 (record), Sprite2 count 1, label 6 | the label only |
| S50 | A copy that the limit refuses does not reach the target and does not glow | solve, use up turnright (2), drag one more copy to Sprite2 | Sprite2 count as before; record whether the tile shows `receivedBlocks` anyway (prediction: yes, `onReceivedBlocks(true)` is dispatched without looking at the result) | count: SolveBlockLimitsMore; highlight: none |
| S51 | Edit: a costume dragged from the costumes tab onto another sprite is copied to it | edit, open the Costumes tab, drag the first costume item onto the Sprite2 tile | export: Sprite2 has 2 costumes; Sprite1 still selected and still on the costumes tab | none |
| S52 | Edit: a costume dropped on its own sprite is duplicated | edit, Costumes tab, drag the first costume onto the Sprite1 tile | costume list of Sprite1 has 3 items (code comment at `SpriteList.tsx:91-93` says this is wanted) | none |
| S53 | Edit: during a costume drag every tile is raised, the edited one included | edit, start a costume drag, stop before mouse up | both tiles have the `raised` class | none |
| S54 | Edit: a sound dragged onto another sprite is copied to it | edit, a task with a sound in Sprite1 (new fixture, or add one through the Sounds tab "Surprise"/upload first), Sounds tab, drag the sound onto Sprite2 | export: Sprite2 has 1 sound | none |
| S55 | Edit: a costume dropped on the full stage tile becomes a backdrop | edit, Costumes tab, drag a costume onto the stage tile | stage tile count `2`; export stage has 2 costumes | none |
| S56 | A tile that was dragged a little is not selected by the click that ends the drag | solve, mouse down on Sprite2, move a few pixels inside the tile, up | record: Sprite1 stays selected (`noClick`) or Sprite2 gets selected | none |
| S57 | The pane works with a single sprite | solve, `tasks/assertion-task` | 1 tile, selected; block drag has no tile to raise | none |
| S58 | The pane follows a task loaded later into the same page | solve, load test-task, click Sprite2, then `sendTask` with `assertion-task` | 1 tile `Sprite1`, selected; info shows its values | none |

Scenarios that belong to other modules and are not repeated here: limit counting on a copy (block limits, `Solve.spec`, `SolveBlockLimitsMore.spec`), freeze marks after a sprite switch (freezing, bug B1), a frozen stack cannot be dragged to a sprite (freezing), `subTaskId` selection (RPC), the stage tile translation (RPC, `setLocale`).

## Fault tree

Top event: **the pane shows a wrong sprite or state, a click or drag on it changes the wrong target or nothing, or a student gets a sprite control that is for teachers only.**

Covered means a named existing test would fail for that fault, judged by reading.

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| A1 | the sprite list misses a sprite or includes the stage | container `mapStateToProps` 403; `SpriteSelector.tsx:163` | uncovered (tests click `Sprite2`, so a missing Sprite2 would fail SolveBlockLimits "counts the blocks of all sprites...", a missing Sprite1 nothing) |
| A2 | the selected tile is not marked (`selectedId` wrong or not passed) | component `TargetPane.tsx:165`, `SpriteList.tsx:127` | uncovered |
| A3 | the stage tile is marked selected when a sprite is, or never | `TargetPane.tsx:139, 148` | uncovered |
| A4 | the backdrop count or thumbnail of the minimal stage tile is wrong | `TargetPane.tsx:146-147` | uncovered |
| A5 | the tile shows no or the wrong costume | `SpriteList.tsx:116` | uncovered |
| A6 | the pane is rendered where it must not be (show without stage) or missing where it must be | `Gui.tsx:449` | ShowControls (wrapper present and absent) |
| B1 | a click on a tile does not change the editing target | container 145, `SpriteList.tsx:128` | SolveBlockLimitsMore "does not copy a block..." (Sprite2 count needs the switch), freezing B1 test |
| B2 | a click on the minimal stage tile does not select the stage | `TargetPane.tsx:149` | ModeControls "hides the motion blocks when students select the stage" |
| B3 | a click on the full stage tile does not select the stage | `TargetPane.tsx:140` | uncovered |
| B4 | a sprite click does not highlight the sprite, or a stage click highlights | container 146-148 | uncovered |
| B5 | the workspace or toolbox is not rebuilt for the new target | `Blocks.tsx:761-802` | SolveBlockLimitsMore (count in Sprite2), ModeControls stage test (toolbox) |
| B6 | scroll and zoom are not restored per target | `Blocks.tsx:804-815` | uncovered |
| B7 | undo reaches into another sprite's history | `Blocks.tsx:820` | uncovered |
| B8 | the toolbox x and y values do not follow the sprite | `Blocks.tsx:662-676` | uncovered |
| C1 | sprite info is editable outside edit | `SpriteSelector.tsx:155-159`, `Gui.tsx:472` | ModeControls "shows the position ... without letting them change it" |
| C2 | sprite info shows the values of another sprite or stale values | `SpriteSelector.tsx:126, 134-142` | weak: ModeControls reads x `0` for Sprite1 only; the assertion stop tests read size and direction |
| C3 | sprite info is not disabled when the stage is selected | `SpriteSelector.tsx:127-130` | uncovered |
| C4 | an x or y change is sent as the wrong property or not sent | container 109-114 | ModeControls "lets the editor change the position..." for x (input only); y uncovered |
| C5 | size, direction, visibility or rotation style change is not applied | container 94-108 | uncovered |
| C6 | a rename goes to the wrong target or is dropped | container 100-102 | uncovered |
| D1 | the delete button, add menu or context menu is available to students | `Gui.tsx:471-475`, `SpriteList.tsx:129-137`, `SpriteSelector.tsx:175` | ModeControls "shows students no button..." (add and delete buttons); context menu uncovered |
| D2 | one of them is missing in edit | same lines | ModeControls "shows the buttons..." (add, delete); duplicate and export uncovered |
| D3 | delete removes the wrong sprite or nothing | container 115-126 | uncovered |
| D4 | duplicate copies the wrong sprite or nothing | container 127-129 | uncovered |
| D5 | export gives the wrong file name, the wrong sprite or nothing | container 130-143 | uncovered |
| D6 | the restore function of a deleted sprite is not registered or does not return to the code tab | container 118-125 | uncovered, and no surface: the app renders no menu bar, so nothing can call the restore |
| E1 | the library does not open or does not close | container 410-415, 445; component 192-198 | uncovered |
| E2 | a library sprite is not added, or the tab is not set back to code | container 184-188 | uncovered |
| E3 | paint adds nothing or does not open the costumes tab | container 163-176 | uncovered |
| E4 | surprise adds nothing, or picks letters and numbers | container 150-162 | uncovered (the filter itself cannot be seen from one random pick) |
| E5 | upload adds nothing, or the wrong number of sprites for several files | container 192-223, 209-216 | uncovered |
| E6 | the importing alert stays after a successful or a failed upload | container 212-221 | uncovered |
| E7 | the upload menu entry does not open the file input | container 189-191, 224-226 | uncovered |
| F1 | a block dropped on another sprite is not copied | container 227-243, 278 | Solve.spec "dragging a block onto another sprite reduces the limit", SolveBlockLimitsMore |
| F2 | a block dropped on the edited sprite's own tile is copied | container 234 | uncovered |
| F3 | the copy goes to the wrong target (source and target ids swapped or wrong id) | container 236-240, 278 | SolveBlockLimitsMore (Sprite2 holds 1), with one target only |
| F4 | the copied stack is placed at the wrong position (sign of scroll, missing `/ scale`, offset) | container 263-275 | uncovered |
| F5 | the stored metrics of the target are ignored, or the default is used wrongly | container 253-261 | uncovered |
| F6 | the right-to-left position is used in left-to-right or the reverse | container 267-271 | uncovered |
| F7 | the tile does not glow after a drop, glows on the wrong tile, or on the edited one | container 241, `SpriteList.tsx:81-84, 119` | uncovered |
| F8 | tiles are not raised during a block drag, or the edited one is | `SpriteList.tsx:87-88`, container 405 | uncovered |
| F9 | the drag-end listener is not registered, or registered twice after a remount | container 88-93 | F1 tests for "not registered"; twice: uncovered (a double copy would show as 2 blocks in SolveBlockLimitsMore only if the limit allowed it) |
| F10 | a block can be dropped on the stage in solve, or cannot in edit | `TargetPane.tsx:133-151` (minimal tile has no hover) | uncovered |
| G1 | a tile drag does not reorder, or reorders by the wrong index (the `+ 1` for the stage) | container 295-297 | uncovered |
| G2 | the placeholder or order during the drag is wrong | `SpriteList.tsx:106-109` | uncovered |
| G3 | a costume or sound drop goes to the wrong target, the wrong index, or the two are swapped | container 311-314 | uncovered |
| G4 | tiles are not raised during an asset drag | `SpriteList.tsx:94-102` | uncovered |
| G5 | the backpack branches (sprite, costume, sound, code) fail | container 298-303, 315-340 | uncovered, and no surface: `backpackVisible` is never set, the backpack is not rendered |

Count: 48 leaves, 9 covered by reading (A6, B1, B2, B5, C1, D1 in part, D2 in part, F1, F3; C4 for x only), 39 uncovered, 2 of them without a surface (D6, G5).

## Suspected defects

Suspicions from reading. A test confirms or drops each one.

1. **Students can reorder the sprites.** `handleDrop` (container 295-297) calls `vm.reorderTarget` for a tile drag with no mode check, and `SpriteList` gives every tile the drag recognizer in every mode. Every other sprite change is hidden in solve. The order ends up in the submission. (S37)
2. **`if (!this.props.hoveredTarget) return;` never returns** (container 228, 290). `hoveredTarget` is the reducer state object `{ sprite, receivedBlocks }`, never null. Harmless for block drops (the next condition checks `.sprite`), but in `handleDrop` a tile reorder or an asset drop runs even when no tile is hovered, as long as the drop is inside the list box. (S36, S51)
3. **The tile glows although nothing was copied.** `handleBlockDragEnd` dispatches `onReceivedBlocks(true)` right after calling `shareBlocks`, without waiting for or reading its result; when the limit check refuses the copy (`helpers.ts:68-102` blocks `vm.blockListener`, and whether `BLOCK_DRAG_END` still fires then has to be seen) the student may get the green confirmation for a copy that did not happen. (S50)
4. **`handleExportSprite` appends an `<a>` to the body and never uses or removes it** (container 137-138; `downloadBlob` makes its own link). One stray element per export. Visible as a growing count of `body > a`. (S28)
5. **Delete has no confirmation and no undo.** `withDeleteConfirmation` is not passed to the tile, so one click deletes a sprite with all its blocks, and the restore function (container 118-125) is stored in a reducer no rendered component reads (no menu bar). A teacher cannot get the sprite back. (S23, leaf D6)
6. **Stale hovered target on touch or after the pointer leaves through the stage tile.** The minimal stage tile has no `onMouseEnter`/`onMouseLeave`; the hovered sprite is only cleared by the mouse-leave of a sprite tile (and set by `touchend` inside a tile, `sprite-selector-item.jsx:83-89`, never cleared on touch). A block dropped later somewhere else, e.g. on the stage tile or back in the workspace on a touch device, could be copied to the sprite that was touched last. (S46; on the iPad project every drop after a tap on another tile)
7. **Sprite switch drops the freeze marks** (already bug B1, found by the freezing module). The cause is in this module's path: `onWorkspaceUpdate` (`Blocks.tsx:761-821`) rebuilds the DOM and does not call `freezeTaskBlocks`. Not to be logged again.
8. **The copy position ignores the flyout.** `posX = -scrollX + 30` puts the stack 30 px from the workspace origin of the target; with the toolbox flyout open over the left part of the workspace the copy may sit under the flyout. Upstream scratch-gui has the same formula, so probably a quirk at most. (S41)
9. **Upload failure path closes the alert only.** For a file `spriteUpload` cannot read, `onCloseImporting` is the error callback: the teacher gets no message that nothing was added. (S35)
10. **`key={sprite.name}` on the sortable wrapper** (`SpriteList.tsx:110`) while the tile inside uses `sprite.id`. Names are unique in the VM, so probably harmless, but a rename remounts the wrapper (and re-registers the sortable ref at the end of `sortableRefs`); a reorder right after a rename could use boxes in the wrong order. (S21 followed by S36)

## Needs

- **Page object** `TargetPanePage` (extends `ScratchEditorPage`, private constructor, `static load(pwPage)`; do not grow `scratch-editor.ts`): `spriteNames()` (texts of the name elements in list order), `spriteTile(name)` (reuse `getSpriteSelectorItem`), `isSelected(tile)` / class matchers for `is-selected`, `raised`, `receivedBlocks`, `stageTile` (child of `stage-selector`), sprite info getters (`nameInput`, `xInput`, `yInput`, `sizeInput`, `directionInput`, show and hide buttons), `addSpriteButton`, `addSpriteMenuItem(title)`, `spriteFileInput`, `deleteButton`, `openContextMenu(tile)`, `contextMenuItem(text)`, `startBlockDragOver(block, tile)` (the first half of `dragBlockToSprite`, without the mouse up) and `drop()`, `dragTile(from, to)` (stepped mouse moves; a single jump is not recognised as a drag), `dragCostumeToTile(index, tile)`.
- **Reading state:** in solve use `getSubmission` (`rpc-helpers.ts`, `submission-helpers.ts`) to read project.json: targets in order, blocks per target with `x`/`y`, costumes, sounds. In edit use the export path that `EditTaskExport.spec.tsx` already reads. Both exist; check their helper names before writing new ones.
- **Fixtures:** files for upload (copy an svg from `tasks/test-task`, a second one, and a broken file) written to the Playwright output dir or passed as buffers to `setInputFiles`; a task with a sound for S54 (or add the sound in the test through the Sounds tab); a task whose allowed blocks include `motion_gotoxy` for S13 in solve (or run S13 in edit). Build variants with `tasks/task-builders.ts` rather than new directories where possible.
- **Network:** S30 and S32 fetch library assets from the scratch asset host. If the run is offline, fulfil the requests with `page.route` from a local svg; that is setup, not a blocker.
- **Probes to do first in stage 2** (unknown from reading): the class of the stage highlight element (S9); whether a context menu opens with Playwright's `click({ button: "right" })` on the tile (radix trigger); whether the direction popover accepts typed input (S18, S20); whether `BLOCK_DRAG_END` fires when the limit check blocks the event (S50); the default names of new sprites (S26, S31); whether the `Language` type of the RPC has a right-to-left language for leaf F6 (if it has, add the scenario as S59: same as S41 after `setLocale` to it).
- **Timing:** `onTargetsUpdate` is debounced by 100 ms and the tile thumbnail is throttled by 500 ms: poll with `expect(...)`, no fixed waits. `dragBlockToSprite` has a `waitForTimeout(500)` before the drop: new helpers should wait for the `raised` class on the tile, which shows that the drag is live and the hover registered.
- **Devices:** the config runs Desktop and iPad projects. Hover-based steps (add menu, raised, glow reset on leave) may behave differently with touch emulation: see suspected defect 6.
