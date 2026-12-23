# Module 2: block limits and config of the scratch app

## Contents

- Conventions (pointer)
- Source of this module and what belongs to other modules
- Abstract model
- Refinement mapping table (scenarios S1 to S25) and candidate defects
- Entity consistency
- Fault tree (30 leaves, estimated coverage)
- Using this as the driver
- Mutants

Draft, built by reading code and test bodies in `collimator/apps/scratch` (paths below are relative to `apps/scratch`). Scenario and leaf coverage come from reading, not from mutant runs. Documentation: `docs/scratch/scratch.md`, section "Block config" (lines 80 to 110).

## Conventions

See [conventions-collimator-scratch.md](conventions-collimator-scratch.md). Extra for this module: the two existing specs that matter are `Solve.spec.tsx` (labels and enforcement, task `test-task`) and `Edit.spec.tsx` (modal, labels). Page objects: `TestTaskPage` (`enabledBlockConfigButtons`, `disabledBlockConfigButtons`, `taskBlocks`), `ScratchEditorPage` (`getBlockConfigButton`, `openBlockConfig`, `appendNewBlockTo`, `createNewStack`, `copyStack`, `pasteStack`, `removeBlock`, `dragBlockToSprite`, `blocksOfCurrentTarget`), `EditTaskPage` (`blockConfigFormElements`, `taskConfigFormElements`). Selector: `locators.ts` `getBlockConfigButtonSelector`.

Observation that shapes everything below: `disabledBlockConfigButtons.turnLeft` in `page-objects/test-task.ts:25-31` uses the same selector as the enabled buttons. No existing test looks at the `disabled-block-button` or `non-interactive` classes, so "a block at its limit is disabled" is today only checked through behavior (a dropped block is rejected).

## Source of this module

| File and lines | What | Belongs here |
|---|---|---|
| `src/blocks/block-config.ts` 18-62 | `getBlockId`, `getBlockLimit`, `isDataBlock`, `isProcedureBlock` | yes |
| `block-config.ts` 76-98 | `countUsedBlocks` (all targets, skips `isTaskBlock`) | yes, the counter |
| `block-config.ts` 104-154 | `updateBlockConfigButton` (label, enabled class, `non-interactive`) | yes |
| `block-config.ts` 156-229 | `updateSingleBlockConfigButton`, `updateBlockConfigButtons` | yes |
| `block-config.ts` 231-311 | `onSetCount`, `addBlockConfigButtons`, `addBlockConfigButton` (button DOM, click only in Edit) | yes |
| `src/blocks/helpers.ts` 14-103 | `shouldPreventBlockCreation` (create, drag to sprite, deferred undo) | yes |
| `helpers.ts` 119-138 | `shouldPreventBlockDeletion` (task blocks cannot be deleted) | no, freezing |
| `helpers.ts` 140-173 | `shouldPreventBlocksActions` (entry; only the creation half) | partly |
| `helpers.ts` 175-265 | `getAllowedBlockCount`, `countBlocksByType`, `wouldExceedLimits` | yes |
| `src/components/block-config/BlockConfig.tsx` | modal: prefill 20-48, save 64-98 | yes |
| `src/events/modify-block-config.ts`, `update-block-toolbox.ts` | the two window events | yes |
| `src/utilities/scratch-student-activities/scratch-block/lifecycle.ts` 16-92, 94-111 | `handleBlockLifecycle` (create, delete, endDrag refresh) | yes (line 113-128, freeze cleanup, no) |
| `src/blocks/make-toolbox-xml.ts` 134, 244-246, 250-268 | hides blocks with limit 0 or unlisted and the variables or custom block categories | yes, the filter only; the rest is toolbox generation |
| `src/blocks/xml/helpers.ts` 4-7 | `filterNotAllowedBlocks` | yes |
| `src/components/TaskConfig.tsx` 94, 130, 175-189, 237, 252 | "allow all" and "allow none" buttons, variables and custom blocks checkboxes | adjacent: another module owns the form; the labels it produces are in S24 |
| `src/containers/customized-scratch-containers/Blocks.tsx` | see next table | partly |

Parts of `Blocks.tsx` (1351 lines):

| Lines | Function | Module |
|---|---|---|
| 379-382 | `componentDidMount`: `window.addEventListener(UpdateBlockToolboxEvent...)`. There is no `removeEventListener` anywhere in the file | block limits (candidate defect 4) |
| 483-488 | `requestToolboxUpdate` | block limits, shared with toolbox generation |
| 503-543 | `updateToolbox`; only 536-538 (`addBlockConfigButtons`) is ours, 539-541 (`freezeTaskBlocks`) is freezing | split |
| 545-552 | `withToolboxUpdates` | toolbox generation |
| 626-647 | `onProjectLoaded` (centering, re-freeze) | freezing |
| 662-676 | `onTargetsUpdate` (x, y values in the flyout) | target pane |
| 717-759 | `getToolboxXML`; only line 754 (`canEditTask ? null : vm.crtConfig?.allowedBlocks`) is ours | toolbox generation |
| 761-821 | `onWorkspaceUpdate` (sprite switch rebuilds toolbox and workspace with listeners removed) | toolbox generation; relevant to S13 |
| 936-984 | `onBlocksChange`, `onNewStacks` | freezing |
| 1064-1084 | `handleDrop` (backpack drop, `shareBlocksToTarget`, no limit check on this path) | block limits, candidate defect 5 |
| 1104-1166 | `onWorkspaceChange`: 1118-1127 (`shouldPreventBlocksActions`, `vm.blockListener`) and 1134-1139 (`handleBlockLifecycle`) are ours; 1145-1165 is student activity tracking | split |
| 1260 | `<BlockConfig vm={...} />` | block limits |

`src/utils/scratch-blocks-overrides.ts` disables "Duplicate" for students, so paste and flyout drag are the only ways to create blocks besides undo and backpack. Not part of this module, but it limits the scenario space.

## Abstract model

State:
- `allowed[opcode]` from `vm.crtConfig.allowedBlocks`: absent or `0` (disabled: hidden in the Solve flyout, shown with label `0` in Edit), `n > 0` (limited), `-1` (unlimited, label `∞`). Two special keys `variables` and `customBlocks` (booleans) govern every `data_*` and `procedures_*` opcode; those blocks have no counter button (`block-config.ts:69-70`).
- `used[opcode]` = number of student blocks of that opcode, summed over all targets (sprites, stage, and, as the code reads, clones), task blocks (`isTaskBlock`) excluded (`block-config.ts:76-98`). It is global, not per target.
- per flyout block: label text, button class (`enabled-block-button` or `disabled-block-button`), the block's `non-interactive` class.
- mode: Solve (`canEditTask` false) or Edit.
- modal: `blockId`, `canBeUsed`, `hasBlockLimit`, `blockLimit` (`BlockConfig.tsx:15-18`).

Events: `LOAD_TASK`, `EDIT_CONFIG(opcode, canBeUsed, hasLimit, n)` (modal save), `ALLOW_ALL` and `ALLOW_NONE` (TaskConfig), `ADD_FROM_FLYOUT(opcode)`, `REMOVE(block or stack)`, `PASTE(stack)`, `DRAG_TO_SPRITE(block, sprite)`, `UNDO` and `REDO`, `SWITCH_SPRITE`, `LOCALE_CHANGE` (remounts the GUI), `RUN` (can create clones), `BACKPACK_DROP`.

Outputs: label per flyout block, enabled or disabled class, flyout presence of the block, number of blocks in the workspace (a rejected add leaves it unchanged), the opened modal and its prefilled values, the saved config.

Transition sketch for one limited opcode `o` in Solve:

```
remaining(o) = allowed(o) - used(o)
ADD / PASTE / DRAG_TO_SPRITE with k blocks of o:  accepted iff used(o) + k <= allowed(o) ; then used += k
REMOVE of k blocks of o:                          used -= k
remaining > 0  : label = remaining, class enabled,  block interactive
remaining = 0  : label = 0,         class disabled, block non-interactive (still shown)
allowed = -1   : label = ∞, never rejected
allowed = 0 or absent: block not in the flyout; any create of it is rejected
Edit mode: label = allowed(o) always; nothing is rejected; blocks stay interactive
```

## Refinement mapping table

`Existing` names the test by title. "Fixture" means a new task or a change to `test-task`; "PO" means a new page-object method or locator. `test-task` limits: `motion_movesteps` 7, `motion_turnright` 2, `motion_goto` -1, `motion_turnleft` unlisted; the task holds one `motion_movesteps` and one `motion_turnright` block; Sprite2 exists and is empty.

| # | Abstract scenario | Today (concrete setup) | Expected result | Why | Existing |
|---|---|---|---|---|---|
| S1 | Solve load: limited, unlimited, unlisted | `TestTaskPage.load` | movesteps `7`, turnright `2`, goto `∞`; turnleft not in the flyout | `makeToolboxXML` filter and labels | `loads the allowed blocks correctly` (Solve), `keeps the loaded task when the language changes` (labels part) |
| S2 | Task blocks are not counted | same load, task already holds one movesteps | label is the configured limit, not limit minus 1 | `isTaskBlock` filter | `loads the allowed blocks correctly` (implicit: 7 with one task block) |
| S3 | Add blocks one by one up to the limit, then one more | append `motion_movesteps` 7 times, then once more | labels 6...0; the extra drop leaves the workspace unchanged | counter plus `wouldExceedLimits` | `reduces number of allowed blocks` |
| S4 | **Disabled state at the limit** | as S3, then inspect the button class and the flyout block | class `disabled-block-button`, block has `non-interactive` | `updateBlockConfigButton` 129-148 | none. PO: `disabledBlockConfigButtons` must select the class; today it is the same locator |
| S5 | Remove a student block | add one, drag it to the toolbox | label back to the limit | delete event refresh | `removing student-added blocks increases the limit` |
| S6 | **Delete a stack holding several blocks of one opcode** | stack of 3 movesteps, drag stack to toolbox | label up by 3 | refresh runs once per `<block type>` in `oldXml` | none. PO: `createNewStack` exists; needs no new fixture |
| S7 | Drag a student block onto another sprite | add one, `dragBlockToSprite(.., "Sprite2")` | label down by one more | endDrag deferred refresh, count over all targets | `dragging a block onto another sprite reduces the limit` |
| S8 | **Drag onto a sprite at the limit** | turnright (limit 2): add 2, drag one to Sprite2 | refused: Sprite2 gets no copy, label stays `0` | `wouldExceedLimits` with isBlockDraggedToSprite | none. needs `select Sprite2` PO to count its blocks (or reading the label) |
| S9 | Paste a stack with a block at its limit | movesteps down to 1 left, paste a two-block stack twice | first paste accepted, second rejected | `wouldExceedLimits` for paste | `cannot paste a stack containing a block at its usage limit` |
| S10 | **Paste a stack with two blocks of the same opcode, one slot left** | stack of 2 movesteps, 1 left | rejected as a whole | `countBlocksByType` counts per type | none. no fixture |
| S11 | **Paste a stack containing an unlisted opcode** | copy a task stack whose opcodes are not in the config, paste | rejected | `getAllowedBlockCount` returns 0 | none. needs a copyable task stack: probably a new fixture |
| S12 | **Flyout block dropped directly onto a sprite thumbnail** | movesteps with one slot left, drag from the flyout to Sprite2 | accepted once, label `0` | `excludeStackBlocksInRuntime` branch (helpers.ts:65-66) | none. PO: `dragFlyoutBlockToSprite`; timing-sensitive |
| S13 | **Switch sprite keeps the global count** | add a block in Sprite1, select Sprite2 | label unchanged, count is global | counter over all targets, flyout rebuilt in `onWorkspaceUpdate` | none. PO: `selectSprite` (uses `getSpriteSelectorItem`) |
| S14 | **Undo and redo of add and delete** | add, Ctrl+Z, Ctrl+Shift+Z; delete, Ctrl+Z | label follows; undo of a delete at the limit does not exceed it | create and delete events from undo go through the same path | none. PO: `undo()` and `redo()` |
| S15 | **Remount keeps the count** | add a block, change language (`setLocale`), inspect label | label still `limit - 1` | `addBlockConfigButtons` recounts after the toolbox rebuild | none (existing test checks the unchanged label only) |
| S16 | **Run with a clone** | new task: script `create clone of myself`, student block added while the clone lives | label counts the student block once | `countUsedBlocks` over `runtime.targets` which includes clones that share the blocks | none. new fixture, PO to run and wait. Candidate defect 1 |
| S17 | Block config modal cannot be opened in Solve | `openBlockConfig(.., {force: true})` | no form | click handler is `ignoreEvent` | `cannot open block config menu` (its expectation is not awaited, see Fault tree A6) |
| S18 | Edit load: all blocks visible, labels from the config | `TestTaskPage.load` in Edit | turnleft present with `0`; labels as config | Edit passes `null` limits to the toolbox | `can load task via window.postMessage` (Edit) |
| S19 | Edit: set unlimited, then disabled | modal: tick can be used, save; reopen, untick, save | `∞`, then `0` | modal save path | `can update the block config to allow an arbitrary number of a given block` |
| S20 | Edit: set a fixed number | tick, tick limit, fill 5, save | `5`; then `0` | modal save path | `can update the block config to allow an a fixed number of a given block` |
| S21 | **Edit: reopen the modal shows the current config** | set 5, reopen: checkboxes and input value; change to 3 | checked, checked, `5`; then label `3`; for an unlimited block the limit box is unchecked | prefill 27-44 | none. PO: read-only getters (`toBeChecked`, `toHaveValue`) exist as locators; no new method |
| S22 | **Edit: adding blocks does not change the label** | in Edit add a limited block from the flyout | label stays at the config | `canEditTask` branch 125-127 | none |
| S23 | **Edit: a block with limit 0 stays draggable** | Edit, drag a `0` block to the workspace | block appears, not `non-interactive` | line 144 `isBlockEnabled \|\| canEditTask` | none |
| S24 | Allow all and allow none from the task config | task config buttons | labels `∞` for all, then `0` | TaskConfig writes `allowedBlocks`, toolbox refresh | `can use button to allow the usage of all blocks`, `can use button to allow the usage of no blocks` |
| S25 | **Variables and custom blocks** | new fixture with `variables` and `customBlocks` true (and one with false) | categories present or absent; no counter on those blocks; a student can create a custom block and drag its argument reporter | `getAllowedBlockCount` prefixes, `showBlockConfig`. Candidate defect 2 | none. new fixture |

Bold rows (S4, S6, S8, S10 to S16, S21 to S23, S25) are the generation targets. A row is done when a kept test exists that fails when the mapped leaf is mutated.

### Candidate defects found by reading (all unconfirmed)

1. **Clones double-count student blocks.** `countUsedBlocks` iterates `vm.runtime.targets` (`block-config.ts:80`), which holds clones too (`runtime.addTarget` pushes every target, `scratch-vm/src/engine/runtime.js:1933-1934`), and a clone is built with `super(runtime, sprite.blocks)` (`rendered-target.js:18`), so it shares the sprite's `Blocks`. While a project with `create clone` runs, every student block of that sprite is counted twice, and `wouldExceedLimits` (`helpers.ts:227`) uses the same count, so a legal add during a run may be rejected and the label may be off until the next refresh. (S16, leaf C3)
2. **Argument reporters of custom blocks are rejected.** `getAllowedBlockCount` (`helpers.ts:175-189`) only recognises the prefixes `data_` and `procedures_`. A block of type `argument_reporter_string_number` or `argument_reporter_boolean` falls to `config.allowedBlocks[blockType] || 0` and returns 0, so `wouldExceedLimits` returns true even when `customBlocks` is allowed. Dragging a parameter out of a custom block definition may be undone. (S25, leaf E6)
3. **Modal prefill can show an invalid value.** `BlockConfig.tsx:42` uses `currentConfig ?? 1`, so for a block set to `0` or `-1` the limit input is prefilled with `0` or `-1` while the input has `min="1"` (157-160); ticking "has a limit" then makes the form invalid until the teacher edits the number. Also, `parseInt` fallback to 1 (81-82) hides an empty input. (S21, leaves A4, A7 merged into A4)
4. **`UpdateBlockToolboxEvent` listener is never removed.** `Blocks.tsx:379-382` adds the window listener in `componentDidMount`; there is no `removeEventListener` in the file, and `componentWillUnmount` (468-476) does not remove it. After a remount (the language change remounts the GUI, test title `keeps the loaded task when the language changes`) the old instance still reacts to the event and calls `updateToolbox` on a disposed workspace. Not observable except through console errors. (leaf is not testable by behavior; kept as a defect only)
5. **Backpack drop bypasses the limits.** `handleDrop` (`Blocks.tsx:1064-1084`) shares blocks into the editing target with `vm.shareBlocksToTarget` and then `refreshWorkspace`; the reloaded workspace is built with the change listener removed (`onWorkspaceUpdate` 778-802), so no create event reaches `shouldPreventBlocksActions`. If the backpack is reachable in the product, a student can exceed a limit. Needs a check whether the backpack exists in this build.
6. **Negative label.** `updateBlockConfigButton` does not clamp `remainingCount` (125-127, 152). If a saved student solution contains more blocks than the current limit (teacher lowered it), the label is `-n`; the class is disabled. Probably intended to be 0.
7. **Selector by suffix.** `updateSingleBlockConfigButton` finds the flyout block with `data-id$='${opcode}'` (`block-config.ts:185-187`); an opcode that is a suffix of another block's id (`someId__opcode`) would match the wrong button. No such pair is known in the core palette; low probability.

## Entity consistency

| Entity | What the test calls it | State its data gives it | Read on the code path? | Consistent? |
|---|---|---|---|---|
| `test-task` Sprite1 | `TestTaskPage` task | `crt.json`: movesteps 7, turnright 2, goto -1; `project.json`: one movesteps, one turnright, one glideto and one gotoxy task block, two repeats | yes, labels and the counter read them | yes: the label `7` of movesteps implies the task block is excluded (S2). turnleft is not in the config and not in `project.json`, so the Edit label `0` comes from `?? 0`, not from a stored `0`. Nothing in the task has an explicit `0` entry, so the `limit === 0` branch of `makeToolboxXML` is only reached through "unlisted" |
| Sprite2 | target for `dragBlockToSprite` | empty sprite in the same project | yes, receives copies | yes |
| `getExpectedBlockConfigButtonLabel` (`helpers.ts:7-18`) | label oracle | reads the config in the test | no, it re-implements the label rule (`-1` gives `∞`, absent gives `0`) | consistent today; it makes S1 and S18 tests circular for any mutation that changes both sides; assert literals in new tests |
| `blocksOfCurrentTarget` | count of blocks in the workspace | only the current target's SVG | yes | counts only Sprite1, so S8 and S13 cannot use it for Sprite2 |
| `edit-task` (default Edit page) | `EditTaskPage.load` | default project, all limits unlisted | the Edit tests read `0` on the first click | yes |

New fixtures need this table filled before their tests are accepted.

## Fault tree

Top event: **after a sequence of block events in Solve or Edit, the label, the enabled state or the accepted blocks do not match the allowed count, the student's blocks over all targets, and the mode.**

Covered means a named existing test would fail if that fault happened (strict reading of the test bodies).

| Leaf | Fault | Covered by |
|---|---|---|
| A1 | modal saves "unlimited" as something other than `-1` | `can update the block config to allow an arbitrary number...` (label `∞`) |
| A2 | modal saves "cannot be used" as something other than `0` | both `can update the block config...` tests (label `0`) |
| A3 | modal saves the fixed limit wrongly | `can update ... fixed number` (label `5`) |
| A4 | modal prefill wrong (checkbox states, limit value, default 1) | uncovered |
| A5 | save does not refresh the toolbox (`UpdateBlockToolboxEvent`) | both `can update the block config...` tests |
| A6 | modal opens for students | uncovered: `cannot open block config menu` has `expect(page.blockConfigForm).toHaveCount(0);` without `await` (`Solve.spec.tsx:195`), so it cannot fail |
| B1 | unlisted or `0` block shown in the Solve flyout | `loads the allowed blocks correctly` (turnleft count 0) |
| B2 | Edit hides blocks that are disabled | `can load task via window.postMessage` (turnleft count 1) |
| C1 | task blocks counted as student blocks | `loads the allowed blocks correctly` (label 7 with one task block) |
| C2 | only the editing target counted (limit not global) | `dragging a block onto another sprite reduces the limit` (second block lives in Sprite2) |
| C3 | clones counted as extra targets | uncovered |
| C4 | label not decreased after an add | `reduces number of allowed blocks` |
| C5 | label not increased after a delete | `removing student-added blocks increases the limit` |
| C6 | deleting a stack refunds fewer blocks than it holds | uncovered |
| C7 | drag to another sprite not refreshed | `dragging a block onto another sprite reduces the limit` |
| C8 | count lost after switching sprite or remount | uncovered |
| C9 | undo or redo not reflected in the label | uncovered |
| D1 | an add beyond the limit is accepted (shared check) | `cannot paste a stack containing a block at its usage limit` (the flyout part of this fault is masked by `non-interactive`, see E3) |
| D2 | off by one: last allowed block refused, or one too many accepted | `reduces number of allowed blocks` and the paste test |
| D3 | paste counts blocks, not blocks per type (two of one opcode count as one) | uncovered |
| D4 | an opcode not in the config is accepted on paste | uncovered |
| D5 | drag onto a sprite at the limit is accepted | uncovered |
| D6 | flyout-to-sprite drag double counts the temporary block | uncovered |
| D7 | a rejected paste leaves the blocks (undo not run) | `cannot paste a stack containing a block at its usage limit` (count unchanged) |
| E1 | label text wrong (`∞` for `-1`, number otherwise) | `loads the allowed blocks correctly`, `can update the block config to allow an arbitrary number...` |
| E2 | `disabled-block-button` class not set at remaining 0 | uncovered |
| E3 | `non-interactive` not set at remaining 0 | uncovered, and redundant for the counts: the rejected drop already keeps the workspace unchanged |
| E4 | Edit mode decreases the label when the editor adds blocks | uncovered |
| E5 | Edit mode makes a `0` block non-interactive | uncovered |
| E6 | data and procedure blocks get a counter, or their categories ignore `variables` and `customBlocks`, or argument reporters are rejected | uncovered |

Estimated coverage by reading: **15 of 30 leaves** (A1, A2, A3, A5, B1, B2, C1, C2, C4, C5, C7, D1, D2, D7, E1) is 50 percent. Expect lower in practice: D1 only holds through the paste path, B1 only through one opcode, and the leaf C2 test depends on a 500 ms wait inside `dragBlockToSprite`. Differences from this estimate are the first result of the mutant run.

## Using this as the driver

- **Generation targets:** the bold rows and the uncovered leaves, one scenario text per prompt. Keep each test in `Solve.spec.tsx` style (a new spec file `SolveBlockLimits.spec.tsx` and `EditBlockLimits.spec.tsx` as candidates, names in lowercase sentences, `await` every expectation, no `waitForTimeout`).
- **New page-object pieces, in priority order:** `disabledBlockConfigButtons` selecting `.disabled-block-button` (S4, S23), `selectSprite(name)` (S13), `undo()` and `redo()` (S14), `dragFlyoutBlockToSprite` (S12), a way to count blocks of another sprite (S8). New fixtures: clone task (S16), variables and custom blocks task (S25), a task with a copyable stack of unlisted opcodes (S11).
- **Mutant concerns:** each uncovered leaf is one concern. See `mutant-ideas.json` (14 mutants, 2 expected equivalent, 1 expected redundant).
- **Verification of this file:** run the mutants. A leaf counts as covered only if a mutant at that leaf is killed by a kept test.

## Added after the filter run (2026-12-03)

Observed in the app, not only read:

- **Argument reporter refused (B12, confirmed).** In solve, `wouldExceedLimits` gets 0 for `argument_reporter_string_number` from `getAllowedBlockCount`, so the copy dragged out of a custom block definition is refused on `create`, kept in `pendingRejectionBlockIds` while the gesture is active, and undone on `endDrag`. The copy is in the DOM for about 20 ms after the mouse is released.
- **Refused block dropped outside the workspace is not undone (B14, confirmed).** An `endDrag` with `isOutside` and `xml` is treated as a drag onto a sprite: `wouldExceedLimits` refuses a second time, the function returns true, and the pending id is never undone. The block stays in the Blockly workspace (snapped back to where it came from, as `g[data-shapes='reporter round']`), is unknown to the VM, is not in the submission, and is gone after the next workspace update. Fault tree leaf for mutation: "pending rejection not undone when the drag ends outside the workspace" (uncovered before, now the B14 test).
- Layout facts for drags in tests: workspace right edge is x = 781 on Desktop (1280 wide) and x = 597 on iPad Mini landscape (1024 wide); the stage canvas starts at 791 and 607. After Make a Block in the test task the definition is at about (340, 60) and the area just below it is empty down to the `move 10 steps` stack at y = 243.
