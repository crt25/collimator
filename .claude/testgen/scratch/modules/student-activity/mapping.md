# Module 7: student activity tracking of the scratch app

Draft, built by reading the code and the existing tests in `collimator/apps/scratch` (paths below are relative to it). Nothing here was run. The observables in the scenario table are predictions from the code; where the editor (scratch-blocks) decides which events fire, the row says "probe". The generate stage records what the app does and logs the difference.

## 1. Module

**Purpose.** While a student solves a task, the app reports what the student does (block created, moved, deleted, changed; green flag; stop) to the platform as `postStudentAppActivity` requests, each with a snapshot of the project.

### Source files

All 32 files of `src/utilities/scratch-student-activities/` (the record says 31) plus the two call sites.

| File | Lines | What it does |
|---|---|---|
| `student-activity-tracking.ts` | 1-143 | `mapScratchEventTypeToStudentActionType` (create, move, delete, change; everything else `null`), `isFieldChangeEvent` (`type === "change" && element === "field"`), `handleStudentActivityTracking` (switch on the action; `default` throws) |
| `student-create.ts`, `student-move.ts`, `student-delete.ts`, `student-change.ts` | each 20-33 | pipeline of one action: filter, payload, sender |
| `student-intermediate-change.ts` | 1-32 | same pipeline for `intermediateFieldChange`. **Dead**: its case in the dispatcher and its event type in the map are commented out |
| `index.ts` | 1-5 | re-exports the five `track*Activity` functions |
| `log-module.ts` | 1 | log prefix `[Scratch][Student Activity]` |
| `filters/helpers.ts` | 1-17 | `isTrackableStudentAction`: `event.recordUndo && canEditTask == false && !!event.blockId` (the `trackedActions.includes` part is always true) |
| `filters/should-track-create.ts`, `should-track-delete.ts` | | base filter only |
| `filters/should-track-move.ts` | 1-18 | base filter, then `isBlockPartOfLargeStack(block) \|\| wasPartOfLargeStack(event)` |
| `filters/should-track-change.ts` | 1-16 | base filter, then `event.oldValue !== event.newValue` |
| `filters/should-track-intermediate-change.ts` | | dead (see above) |
| `filters/index.ts` | | re-exports |
| `payloads/get-create-payload.ts` | | `{ blockId: event.blockId, blockType: block.type, parentId: block.getParent()?.id ?? null }` |
| `payloads/get-move-payload.ts` | | `{ blockId, blockType, oldParentId: event.oldParentId ?? null, newParentId: block.getParent()?.id ?? null }` (the new parent is read from the block, not from the event) |
| `payloads/get-delete-payload.ts` | | `{ blockId: block.id, blockType: block.type, deletedBlocks }` from the deleted XML |
| `payloads/get-change-payload.ts` | | `{ blockId, blockType, group ?? null, element ?? null, name ?? null, oldValue, newValue }` |
| `payloads/get-intermediate-change-payload.ts`, `payloads/index.ts` | | dead; re-exports |
| `scratch-block/helpers.ts` | 1-78 | `isBlockPartOfLargeStack` (climb to the root with `getParent`, count the root's `getNextBlock` chain, `>= 2`), `wasPartOfLargeStack` (`event.oldParentId != null`), `mapDeletedBlock` (id and type of the XML root, `deletedBlocks` = descendant `block[id][type]` elements, so no shadows and not the root), `hasValidBlockContext` |
| `scratch-block/lifecycle.ts` | 1-128 | `handleBlockLifecycle`. **Not mapped here**: lines 16-111 (block-config button refresh on create, delete, endDrag) are in the block-limits mapping (its S7 and the label scenarios), lines 113-128 (`cleanupDeletedBlockFreezeState`) in the block-freezing mapping (its S7). It sends no activity. |
| `scratch-block/index.ts` | | re-exports |
| `senders/send-create-activity.ts`, `send-move-activity.ts`, `send-delete-activity.ts`, `send-change-activity.ts` | each ~24 | `await sendRequest("postStudentAppActivity", { action, data, solution })`, a rejection is caught and logged with `console.error` |
| `senders/send-green-flag-activity.ts`, `send-stop-all-activity.ts` | each 20 | same with `data: {}` |
| `senders/send-intermediate-change-activity.ts`, `senders/index.ts` | | dead; re-exports |
| `src/containers/customized-scratch-containers/Blocks.tsx` | 210-214, 469, 1104-1222 | call site for block events: `onWorkspaceChange`, `trackActivity`, `scheduleFieldChangeTracking` (debounce of 1000 ms per `blockId:name`), `flushPendingFieldChanges` |
| `src/containers/customized-scratch-containers/Controls.tsx` | 30-72 | call site for green flag and stop, gated by `isStudentSolving` |
| `src/types/scratch-student-activities/*`, `src/types/scratch-workspace.ts` | | types only; `StudentActionType` values are the `action` strings on the wire: `create`, `move`, `delete`, `greenFlag`, `stopAll`, `blockChange`, `intermediateFieldChange` |

### How a block event becomes an activity (`Blocks.tsx:1104-1184`)

1. Events with `element` `stackclick` or `click` are dropped.
2. Any event that is not a field change flushes the pending field changes first (they are sent before this event is handled).
3. `shouldPreventBlocksActions` (block limits, task-block protection). A blocked event is not given to the VM and is **not tracked**.
4. `handleBlockLifecycle` (other modules).
5. The event type is mapped; an unmapped type (`endDrag`, `var_*`, `comment_*`, `block_field_intermediate_change`) ends here.
6. The block is looked up in the workspace. Not found and not a delete: ends here.
7. A field change is scheduled: key `blockId:name`, 1000 ms, a later event for the same key replaces the earlier one (only the last event is sent).
8. `trackActivity`: `solution = new Blob([vm.toJSON()], { type: "application/json" })`, taken **when the activity is sent** (after the VM has processed the event; for a field change, when the timer fires or the flush runs).
9. Filter: `recordUndo` (false for loads, sprite switches, undo and redo), `canEditTask == false` (so `/solve` and `/show`, not `/edit`; `undefined` is not tracked), a `blockId`.

### Surfaces a test can reach

- Route `/solve` (`canEditTask={false}`, `isStudentSolving={true}`), `/edit` (`canEditTask={true}`), `/show?showStage` (`canEditTask={false}`, not solving, blocks not clickable).
- `window.postedMessages`: every request is `{ jsonrpc: "2.0", id, method: "postStudentAppActivity", params: { action, data, solution } }`. `solution` is a `Blob`; it has to be read inside the page (`await blob.text()`), it does not survive `page.evaluate` (see `postedBlobBytes` in `rpc-helpers.ts`). The text is the project json (`targets[i].blocks`), not a zip.
- `sendRequest` only works after a `loadTask` or `loadSubmission` request set the origin (`libraries/iframe-rpc-react/src/useIframeParent.ts:48-61`). Before that it rejects, and the sender logs `[Scratch][Student Activity][senders/send-…] Error sending … activity:` with `console.error`. The console is the only observable of that path.
- A response of the platform is a `MockMessageEvent` with `{ id, method: "postStudentAppActivity", error }` or `result`; an error response rejects the request (`iframe-rpc-api.ts:282-287`), which the sender logs.
- Stage controls: `page.pressGreenFlag()`, `page.pressStopButton()`.
- Block gestures of `ScratchEditorPage`: `createNewStack`, `appendNewBlockToBottomOfStack`, `appendNewBlockTo`, `prependNewBlockTo`, `moveBlock`, `removeBlock`, `copyStack`, `pasteStack`, `dragBlockToSprite`, `getSpriteSelectorItem`.

### Existing tests

| Test | What it pins |
|---|---|
| `Solve.spec.tsx`: "records a stop-all student activity when the stop button is pressed" | a message with method `postStudentAppActivity` and `action: "stopAll"` appears after flag then stop. It does not look at `data` or `solution`. |
| `Solve.spec.tsx`: "resets to the initial state when running" (first assertion) | after a load the posted methods are exactly `loadTask` and `postTaskStarted`, so a load sends no activity |
| `Show.spec.tsx`: "does not record student activities from stage controls" | weak: it loads no task, so the app has no origin and can post nothing whatever the code does (already noted in `bugs.md`, "Redundancy and gaps") |

No existing test looks at a create, move, delete or change activity, at the green flag activity, at a payload or at a solution.

## 2. Scenario table

Fixture unless a row says otherwise: `tasks.testTask` on `/solve` through `TestTaskPage.load`. Its main sprite has an editable stack `DMA4…` (`motion_movesteps`) with `@Z24…` (`motion_turnright`) below it, a frozen stack and an appendable stack ending in `6eyuS…`; allowed blocks: `motion_movesteps` 7, `motion_turnright` 2, `motion_goto` unlimited. "Activity" means a posted `postStudentAppActivity` request. "No activity" always needs a positive anchor first (a later action whose activity does arrive, or a visible result of the gesture), otherwise the test cannot fail.

### Stage controls

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S1 | Green flag while solving is reported | `/solve`, test task, `pressGreenFlag()` | one activity with `action: "greenFlag"`, `data` equal to `{}`, `solution` a Blob of type `application/json` whose text parses to a project with the task's targets | none |
| S2 | Every press of the green flag is reported | press the green flag twice (wait for the first activity in between) | two `greenFlag` activities with different `id`s | none |
| S3 | Stop while solving is reported with an empty payload and a snapshot | press green flag, then stop | one activity `action: "stopAll"`, `data` `{}`, `solution` parses to the project | `Solve.spec`: "records a stop-all student activity…" (action only: partly) |
| S4 | Stop is reported even when nothing runs | fresh load, `pressStopButton()` without a green flag | one `stopAll` activity, no `greenFlag` activity | none |
| S5 | Shift-click on the green flag (turbo mode) is not a run | shift-click the green flag, then a normal stop as anchor | the `stopAll` activity arrives, no `greenFlag` activity and no `postSolutionRun` before it | none |
| S6 | The green flag snapshot is the student's current project | add a `motion_movesteps` to the editable stack, press the green flag | the `solution` of the `greenFlag` activity has one more `motion_movesteps` block in `targets[1].blocks` than the task | none |
| S7 | A teacher's stage controls are not reported | `/edit`, load the test task (sets the origin), green flag, stop, then `getSubmission` or `exportTask` as anchor | the anchor response arrives; no `postStudentAppActivity` at all | none |
| S8 | A viewer's stage controls are not reported | `/show?showStage`, **load the test task**, green flag, stop, then `getHeight` as anchor | no `postStudentAppActivity` | `Show.spec`: "does not record student activities from stage controls" (weak, no task loaded) |

### Block created

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S9 | A new block dropped on the empty canvas is reported as created | `createNewStack("motion_movesteps")` | one activity `action: "create"`, `data` exactly `{ blockId: <data-id of the new block>, blockType: "motion_movesteps", parentId: null }` | none |
| S10 | A lone new block produces no move activity | same as S9, then press stop as anchor | between load and the `stopAll` activity there is the `create` activity and no `move` activity | none |
| S11 | The snapshot of a create contains the new block | same as S9 | the `solution` of the `create` activity has `targets[1].blocks[<blockId>].opcode === "motion_movesteps"` | none |
| S12 | A new block attached to a stack is reported as created, then as moved | `appendNewBlockToBottomOfStack("motion_movesteps", visualTopOfEditableStack)` | a `create` activity (`parentId: null`, because the block is created before it is connected) and after it a `move` activity `{ blockId: <same id>, blockType: "motion_movesteps", oldParentId: null, newParentId: "@Z24?:3gFhIy;D;=NXM*" }` | none |
| S13 | A pasted stack is reported as created | create a stack of two student blocks (`createNewStack` + `appendNewBlockToBottomOfStack`), `copyStack`, `pasteStack` | one more `create` activity whose `blockId` is the new top block (not an id of the copied stack), `blockType` of the top block. Probe: whether a `move` activity follows | none |
| S14 | A creation the block limit rejects is not reported | task with `motion_turnright` at limit (test task: allowed 2, one used): create one `motion_turnright` stack (allowed, reported), copy it and paste (rejected by the limit, see block-limits tests for the paste case) | the block count on the canvas does not grow, and no second `create` activity for `motion_turnright` appears before the anchor (stop) | none |

### Block moved

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S15 | A block pulled out of a stack is reported as moved, with its old parent | drag `editableBlock` (`@Z24…`) away from `DMA4…` onto free canvas (`moveBlock` to the canvas) | a `move` activity `{ blockId: "@Z24?:3gFhIy;D;=NXM*", blockType: "motion_turnright", oldParentId: "DMA4vbfmH7Ag=.YTb639", newParentId: null }`. Probe: how many move activities one drag produces | none |
| S16 | A whole stack of two or more blocks dragged elsewhere is reported as moved without parents | drag `visualTopOfEditableStack` (`DMA4…`, two blocks) to another free place | a `move` activity `{ blockId: "DMA4vbfmH7Ag=.YTb639", blockType: "motion_movesteps", oldParentId: null, newParentId: null }` | none |
| S17 | A lone block dragged elsewhere is not reported | `createNewStack("motion_movesteps")`, drag that block to another free place, stop as anchor | after the `create` activity no `move` activity before `stopAll`; the block's position changed | none |
| S18 | A block moved from one stack into another is reported with both parents | drag `@Z24…` from under `DMA4…` to the bottom of the appendable stack (`6eyuS…`) | a `move` activity for `@Z24…` with `oldParentId: "DMA4vbfmH7Ag=.YTb639"` and `newParentId: "6eyuS~n}^ivm:]/DnM$+"` (if the drag fires two events, the last one has the new parent; record the sequence) | none |
| S19 | A new block inserted between two blocks: the block below it is re-parented | `appendNewBlockTo("motion_movesteps", visualTopOfEditableStack)` (drops between `DMA4…` and `@Z24…`) | `create` and `move` (`newParentId: "DMA4…"`) for the new block. Probe: whether a `move` activity for `@Z24…` (`oldParentId: "DMA4…"`, `newParentId`: the new block) is also posted | none |
| S20 | A block dropped into the C-shape of a lone block | fixture: `changedTask(tasks.testTask, { crt: allow "control_repeat": -1 })`. `createNewStack("control_repeat")`, then drop a new `motion_movesteps` into its body | `create` activities for both blocks. Predicted from the code: **no** `move` activity for the inner block, because the root's next-chain has one block and there is no old parent (suspected defect 3). The test records what is posted. | none |
| S21 | The snapshot of a move shows the new structure | same as S15 | in the `solution` of the `move` activity, block `@Z24…` has `parent: null` and `topLevel: true` | none |

### Block deleted

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S22 | A student's single block dragged to the toolbox is reported as deleted | `createNewStack("motion_movesteps")`, `removeBlock` it | a `delete` activity `{ blockId: <its id>, blockType: "motion_movesteps", deletedBlocks: [] }` (the number shadow is not listed) | none |
| S23 | A deleted stack lists the blocks below the top one | student stack of three (`createNewStack("motion_movesteps")`, append `motion_turnright`, append `motion_movesteps`), drag the top to the toolbox | exactly one `delete` activity; `blockId` and `blockType` of the top block; `deletedBlocks` is the two lower blocks as `{ id, type }`, in stack order | none |
| S24 | The snapshot of a delete no longer has the block | same as S22 | the `solution` of the `delete` activity has no block with that id in any target | none |
| S25 | A reverted deletion of a task block is not reported as deleted | drag the editable task stack (`DMA4…`) to the toolbox (the app puts it back, quirk Q4), stop as anchor | the block is on the canvas again; no `delete` activity before `stopAll`. Probe: move activities of the drag are recorded | none |
| S26 | Deleting a block out of the middle of a stack with the keyboard | student stack of three, select the middle block (mousedown on its path, as `copyStack` does), press `Delete` | Probe. Predicted: a `delete` activity for the middle block with `deletedBlocks: []` (the stack heals), preceded by `move` activities of the unplug and the heal. The stack on the canvas has two blocks. | none |

### Block changed (field edits)

For a field, scratch-blocks names the block that owns the field: the dropdown of `motion_goto` lives on the shadow `motion_goto_menu` (field `TO`), a number on the shadow `math_number` (field `NUM`). So `blockId` and `blockType` of a change are predicted to be the shadow's, not those of the block the student sees (quirk, suspected defect 4).

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S27 | A dropdown choice is reported as a block change | `createNewStack("motion_goto")`, open its dropdown, choose "mouse-pointer" | one activity `action: "blockChange"` with `data.element: "field"`, `data.name: "TO"`, `data.oldValue: "_random_"`, `data.newValue: "_mouse_"`, `data.blockType: "motion_goto_menu"`, `data.blockId` the id of the menu shadow, and a `group` key (string or null) | none |
| S28 | A field change is reported only after about a second | same as S27; read the activities right after the choice, then wait | no `blockChange` activity directly after the choice (checked in the same step as the click); it arrives within the next seconds | none |
| S29 | Typing a number is reported once, not per keystroke | click the number field of the task block `DMA4…` (value 10), type `25` without pauses, press Enter | exactly one `blockChange` activity for field `NUM` of a `math_number` block with `newValue: "25"`. `oldValue` is recorded as found: predicted the text before the last keystroke (`"2"`), not `"10"` (suspected defect 1) | none |
| S30 | Changes of two different fields within a second are both reported | change the number of `DMA4…` and, at once, the number of `@Z24…` | two `blockChange` activities with different `blockId`s, each with its own new value | none |
| S31 | A pending field change is sent at once when another block action follows | change the dropdown of a `motion_goto` block, then immediately `createNewStack("motion_movesteps")` | the `blockChange` activity is in `postedMessages` before the `create` activity of the second block (lower `id`). Only the order is asserted, not the time | none |
| S32 | A field changed and changed back within a second | `motion_goto` dropdown: choose "mouse-pointer", then within the second "random position" | Predicted: one `blockChange` activity with `oldValue: "_mouse_"`, `newValue: "_random_"`, although nothing changed in the end (quirk, suspected defect 2) | none |
| S33 | The snapshot of a change has the new value | same as S27 | in the `solution` of the `blockChange` activity the block `data.blockId` has `fields.TO[0] === "_mouse_"` | none |
| S34 | A field change is still reported when the student switches sprite right after it | change the dropdown, click `Sprite2` in the sprite pane within the second | the `blockChange` activity arrives (after about a second), with the same payload as S27 | none |

### Not reported

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S35 | Loading a task sends no activity | `/solve`, load the test task | posted methods are exactly `loadTask` and `postTaskStarted` | `Solve.spec`: "resets to the initial state when running" (first assertion) |
| S36 | Switching sprites sends no activity, and tracking goes on once per action afterwards | select `Sprite2`, select `Sprite1` again, then `createNewStack("motion_movesteps")` | no activity from the switches; exactly one `create` activity for the new block (not two: the listener is re-attached, not added) | none |
| S37 | A block created on another sprite is reported with that sprite's snapshot | select `Sprite2`, `createNewStack("motion_movesteps")` | one `create` activity; its `solution` has the block in `targets[2].blocks` and not in `targets[1].blocks` | none |
| S38 | Undo of a student's action is not reported | `createNewStack("motion_movesteps")`, press `ControlOrMeta+Z` on the workspace, stop as anchor | the block is gone from the canvas; between the `create` and the `stopAll` activity there is no other activity (no `delete`) (suspected defect 5) | none |
| S39 | Clicking a script to run it is not reported | click the editable task stack once (no drag), stop as anchor | no activity before `stopAll` | none |
| S40 | A workspace comment is not reported | right-click the free canvas, "Add Comment", stop as anchor | a comment appears; no activity before `stopAll` | none |
| S41 | A comment added to a block | right-click a student block, "Add Comment" | Probe. Predicted: scratch-blocks fires a `change` event with `element: "comment"`, which is not a field change, so a `blockChange` activity is posted at once with `element: "comment"` and `name: null`; or only `comment_*` events fire and nothing is posted. The test records which. | none |
| S42 | A teacher's block edits are not reported | `/edit`, load the test task, `createNewStack`, change a number field, `removeBlock`, wait over a second (anchor: an `exportTask` request sent after an in-page wait on the block count), | no `postStudentAppActivity` | none |
| S43 | Tracking continues after the language changes | `setLocale` to another language, then `createNewStack("motion_movesteps")` | exactly one `create` activity | none |

### Sending

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S44 | Every activity is its own request | S12 (create + move) and a stop | the three requests have `jsonrpc: "2.0"`, method `postStudentAppActivity`, `params` with exactly the keys `action`, `data`, `solution`, and three different, increasing `id`s | none |
| S45 | A block action before any task was loaded cannot be sent and does not break the editor | `/solve`, no `loadTask`; collect console messages; `createNewStack` of a toolbox block of the default project | nothing in `postedMessages`; a console error starting with `[Scratch][Student Activity][senders/send-create-activity] Error sending create activity:`; the new block is on the canvas | none |
| S46 | The green flag before any task was loaded cannot be sent and the project still runs | `/solve`, no `loadTask`, `pressGreenFlag()` | a console error `[Scratch][Student Activity][senders/send-green-flag-activity] Error sending green flag activity:`; nothing posted; the stop button becomes active (project running) or, if nothing runs in the default project, the page shows no error overlay | none |
| S47 | An activity the platform answers with an error is logged and the next one is still sent | `createNewStack`, read the `id` of the `create` request, dispatch a `MockMessageEvent` `{ id, method: "postStudentAppActivity", error: "nope" }`, then press stop | a console error `…[senders/send-create-activity] Error sending create activity:`; the `stopAll` activity is posted afterwards | none |

## 3. Fault tree

Top event: **the platform gets a wrong record of what the student did** (an action is missing, an action that never happened is recorded, or an action is recorded with wrong content).

"Covered by" is from reading the existing tests; `S…` in brackets is the scenario that would cover the leaf once its test exists.

### A. A student action is not reported

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| A1 | an event type is missing from the map (create, move, delete or change) | `student-activity-tracking.ts:16-34` | uncovered (S9, S15, S22, S27) |
| A2 | the dispatcher routes an action to no pipeline or the wrong one | `student-activity-tracking.ts:51-122` | uncovered (S9, S15, S22, S27) |
| A3 | the base filter rejects student events (`recordUndo` negated, `canEditTask == false` turned into `== true` or `=== undefined`) | `filters/helpers.ts:13-17` | uncovered (S9) |
| A4 | the move filter needs both conditions (`&&` for `\|\|`), or the stack size bound is 3 | `filters/should-track-move.ts:17`, `scratch-block/helpers.ts:6,35` | uncovered (S12, S15, S16) |
| A5 | `wasPartOfLargeStack` is false for a block that had a parent | `scratch-block/helpers.ts:38-40` | uncovered (S15) |
| A6 | the change filter drops a real change (`===` for `!==`) | `filters/should-track-change.ts:15` | uncovered (S27) |
| A7 | a pipeline computes the payload and does not send it | `student-*.ts`, last line | uncovered (S9, S15, S22, S27) |
| A8 | a field change is scheduled and never sent (timer not set, or flush drops it) | `Blocks.tsx:1197-1204` | uncovered (S27) |
| A9 | the pending changes are cleared without being sent when another event arrives | `Blocks.tsx:1207-1222` | uncovered (S31, S34) |
| A10 | two fields share one debounce key (key without `name` or without `blockId`), so one change replaces the other | `Blocks.tsx:1190` | uncovered (S30) |
| A11 | the block lookup returns early for a delete (the `!== Delete` exception removed) | `Blocks.tsx:1154-1158` | uncovered (S22) |
| A12 | the green flag or the stop handler does not call its sender, or the `isStudentSolving` gate is inverted | `Controls.tsx:40-48, 60-67` | stop: `Solve.spec` "records a stop-all…"; green flag: uncovered (S1) |
| A13 | tracking stops after a sprite switch, a language change or a second load (listener not re-attached) | `Blocks.tsx:612-618` | uncovered (S36, S43) |

### B. Something that is not a student action is reported

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| B1 | programmatic events are tracked (the `recordUndo` condition removed): loads, sprite switches, undo | `filters/helpers.ts:15` | load: `Solve.spec` "resets to the initial state when running"; sprite switch and undo: uncovered (S36, S38) |
| B2 | teacher edits are tracked (the `canEditTask` condition removed) | `filters/helpers.ts:16` | uncovered (S42) |
| B3 | teacher or viewer stage controls are reported (the `isStudentSolving` gate removed) | `Controls.tsx:40, 60` | uncovered (S7, S8; the `Show.spec` test cannot fail) |
| B4 | an event the limits or the task-block protection blocked is tracked (the `isBlocked` return removed) | `Blocks.tsx:1141-1143` | uncovered (S14, S25) |
| B5 | every move is tracked, also of a lone block (move filter always true) | `filters/should-track-move.ts:17` | uncovered (S10, S17) |
| B6 | click and stackclick events are tracked (the first guard removed) | `Blocks.tsx:1105-1112` | uncovered (S39) |
| B7 | the listener is attached twice, every action is reported twice | `Blocks.tsx:612-618` | uncovered (S36) |
| B8 | shift-click on the green flag is reported as a run | `Controls.tsx:33-35` | uncovered (S5) |
| B9 | every keystroke of a field edit is reported (no debounce, or the earlier timer is not cleared) | `Blocks.tsx:1160-1163, 1193-1195` | uncovered (S29) |

### C. An action is reported with wrong content

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| C1 | wrong `action` string in a sender (for example `move` sent as `create`) or wrong method name | `senders/send-*.ts` | `stopAll`: `Solve.spec`; others uncovered (S1, S9, S15, S22, S27) |
| C2 | create payload: `blockId`, `blockType` or `parentId` wrong (parent id for a top-level block, type of the parent) | `payloads/get-create-payload.ts:19-23` | uncovered (S9) |
| C3 | move payload: old and new parent swapped, or the new parent taken from the wrong place | `payloads/get-move-payload.ts:17-25` | uncovered (S15, S18) |
| C4 | delete payload: id or type of the wrong element; `deletedBlocks` includes the root, includes shadows, or is empty for a stack | `scratch-block/helpers.ts:46-73`, `payloads/get-delete-payload.ts:17-21` | uncovered (S22, S23) |
| C5 | change payload: `oldValue` and `newValue` swapped, `name` or `element` dropped | `payloads/get-change-payload.ts:15-23` | uncovered (S27) |
| C6 | `data` of the green flag or stop activity is not `{}` | `senders/send-green-flag-activity.ts:14`, `send-stop-all-activity.ts:14` | uncovered (S1, S3) |
| C7 | the snapshot is missing, stale (taken before the VM handled the event) or of the wrong type | `Blocks.tsx:1173-1174`, order of `vm.blockListener` (1126) and `trackActivity` (1165); `Controls.tsx:41-43, 61-63` | uncovered (S6, S11, S21, S24, S33) |
| C8 | the debounced change sends the first event of the window, not the last | `Blocks.tsx:1197-1204` | uncovered (S29) |
| C9 | a flushed change is sent after the event that flushed it (wrong order) | `Blocks.tsx:1114-1116` | uncovered (S31) |

### D. Sending fails badly

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| D1 | a sender does not catch the rejection (unhandled rejection, or an exception in the workspace listener) | `senders/send-*.ts`, `catch` | uncovered (S45, S46, S47) |
| D2 | a failed activity stops later activities | `senders/send-*.ts`; `Blocks.tsx:1213-1220` | uncovered (S47) |
| D3 | two activities share a request id | `iframe-rpc-api.ts:197-200` (library, outside the module) | uncovered (S44) |

### X. Not reachable from any surface (no scenario; a mutant here is equivalent for the tests)

| Leaf | Fault | Code | Why unreachable |
|---|---|---|---|
| X1 | anything in the intermediate-change pipeline | `student-intermediate-change.ts`, `filters/should-track-intermediate-change.ts`, `payloads/get-intermediate-change-payload.ts`, `senders/send-intermediate-change-activity.ts` | not called: map entry and dispatcher case are commented out, and scratch-editor 11.6.0 does not fire the event |
| X2 | the `default` branch of the dispatcher throws | `student-activity-tracking.ts:140-141` | `Blocks.tsx` only passes the four mapped actions |
| X3 | the `!block` returns of create, move and change in the dispatcher | `student-activity-tracking.ts:77-79, 93-95, 109-111` | `Blocks.tsx:1154` returns first |
| X4 | `!event.oldXml`, and `!block` after `mapDeletedBlock` | `student-activity-tracking.ts:53-63` | a delete event always has `oldXml`; `mapDeletedBlock` never returns `null` (it throws) |
| X5 | `if (!data)` in create, move, delete pipelines; `MissingAttributeError` in the payloads | `student-*.ts`, `payloads/*.ts` | payload functions never return `null`; the filter already requires a `blockId` |
| X6 | `trackedActions.includes(action)` | `filters/helpers.ts:13` | always true |
| X7 | `oldValue === newValue` in the change filter | `filters/should-track-change.ts:15` | scratch-blocks fires a change only when the value differs (to be confirmed by S32: if a no-op event exists, move this leaf to A6) |
| X8 | the flush at unmount | `Blocks.tsx:469` | the blocks component is not unmounted in `/solve` (no costume or sound tab); a page unload does not run it |
| X9 | `canEditTask` undefined | `filters/helpers.ts:16` | the three pages always pass a boolean |

Leaves: 34 reachable (A1-A13, B1-B9, C1-C9, D1-D3), of which 2 are covered and 2 partly covered by existing tests (A12 stop, C1 `stopAll`, B1 load), and 9 unreachable (X1-X9).

## 4. Suspected defects

Suspicions from reading; none was run.

1. **A typed value is reported with the wrong old value.** The debounce keeps only the last `change` event of a field. scratch-blocks fires one per keystroke, so the activity of typing `25` over `10` carries `oldValue: "2"`, not `"10"`. The platform cannot tell what the value was before the edit. (S29)
2. **A change that was taken back is reported as a change.** A to B to A within the second sends old B, new A; and A to B, pause, B to A sends two activities, which is right. The filter compares old and new of the last event only. (S32)
3. **A block put inside a lone block is not reported as moved.** "Large stack" counts the next-chain of the root only. A block dropped into the C-shape or into an input of a single block has a parent but its root's chain has one block, and it had no old parent, so the move filter says no. The platform sees the creation with `parentId: null` and never learns where the block went. (S20)
4. **A field change names the shadow block.** `blockId` and `blockType` are those of `math_number` or of the `…_menu` shadow, not of the block the student edited. Whether the platform resolves this through the snapshot is not visible here. May be intended: quirk. (S27, S29)
5. **Undo and redo are invisible.** Their events have `recordUndo: false`, so nothing is sent, while the solution of the next activity already has the undone state. The activity log does not add up to the snapshot. (S38)
6. **Non-field `change` events are sent undebounced as block changes** (`element` `comment`, `mutation`, `collapsed`, …). Whether a student can cause one in `/solve` is open. (S41)
7. **Two different gates.** Block events are tracked when `canEditTask == false` (true on `/show` as well), stage controls when `isStudentSolving`. On `/show` the blocks cannot be clicked (CSS), so no test can show a difference today; a keyboard path into the workspace on `/show` would post activities for a viewer.
8. **`mapDeletedBlock` throws inside the workspace change listener** when the XML has no id or type, although its type says it returns `null` and the caller checks for `null`. Not reachable with real events.
9. **`postSolutionRun` is not caught** in `Controls.tsx:46`: before a load the green flag leaves an unhandled rejection, next to the caught one of the activity. It belongs to module 4; S46 will see it in the console or as a page error.
10. **Every activity leaves a pending request** in the RPC layer until the platform answers (`iframe-rpc-api.ts:204`). Not observable in the tests.
11. `StudentDeleteActivity.deletedBlocks` is typed nullable and is never `null`; the `Delete` case shadows the `block` parameter. Cosmetic.

## 5. Needs

- **Helper `postedActivities(pwPage)`** (new file, for example `src/__tests__/activity-helpers.ts`): reads `window.postedMessages` inside the page and returns, in order, `{ id, action, data, solution }` for every `postStudentAppActivity`, with `solution` already parsed (`JSON.parse(await params.solution.text())`), plus `solutionType` (`params.solution.type`). A Blob cannot be returned from `page.evaluate`.
- **Helper `waitForActivity(pwPage, action, count = 1)`**: `waitForFunction` on the number of activities with that action. Every "no activity" test first waits for its anchor activity with this.
- **Console collector**: `pwPage.on("console", …)` registered before the action, for S45 to S47 (text starts with `[Scratch][Student Activity]`).
- **Page-object methods** (a new page object for these tests, or additions in a new file, not in tracked ones): choose an entry of a block's dropdown (click the field, then the entry in `.blocklyDropDownDiv`), type into a number field (click the field text, type into `.blocklyHtmlInput`, Enter), select a block and press `Delete`, open the context menu of a block or of the canvas and click an entry, undo on the workspace, select a sprite (`getSpriteSelectorItem(name).click()`).
- **Fixture for S20**: `changedTask(tasks.testTask, { crt: (crt) => { crt.allowedBlocks.control_repeat = -1; } })` (`tasks/task-builders.ts`). No new directory needed.
- **Edit and show pages**: `page-objects/edit-task.ts` and `RpcPage.attach` with `sendTask` (`rpc-helpers.ts`) for S7, S8, S42.
- **Timing**: the debounce is 1000 ms. Tests wait on the activity (`waitForActivity`), not on time. S28 is the only test that looks at "not yet": it reads the activities in the same `evaluate` call chain directly after the click.
- Spec files proposed: `SolveStudentActivity.spec.tsx` (S1-S6, S9-S41, S43-S47), `EditStudentActivity.spec.tsx` (S7, S42), `ShowStudentActivity.spec.tsx` (S8). S35 is already pinned by the existing test; the generate stage decides whether a row needs more than a pointer to it.
- Mutant ideas noted while mapping: `mutant-ideas.json` in this folder.
