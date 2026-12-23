# Module 2: block freezing of the scratch app

## Contents

- Conventions (pointer)
- Source of the module and the split of Blocks.tsx
- Abstract model and permission table
- Refinement mapping table (scenarios S1 to S24) and candidate defects
- Entity consistency
- Fault tree (29 leaves, estimated coverage)
- Mutants file
- Using this as the driver

Draft, built by reading code and test bodies in `collimator/apps/scratch` (paths below are relative to it). Nothing here was run: leaf coverage and the candidate defects are from reading, and have to be checked with characterization tests and mutants.

## Conventions

See [conventions-collimator-scratch.md](conventions-collimator-scratch.md). One addition for this module: existing tests use the ids in `TestTaskPage.taskBlocks.catActor` (`page-objects/test-task.ts:34-52`); new tests should reuse them, and a new fixture should get its own page object rather than more hard-coded ids in `test-task.ts`.

## Source of the module

Docs: `docs/scratch/scratch.md`, section "Freezing blocks" (lines 112-145).

| File | Lines | Part of this module |
|---|---|---|
| `src/blocks/types.ts` | 1-5 | `BlockFreezeStates` (frozen, appendable, editable) |
| `src/blocks/freeze-task-blocks.ts` | 1-160 | everything: button (58-130), state cycle (25-28), button visibility (30-56), state cleanup (132-141), class marking for solve mode (143-160) |
| `src/types/scratch-vm-custom.ts` | 76-80 | `freezeStateByBlockId` in `ScratchCrtConfig` |
| `src/vm/default-crt-config.ts` | 6 | default `{}` |
| `src/vm/load-crt-project.ts` | 127-144, 166 | `loadCrtConfig` reads `crt.json`, merges with the default |
| `src/vm/save-crt-project.ts` | 15 | `crt.json` written with `JSON.stringify(vm.crtConfig)` |
| `src/utilities/scratch-student-activities/scratch-block/lifecycle.ts` | 36-37, 113-128 | `cleanupDeletedBlockFreezeState` (the rest of the file is block-limit refresh and student activity) |
| `src/index.global.css` | 62-90, 113-125, 187-218 | button style, `pointer-events: none` for frozen blocks, grey colors |
| `.yarn/patches/scratch-blocks-npm-1.1.206-87dc9f1fd2.patch` | line 10 | the `maybeShowPreview_` condition that actually blocks insertions. This is where the permissions are enforced. It is a patch of a dependency, so it cannot be mutated in the mutant run. |
| `src/blocks/helpers.ts` | 119-173 | `shouldPreventBlockDeletion` and `shouldPreventBlocksActions`: reverts deletion of any `isTaskBlock` block in solve mode. Shared with block limits (see below). |
| `src/vm/index.ts` | 84-94 | `initializeTaskBlocksOnLoad` sets `isTaskBlock`; `src/hooks/useEmbeddedScratch.ts:412-416` (HEAD) sets `vm.taskBlockIds` for a submission |
| `src/utils/scratch-blocks-overrides.ts` | 1-35 | duplicate option of the context menu disabled when `!canEditTask` (copy and duplicate of stacks) |
| `src/pages/edit.tsx`, `solve.tsx`, `show.tsx` | | the mode: `canEditTask` true, false, false (`cannotInteractWithBlocks` on show) |

### Blocks.tsx (1350 lines): what belongs where

| Part | Lines | Module |
|---|---|---|
| import of the three freeze functions | 59-62 | freezing |
| `attachVM`: `MutationObserver` on the block canvas, initial `onNewStacks` | 390-399 | freezing |
| `updateToolbox`: `freezeTaskBlocks` when `!canEditTask` | 539-541 (rest of the function, 503-538 and 537: `addBlockConfigButtons`) | freezing for 539-541, block limits for 537 and toolbox rebuild for the rest |
| `onProjectLoaded`: `freezeTaskBlocks` | 642-646 (rest 626-641: centering the workspace) | freezing for 642-646 |
| `onBlocksChange`, `onNewStacks` | 936-984 | freezing: add and remove buttons by DOM mutation |
| `onWorkspaceChange` | 1104-1160 | shared. `shouldPreventBlocksActions` (1118) is block limits plus task-block protection; `handleBlockLifecycle` (1134) calls the freeze cleanup, the rest of lifecycle is limits; student activity tracking is another module |
| `overrideBlockDuplicateOption` calls | 294, 424 | freezing in effect (copy of stacks), but implemented in `utils/` |
| `onWorkspaceUpdate` (sprite switch) | 761-830 | target pane. It matters here because it reloads the workspace and does **not** call `freezeTaskBlocks` (candidate defect 4) |
| `requestToolboxUpdate`, `getToolboxXML`, `updateToolboxBlockValue`, flyout and extension handling | 483-503, 700-760, 840-935, 1010-1100 | toolbox generation, not this module |
| block usage counters, `wouldExceedLimits`, paste limit | `block-config.ts`, `helpers.ts:175-270` | block limits, not this module |
| sprite and stage selector, `dragBlockToSprite` | | target pane, not this module |

Not part of the module, even though the test file `Solve.spec.tsx` mixes them in: all tests with "allowed blocks", "limit", "config menu", "task config", the assertion tests, the activity tests.

## Abstract model

**Stack state** per top block id: `editable` (no entry or entry `"editable"`), `appendable`, `frozen`. The state belongs to the stack, identified by the id of its top block (`freeze-task-blocks.ts:81`, `scratch.md:119`). Initial task blocks are all marked `isTaskBlock` (`vm/index.ts:88`), whatever their state.

**Mode**
- edit (`canEditTask = true`): the button cycles the state, no restrictions on blocks, `freezeTaskBlocks` is not called (`Blocks.tsx:539`, `642`), so no frozen classes exist.
- solve (`canEditTask = false`): `freezeTaskBlocks` adds `frozen-block-<state>` to the top block and every block below it (`freeze-task-blocks.ts:154-158`). The classes drive (a) CSS `pointer-events: none` on the non-draggable children (the path, fields, labels) of marked blocks (`index.global.css:120-125`) and (b) the patched insertion check (patch line 10). Task blocks cannot be deleted (`helpers.ts:133, 167-169`, undone by `workspace.undo`).
- show and show only code (`canEditTask = false`, `cannotInteractWithBlocks = true`, `show.tsx:17-18`): same marking as solve, plus no interaction at all through a CSS module class (`Gui.tsx:228-229`).

**Operations**: drag a new block in (prepend at top, insert after top or between blocks, append at the bottom, insert into an empty C slot, insert into a non-empty C body, wrap the top in a C block, drop a reporter in an input), drag a task block out and move it, delete a task block (drag to the toolbox), edit a field, delete a student block, copy and paste, duplicate (context menu), drag a stack to another sprite, undo, switch sprite and come back, click the state button.

**Outputs**: `crtConfig.freezeStateByBlockId` (exported by `saveCrtProject`, `save-crt-project.ts:15`, and read back by `loadCrtConfig`), the button symbol (`🔒`, `+`, `✍️`, `freeze-task-blocks.ts:15-19`), the classes on the DOM, and the blocks in the VM.

### Permission table (derived from the code, not yet observed)

Solve mode. "ok" is allowed, "blocked" is blocked, "ok*" means allowed by the freeze logic but see the note.

| Operation | editable | appendable | frozen | Enforced by |
|---|---|---|---|---|
| prepend above the top block | ok | blocked | blocked | patch: closest connection is the top's previous connection (type 4), `type === 3` fails (appendable), frozen class fails |
| insert after the top block or between inner blocks (target next connection is connected) | ok | blocked | blocked | patch: `targetConnection === null` fails |
| append at the bottom (next connection free) | ok | ok | blocked | patch: type 3 and `targetConnection === null` |
| insert into an empty C slot | ok | ok | blocked | same |
| insert into a non-empty C body | ok | **blocked** (docs `scratch.md:126` says "in between if there are control blocks with a body" is allowed) | blocked | same: `targetConnection` is not null |
| wrap the top block in a C block | ok | blocked | blocked | closest is the top's previous connection |
| drop a reporter into an input of a task block | ok | blocked | blocked | closest is an input connection (type 1) |
| drag a task block (move it) | ok | blocked | blocked | CSS `pointer-events: none` on non-draggable children; no logic |
| delete a task block (drag to toolbox) | **blocked** (reverted) | blocked | blocked | `isTaskBlock`, `helpers.ts:133`; for appendable and frozen also unreachable through CSS |
| edit a field value of a task block | ok | blocked | blocked | CSS only |
| delete or move a student block inside an appendable stack | n/a | ok* | n/a | student blocks are not `isTaskBlock`; the class is not set on them at load, but `freezeTaskBlocks` marks all blocks currently in the stack when it runs again (candidate defect 1) |
| copy and paste a task stack | ok (the stack is selectable) | not selectable | not selectable | CSS (no pointer events), plus block limits on paste |
| duplicate (context menu) | disabled | disabled | disabled | `scratch-blocks-overrides.ts:27-29` |
| drag a stack to another sprite | ok (a copy, new ids, no state) | blocked | blocked | CSS |
| click the state button | no effect | no effect | not shown | `canEditTask ? onFreezeStackClick : ignoreEvent`, `freeze-task-blocks.ts:99-102` |
| button visible | no | yes, `+` | no | `showButton`, `freeze-task-blocks.ts:38-41` |

Edit mode: everything allowed, the button cycles `frozen -> appendable -> editable -> frozen` (`Object.values` order of the enum, `freeze-task-blocks.ts:23-28`). Deleting a stack with an explicit delete removes its entry (`lifecycle.ts:113-128`); nesting a stack under another removes its entry and button (`freeze-task-blocks.ts:132-141`, `Blocks.tsx:970-977`).

Show modes: no operation is possible, the marking is as in solve.

Transition sketch for the stored state:

```
(no entry = editable) --click--> frozen --click--> appendable --click--> editable (entry "editable" stays) --click--> frozen
any state --explicit delete of the top block in edit--> no entry
any state --stack nested under another stack (edit)--> no entry, button removed
any state --prepend a block above the top (edit)--> old top nested: entry removed; new top: editable   (candidate defect 5)
```

## Refinement mapping table

"Today" is the concrete Playwright setup on the existing fixture `tasks/test-task` (Sprite1: editable stack `DMA4...` (movesteps, turnright); frozen stack `*t~V...` (glideto, pointtowards, repeat with an empty body); appendable stack `iY}I...` (pointindirection, glidesecstoxy, repeat with an empty body, gotoxy); Sprite2 has no blocks). "New fixture" and "new PO method" mark what is missing.

| # | Abstract scenario | Today (concrete setup) | Expected result | Why | Existing |
|---|---|---|---|---|---|
| S1 | Edit: task loads with the right state symbols | `TestTaskPage.load` on `/edit`, read the three buttons | `✍️`, `🔒`, `+` | `loadCrtConfig` and `updateStackFreezeButton` | `can load task via window.postMessage` (Edit, last part) |
| S2 | Edit: the button cycles the state | click the button of the editable stack three times | `✍️` -> `🔒` -> `+` -> `✍️` | `getNextState` | `can toggle freeze mode of task blocks` |
| S3 | **Edit: the new state is stored in the config and exported** | toggle, then read the exported or submitted `crt.json` | `freezeStateByBlockId[topId]` equals the shown symbol, and loads again with that symbol | `onFreezeStackClick` writes into `vm.crtConfig`, `saveCrtProject` | none. New PO method needed: read the blob in the page (`exportTask` result is a blob, `file: {}` over RPC). |
| S4 | Edit: prepend to every stack is allowed | prepend `motion_movesteps` to the three tops | count in the parent stack + 1 each | no frozen classes in edit | `can prepend blocks to all stacks` |
| S5 | **Edit: prepend a block above a frozen or appendable top** | prepend to the frozen stack top, read the buttons of the stack | open question: which symbol does the new top show, does the old state survive | `removeFreezeButtons` deletes the entry of the nested old top | none (candidate defect 5) |
| S6 | **Edit: nest a stack that has a state under another stack** | drag the frozen stack to the bottom of the editable one | no button on the nested stack, no entry in the config | `onBlocksChange` removal branch | none |
| S7 | **Edit: delete a frozen stack, new stack from the toolbox** | drag the stack to the toolbox, then `createNewStack` | entry removed; the new stack shows `✍️` | `cleanupDeletedBlockFreezeState`, `onNewStacks` | none. `createNewStack` exists in the page object. |
| S8 | Solve: frozen stack cannot be removed | drag a frozen block to the toolbox | still 1 | pointer events and `isTaskBlock` (redundant) | `cannot remove frozen blocks` |
| S9 | Solve: appendable stack cannot be removed | drag the top to the toolbox | still 1 | same | `cannot remove frozen but appendable blocks` |
| S10 | **Solve: frozen stack takes no new blocks** | prepend, insert after the top, append at the bottom, drop into the empty repeat body | count in the parent stack unchanged (four checks) | patch, frozen class | none. Existing page-object methods suffice. |
| S11 | Solve: appendable: no insertion after the top block | `appendNewBlockTo` the top | count unchanged | `targetConnection` not null | `cannot append to top of frozen but appendable stack` |
| S12 | **Solve: appendable: no prepend above the top, and no insertion between inner blocks** | `prependNewBlockTo` the top; `appendNewBlockTo` `glidesecstoxy` | `countBlocksInParentStack` unchanged | patch | the prepend test exists but cannot fail (see below); the inner insertion has none |
| S13 | Solve: appendable: append at the bottom | `appendNewBlockTo` `visualBottomOfAppendableStack` | + 1 | type 3, free connection | `can append to bottom of frozen but appendable stack` |
| S14 | Solve: appendable: append into an empty C slot | drop into the repeat | + 1 | same | `can append to empty slot in appendable stack` |
| S15 | **Solve: appendable: C body that already has a block** | needs a stack whose repeat has a block in its body, insert before that block | blocked by the code; the docs say allowed | `targetConnection` not null; docs `scratch.md:126` | none. New fixture. |
| S16 | Solve: editable: prepend and append | prepend to `editableBlock`, append to `editableBlock` | + 1 in the parent stack for both | no class | append: `can append to editable stack`. Prepend: `can prepend to editable stack` asserts that the sub-stack count is **unchanged**, so it also passes when the prepend is blocked. |
| S17 | **Solve: student block in an appendable stack stays editable** | append at the bottom, then drag the new block to the toolbox and elsewhere; repeat after a toolbox refresh (change language, create a variable) | the student block can be removed and moved, also after the refresh | `freezeTaskBlocks` runs on `querySelectorAll(isScratchBlock)` of the whole stack, student blocks included, on every toolbox update (`freeze-task-blocks.ts:156-158`, `Blocks.tsx:539-541`) | none (candidate defect 1) |
| S18 | **Solve: editable task block deletion** | drag `editableBlock` (bottom of the editable stack) to the toolbox | per the docs it is free; per `isTaskBlock` it is reverted. Decide with a characterization test. | `helpers.ts:133` | none (candidate defect 2) |
| S19 | **Solve: field values of frozen and appendable blocks cannot be edited, those of editable ones can** | click the `STEPS` field of each stack and type a value | frozen and appendable: no editor opens, value unchanged; editable: changed | CSS pointer events on field groups | none. New PO method (edit a field value). |
| S20 | **Solve: buttons for students** | read the three stacks | only the appendable stack has a visible button (`+`); clicking it changes nothing | `showButton`, `ignoreEvent` | none. `getBlockFreezeButton` exists. |
| S21 | **Solve: restrictions survive a sprite switch** | select Sprite2, select Sprite1 again, repeat S10 and S11 | still blocked | `freezeTaskBlocks` is not called after `onWorkspaceUpdate` unless the toolbox XML changed | none (candidate defect 4). New PO method (select a sprite; `getSpriteSelectorItem` exists). |
| S22 | **Solve: duplicate and copy of task stacks** | right-click a block, `ControlOrMeta+C` after clicking a frozen stack | duplicate disabled; no selection of a frozen stack, nothing pasted | `scratch-blocks-overrides.ts`, CSS | none. `copyStack` and `pasteStack` exist. |
| S23 | Show only code: blocks cannot be moved | drag `editableBlock` | same parent | `cannotInteractWithBlocks` | `cannot move blocks` (only for the editable block) |
| S24 | **Config edge cases at load** | tasks built in code (as `invalid-tasks.ts`): `crt.json` without `freezeStateByBlockId`, with an unknown state string `"foo"`, with an entry for a block id that does not exist | no crash; unknown state is treated as editable or rejected; the button shows a symbol, not `undefined` | `loadCrtConfig` merges shallowly; no validation | none. New fixtures in code. |

Bold rows are the first generation targets. A row is done when a kept test exists that passes for the stated reason and fails when the leaf it maps to is mutated.

### Weak existing tests, found by reading the bodies

- `can prepend to editable stack` (`Solve.spec.tsx:374-390`): the title says "can prepend", the assertion is `countBlocksInSubStack(editableBlock) === initial`. A block prepended above `editableBlock` is not inside that element's subtree, so the count is the same whether the prepend works or not. The comment in the test ("nothing should be added") shows the author's confusion. It cannot fail on a frozen editable stack.
- `cannot prepend to top of frozen but appendable stack` (`Solve.spec.tsx:410-429`): the same shape. The count is taken from the top block's own subtree, so a successful prepend would leave it unchanged. The test cannot fail.
- `cannot remove frozen blocks` and `cannot remove frozen but appendable blocks`: deletion is blocked twice, by CSS and by `isTaskBlock` (`helpers.ts:133`). The tests pass when either protection is gone, so they do not tell which one a fault removed.
- `cannot move blocks` (ShowOnlyCode) uses the editable block only.
- `can toggle freeze mode of task blocks` reads the symbol back from `crtConfig` (`freeze-task-blocks.ts:85-89`), so it detects a missing write, but not what is written into the export.

### Candidate defects found by reading (not confirmed, to be checked with characterization tests first)

1. **Student blocks in an appendable stack get frozen when the toolbox refreshes.** `freezeTaskBlocks` (`freeze-task-blocks.ts:143-160`) marks the top block and `querySelectorAll(isScratchBlock)` of the whole stack, with no `isTaskBlock` filter. It runs on every `updateToolbox` in solve mode (`Blocks.tsx:539-541`, triggered by a language change, a new variable, a sprite switch, `requestToolboxUpdate` at 483). A block a student appended at the bottom would get `frozen-block-appendable`: no pointer events on its path and fields, and the patch then blocks insertion in front of it. Check: append at the bottom, change the language, try to remove or move the block. (S17)
2. **Editable task blocks cannot be deleted in solve mode.** `shouldPreventBlockDeletion` (`helpers.ts:119-138`) looks at `isTaskBlock` only, which is set for every initial block (`vm/index.ts:88`), whatever its freeze state. The docs and the test names suggest that editable stacks are free. Either the docs are loose or the editable state is only partly editable. (S18)
3. **The docs allow insertion "in between if there are control blocks with a body" in appendable stacks** (`scratch.md:126`); the patch condition `targetConnection === null` (patch line 10, `scratch.md:144-146`) only allows free connections: the end of a stack and an empty C slot. Insertion into a C body that already has blocks is blocked. (S15)
4. **Frozen classes are not re-applied after the workspace reloads.** `freezeTaskBlocks` has two call sites (`Blocks.tsx:540`, `645`). `onWorkspaceUpdate` (761-830) rebuilds the workspace when the editing target changes, and the classes live on DOM nodes that are then recreated. The re-marking depends on `updateToolbox` running afterwards, which only happens when `toolboxXML !== _renderedToolboxXML` (`componentDidUpdate`, 433-436). If two sprites yield identical toolbox XML, the second workspace could be unmarked and fully editable. Probably not reachable with the current fixture (Sprite1 has two costumes, Sprite2 one). (S21)
5. **Prepending a block above a frozen or appendable top in edit mode drops the state.** In edit the prepend is allowed (S4). The old top is now inside a stack: `onBlocksChange` calls `removeFreezeButtons` for it (`Blocks.tsx:970-977`), which deletes its entry (`freeze-task-blocks.ts:139`). The new top block shows `✍️`. This may be intended, but a teacher can lose a freeze by adding a block, and the existing test (`can prepend blocks to all stacks`) only counts blocks. (S5)
6. **A shared default object is mutated.** `loadCrtConfig` and `loadCrtProject` use `{ ...defaultCrtConfig }` (`load-crt-project.ts:130, 143, 166`), a shallow copy, so `freezeStateByBlockId` is the same object as `defaultCrtConfig.freezeStateByBlockId` (`default-crt-config.ts:6`) whenever `crt.json` has no such key. A click in edit (`freeze-task-blocks.ts:81`) then writes into the module-level default, and the entry comes back in the next task loaded without the key, and in its export. Check with a task without `crt.json`. (S24)
7. **Undo of a delete in edit mode loses the state.** The delete event removes the entry (`lifecycle.ts:126`); undo recreates the stack with the same id, but nothing writes the state back. (S7, a variant with `ControlOrMeta+Z`)
8. **No validation of the state value.** An unknown string in `crt.json` gives `getNextState` index -1 +1 = 0 (frozen), `stateDisplayName[s]` is undefined (the text `undefined`), and `freezeTaskBlocks` adds `frozen-block-foo`, which matches no rule (`freeze-task-blocks.ts:25-28, 54, 155`). (S24)

## Entity consistency

| Entity | What the test calls it | State its data gives it | Read on the code path? | Consistent? |
|---|---|---|---|---|
| `DMA4vbfmH7Ag=.YTb639` | `visualTopOfEditableStack` | top of the stack (movesteps, turnright), no entry in `crt.json` | yes, `getBlockFreezeButton` reads it, `isVisualTopOfStackWithId` | yes, `parent` is null |
| `@Z24?:3gFhIy;D;=NXM*` | `editableBlock` | `motion_turnright`, the **second and last** block of the editable stack | yes (append, prepend, move) | the name says "block", which is right. As a prepend target it is not the top, so a prepend goes between the two blocks. |
| `*t~VMcxLD[(lt8Ja;s#-` | `topOfFrozenStack` | `glideto`, top; `crt.json`: frozen | yes | yes. The naming style differs from the other two tops (`visualTop...`), no effect. |
| `!cHbf-/Rw+|=pKw:^+M+` | `frozenBlock` | `pointtowards`, the **second** block of the frozen stack, not the top | `removeBlock` drags it; dragging a middle block takes the repeat below it with it | yes, but "cannot remove frozen blocks" never tries the top. |
| `iY}I[=PNCjG}GzJS1G/X` | `visualTopOfAppendableStack` | `pointindirection`, top; `crt.json`: appendable | yes | yes |
| `6eyuS~n}^ivm:]/DnM$+` | `visualBottomOfAppendableStack` | `gotoxy`, last block, below the repeat | yes | yes |
| `H{{dc|4tE3KZ#:7DEV7G` | `insertableSlot` | `control_repeat`, **the block**, not the slot. Its body is empty, its `next` is `6eyuS...`. | the test drops at (50, 50) of the repeat block and counts descendants | the name is misleading: the count would also rise for an insertion between the repeat and `gotoxy`, which the patch blocks, so the test only works because the drop hits the body. |
| `ToJ{`}I6tfwV9|hO3*]x` | none | `control_repeat` with an empty body in the **frozen** stack | no test | there is no locator for it, so "empty slot of a frozen stack" is not reachable today (S10 needs one) |
| `tasks/index.ts` `frozenBlocksOfMainTarget` | used by no test | `onlyFrozenBlocks` pushes each block into its own `children` (line 70 pushes `block` to `blocksWithChildren[blockId]`, not the parent's), so it only counts the tops | no | the value is never read; do not use it for new tests |
| `removeAllNonFrozenBlocks`, `toggleBlockFreezeButton`, `blocksOfCurrentTargetNonFrozen` | unused page-object members | the selector is `:not(.frozen-block-frozen,.frozen-block-appendable)` | no | usable by new tests, but not exercised today |

Every new fixture (non-empty C body, a field to edit in each state) needs this table filled before its tests are accepted.

## Fault tree

Top event: **in solve mode, a student can change or remove something a teacher froze, or cannot do what the teacher left open, or the state a teacher sets in edit mode is shown or stored wrongly.**

Covered means a named existing test would fail if that fault happened. This comes from reading names and bodies, not from running mutants, so treat it as an estimate. I was strict: a test that only passes through a second, independent protection does not count, and neither does one whose assertion cannot change.

| Leaf | Fault | Covered by |
|---|---|---|
| A1 | `crt.json` freeze states are dropped at load | `can load task via window.postMessage` (Edit; the buttons must read `🔒` and `+`) |
| A2 | freeze states are dropped at export or save | uncovered: `can export task via window.postMessage` only checks the file name |
| A3 | the default config object is shared and mutated between loads (candidate defect 6) | uncovered |
| B1 | the cycle starts or runs in the wrong order, or does not wrap | `can toggle freeze mode of task blocks` |
| B2 | a click does not write the new state into the config | `can toggle freeze mode of task blocks` (the symbol is read back from the config, `freeze-task-blocks.ts:85-89`) |
| B3 | no button on the stacks present at load | `can load task via window.postMessage` |
| B4 | no button on stacks created later (toolbox drag, a block pulled out of a stack) | uncovered |
| B5 | the state of a stack nested under another stays in the config | uncovered |
| B6 | the state of a deleted stack stays in the config | uncovered |
| B7 | the state is lost or assigned to the wrong block when the top changes by a prepend (candidate defect 5) | uncovered |
| C1 | students see a button for frozen or editable stacks | uncovered: no test reads buttons in `/solve` |
| C2 | a stack without an entry is not treated as editable (symbol or class) | `can load task via window.postMessage` (the editable stack has no entry and must show `✍️`), `can append to editable stack` |
| C3 | the button works in solve mode | uncovered |
| D1 | appendable stacks are not marked in solve mode | `cannot append to top of frozen but appendable stack` |
| D2 | marked blocks stay interactive (CSS `pointer-events` rule missing) | uncovered: `cannot remove frozen blocks` and `cannot remove frozen but appendable blocks` still pass through `isTaskBlock` |
| D3 | the blocks below the top of an appendable stack are treated as frozen | `can append to bottom of frozen but appendable stack`, `can append to empty slot in appendable stack` |
| D4 | deletion of task blocks is not reverted | uncovered: CSS protects frozen and appendable blocks, and no test deletes an editable block |
| D5 | marks are not re-applied after project load, toolbox refresh or sprite switch | uncovered (`updateToolbox` and `onProjectLoaded` both do it, so a single removal is probably invisible) |
| D6 | the top block of a stack is not marked | `cannot append to top of frozen but appendable stack` |
| D7 | frozen stacks accept insertions (prepend, after top, bottom, empty slot) | uncovered: every insertion test targets editable or appendable stacks |
| D8 | an appendable stack accepts insertion into a C body that has blocks | uncovered (needs a fixture) |
| D9 | editable stacks reject an append | `can append to editable stack` |
| D10 | editable stacks reject a prepend | uncovered: `can prepend to editable stack` asserts an unchanged count and cannot fail |
| D11 | an appendable stack accepts a prepend above the top | uncovered: `cannot prepend to top of frozen but appendable stack` cannot fail |
| D12 | an appendable stack accepts insertion between inner blocks | uncovered |
| D13 | field values of frozen or appendable blocks can be edited | uncovered |
| D14 | student blocks in an appendable stack become frozen (candidate defect 1) | uncovered |
| E1 | restrictions are applied in edit mode | `can prepend blocks to all stacks` (the frozen and the appendable stack must take the block) |
| E2 | blocks can be moved in show-only-code | `cannot move blocks` (ShowOnlyCode), editable block only |

Count: 29 leaves, **11 covered** by reading (A1, B1, B2, B3, C2, D1, D3, D6, D9, E1, E2), 18 uncovered. That is about 38 percent.

Real coverage is expected to be lower: A1, B2, B3 and C2 all hang on one Edit test, and D1 and D6 on one Solve test. D5 and D2 would survive a single mutation for a second reason (redundant protection), so the first mutant run will probably confirm the uncovered leaves and may show that some covered leaves rest on one test only.

## Mutants file

`mutant-ideas.json` holds 14 mutants over leaves A1, A2, B1, B5, B6, C1, C3, D1 (twice), D2, D3, D4, D5, D6. Expected outcomes by reading:

- killed: M01 (B1), M03 (D1), M04 (D3), M11 (A1), M13 (D6)
- survive because no test sees them: M02 (C1), M06 (B6), M07 (B5), M08 (C3), M12 (A2)
- redundant, survive alone: M05 (D5, two call sites), M09 (D2, `isTaskBlock` guards deletion), M10 (D4, CSS guards frozen blocks). M09 and M10 together should break "cannot remove frozen blocks".
- equivalent: M14 (editable entries get a class nothing matches). M03 and M14 edit the same line with different effect.

## Using this as the driver

- **Generation targets:** the bold rows S3, S5, S6, S7, S10, S12, S15, S17 to S22, S24, in that order of cost: S10, S12, S20 and S22 need no new fixture or method; S3, S19, S21 need a page-object method; S15 and S24 need a fixture (S24 built in code).
- **Page-object additions** (put them in a new `FreezeTaskPage`, extending `ScratchEditorPage`, instead of growing `scratch-editor.ts`): `selectSprite(name)` (click `getSpriteSelectorItem`), `editFieldValue(block, value)`, `readExportedCrtConfig()` (read the exported blob inside the page), a locator for the empty repeat of the frozen stack (`ToJ...`).
- **Mutant concerns:** each uncovered leaf is one concern for the mutant generator; the mutants file already has one edit for 13 of them. Leaves D7, D8, D10 to D13 live in the patched dependency or in CSS and have no mutant that compiles through `next build`; their value has to be judged by reading and by the real behavior (a characterization test that passes on today's code).
- **Do not trust for value:** tests for S8 and S9 (redundant protections), and anything that counts the sub-stack of the target block after a prepend (the weak shape above). A generated prepend test must count with `countBlocksInParentStack`.
- **Timing:** drags need the stack in view (`scrollBlockIntoView` is inside `appendNewBlockTo` and `prependNewBlockTo`). The toolbox refresh needed for S17 and S21 runs in a `setTimeout(0)` (`Blocks.tsx:483-486`), so wait on a visible effect, not on a fixed time.
- **Browser limit:** `vm.crtConfig` is not exposed on `window`. Only the export (S3) and the buttons make the config observable.

## Candidate tests written (stage 3)

Superseded: these are the provisional verdicts of the generate stage. The verdict per test is in coverage.md, section Review, and the outcome in its section Record (the S1 test was deleted, the S6 test and `dragStackBelow` now live in `EditBlockFreezing.spec.tsx` and `freezing-helpers.ts`, `SolveFreezingScenarios.spec.tsx` has 5 more tests, candidate defect 3 is quirk Q12).

Files: `SolveBlockFreezing.spec.tsx` (8 tests), `EditBlockFreezing.spec.tsx` (3 tests), helper `freezing-helpers.ts`. All run 10/10 on Desktop and iPad, lint and types clean.

| Scenario | Test | Verdict |
|---|---|---|
| S1, S7 | shows a freeze button on every stack, with the state of the task; forgets the state of a deleted stack and gives a new stack the editable state | keep, provisional |
| S10 | cannot add blocks to a frozen stack (with an editable control) | keep, provisional |
| S12 | cannot prepend to an appendable stack (with an editable control) | keep, provisional |
| S16 | can prepend a block to an editable stack (the existing test of this name cannot fail) | keep, provisional |
| S20 | shows the freeze button to students only on the appendable stack | keep, provisional |
| S17 (control) | lets the student delete a block added to an appendable stack | keep, provisional |
| S18 | cannot delete a block of an editable task stack | hold: docs say editable stacks are free, quirk to confirm (candidate defect 2) |
| S5 | gives the stack the editable state when a block is prepended to a frozen stack | hold: quirk to confirm |
| S21 | keeps frozen and appendable stacks closed after another sprite was selected | hold: **bug**, `test.fail()`. Selecting another sprite and back removes every `frozen-block-*` class (3 and 4 marked blocks become 0 and 0) and blocks connect above both stacks. |
| S17 | lets the student delete a block added to an appendable stack after the toolbox was refreshed | hold: **bug**, `test.fail()`. A language change gives the student's block the appendable class (4 marked blocks become 5), so it cannot be dragged. |

Lesson for tests of this module: do not use `countBlocksInParentStack`. It counts the whole canvas, so loose blocks left by a rejected drop inflate it. A stack took a block when the block is connected: use `isTopOfItsStack` for a prepend and `countBlocksInSubStack` of the top for an insertion. Grab a stack by the outline of its top block, not its centre.

## Repair after the filter run (2026-12-03)

- **'removes the freeze button of a stack that is dragged below another stack' (S6) on iPad was a test problem, not the app.** Probe (temporary spec on both projects, build target, removed afterwards): bounding boxes before and after the drag, and `document.elementFromPoint` at the grab point.
  - Desktop (1280 x 720): toolbox x 61 to 312, workspace up to 782. Top block of the frozen stack x 271 to 490, y 381; grab point (380, 401) is on the block (`path.blocklyPath`). After the drop the frozen top block has the last block of the editable stack as parent and the buttons are `+` and `✍️`.
  - iPad Mini landscape (1024 x 768): toolbox x 61 to 312, workspace up to 598. All stacks are 92 px further left: top block of the frozen stack x 179 to 398, y 405; grab point (288, 425) is on the toolbox (`path.blocklyFlyoutBackground`). Nothing was dragged: every box is unchanged after the mouse up, three buttons stay.
  - `scrollIntoViewIfNeeded` does not help: the block is inside the viewport, only covered by the flyout.
- **Fix:** `dragStackBelow(pwPage, page, stackTop, target)` in `SolveFreezingScenarios.spec.tsx` first calls `page.scrollBlockIntoView(stackTop)` until the left edge of the top block is right of the toolbox (`expect(async () => ...).toPass()`, since one call does not always scroll far enough, see the costume test of the assertions module), and reads the grab and drop points after that. The assertions of the test are unchanged.
- **Layout fact for drags in tests:** on iPad the stacks of the test task whose left edge is below x 312 are partly under the toolbox (editable stack at x 240, frozen stack at x 179). A press by coordinates must check the toolbox edge first; `dragTo(..., { force: true })` with `scrollBlockIntoView` in the page object already does.
- **Result:** `../../filter-report-2026-12-03-block-freezing-repair1.txt`: 7 tests of the file, all 1/1 and 10/10 on Desktop and on iPad Mini landscape, types and lint clean, no hints. No bug or quirk logged.
