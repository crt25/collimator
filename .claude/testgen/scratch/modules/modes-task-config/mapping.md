# Module 5: modes and task config of the scratch app

## Contents

- Conventions (pointer)
- Source of the module
- Abstract model: mode by control table, form fields and what they write, defaults, validation, when changes apply, what persists
- Refinement mapping table (scenarios S1 to S27) and the weak existing tests
- Candidate defects found by reading
- Entity consistency
- Fault tree (35 leaves, estimated coverage)
- What cannot be observed from Playwright
- Mutants file
- Using this as the driver

Draft, built by reading code and test bodies in `collimator/apps/scratch` (paths below are relative to it). Nothing here was run: leaf coverage and the candidate defects come from reading, and have to be checked with characterization tests and mutants. Block limits (module 2), freezing (module 3), the RPC layer (module 4) and student activity tracking (module 7) are out of scope, except where a mode flag or the task config form feeds them.

## Conventions

See [conventions-collimator-scratch.md](conventions-collimator-scratch.md). Known smells in this module's own tests (unawaited `expect`) are listed under "Weak existing tests"; do not copy them.

## Source of the module

Docs: `docs/scratch/scratch.md`, "Edit and solve mode" (lines 62-74) and "ClassMosaic config" (76-78). The docs list four hidden features for solve mode and the two tab flags. They do **not** mention: the task config button, the stage selector replacement, the sprite info lock, `enableStageInteractions`, the maximum execution time, the show routes, or that assertions are switched on automatically outside edit.

| File | Lines | Part of this module |
|---|---|---|
| `src/pages/edit.tsx` | 11-19 | flags: `canEditTask` true, code tab, stage, costumes tab, sounds tab all true |
| `src/pages/solve.tsx` | 10-19 | `canEditTask` false, `isStudentSolving` true, code tab, stage, costumes and sounds tabs false |
| `src/pages/show.tsx` | 12-23 | `showStage = router.query.showStage !== undefined`; `cannotInteractWithBlocks`, `canEditTask` false, `isStandaloneCodeEnabled`, costumes and sounds tabs false, `isStageEnabled={showStage}`. No `isCodeTabEnabled`, no `isStudentSolving`. |
| `src/containers/customized-scratch-containers/Gui.tsx` | 91-130, 234-245 | forwards the flags (`ExternalProps` picks them), merges `crtConfig` from `useCrtConfig` |
| `src/components/customized-scratch-components/gui/Gui.tsx` | 191-219 (assertions auto-enable), 221-233 (wrapper classes), 301-345 (tabs), 346-401 (code tab, add-extension button 377-396), 402-430 (standalone code), 431-442 (costume and sound panels), 449-481 (stage, `isStageInteractive` 464-466, target pane gates 469-478) |
| `src/components/customized-scratch-components/stage-wrapper/StageWrapper.tsx` | 101-217 | controls in both headers (114, 141), `AssertionsState` and the task config button only outside full screen (145-157), stage canvas `nonInteractive` class (203-209), `TaskConfig` mounted in **every** mode (213-217) with `isShown={showTaskConfig && canEditTask}` |
| `src/components/customized-scratch-components/stage-wrapper/stage-wrapper.css` | 5-7 | `.non-interactive { pointer-events: none }` (CSS module class) |
| `src/components/customized-scratch-components/target-pane/TargetPane.tsx` | 129-152, 156-186 | full `StageSelector` when `isStageSelectorVisible`, else `MinimalStageSelector`; gates passed to `SpriteSelectorComponent` |
| `src/components/customized-scratch-components/sprite-selector/SpriteSelector.tsx` | 155-159, 175-210 | sprite info wrapped in `WithoutInteraction` when disabled; add-sprite action menu only if `isAddNewSpriteButtonVisible` |
| `src/components/customized-scratch-components/sprite-selector/SpriteList.tsx` | 130-136 | delete, duplicate, export handlers set to `null` when the gate is false |
| `src/components/WithoutInteraction.tsx`, `src/components/MinimalStageSelector.tsx` | all | the non-edit variants |
| `src/index.global.css` | 99-125 | global `.non-interactive` (pointer-events none, overlay) used by `WithoutInteraction` and block config |
| `src/components/TaskConfig.tsx` | 1-319 | the form |
| `src/components/modal/Modal.tsx` | 1-24 | only a close button (no Escape, no backdrop click); the close button is `onCancel` |
| `src/hooks/useCrtConfig.ts` | 6-25 | `crtConfig` for the Gui, refreshed only on `CRT_CONFIG_CHANGED` |
| `src/hooks/useAssertionsEnabled.ts` | 1-28 | enabled flag only (module 1 owns the rest) |
| `src/vm/default-crt-config.ts` | 4-9 | defaults |
| `src/vm/load-crt-project.ts` | 127-145, 166-177 | `loadCrtConfig`: shallow merge with default; emits `CRT_CONFIG_CHANGED` only after a successful read |
| `src/vm/save-crt-project.ts` | 15 | `crt.json` written with `JSON.stringify(vm.crtConfig)` |
| `src/blocks/make-toolbox-xml.ts` | 94-106 | the two shared constants behind the two buttons |
| `src/hooks/useEmbeddedScratch.ts` | 159, 205 | the only consumer of `maximumExecutionTimeInMs` (`getSubmission`) |
| `src/containers/customized-scratch-containers/Controls.tsx` | 20-83 | green flag and stop; reports only when `isStudentSolving` (module 7 owns the reporting) |
| `src/containers/customized-scratch-containers/Blocks.tsx` | 295, 754 | `canEditTask ? null : crtConfig.allowedBlocks`: edit shows all blocks, solve filters (module 2 owns the filtering) |

`src/containers/customized-scratch-containers/TargetPane.tsx` has no mode-dependent code (only `spriteLibraryVisible` at 402). `AppStateHOC.tsx`, `HashParserHOC.tsx`, `_app.tsx` have none either.

## Abstract model

**State**: the route (fixed flags), `vm.crtConfig` (`allowedBlocks`, `freezeStateByBlockId`, `maximumExecutionTimeInMs`, `enableStageInteractions`), the form state (React state, copies of config values), the snapshot taken when the form opens, the assertions flag.

**Events**: load a task (`CRT_CONFIG_CHANGED`), open the form, click a button, tick a checkbox, type a number, Save, close (X), `ENABLE_ASSERTIONS` or `DISABLE_ASSERTIONS`.

**Outputs**: which controls exist, which are interactive, the config in memory and in the exported `crt.json`, assertions on or off, the timeout used by `getSubmission`.

### Mode by control (derived from the code, not observed)

"yes" shown and usable, "no" not rendered, "locked" rendered but `pointer-events: none`.

| Control | /edit | /solve | /show?showStage | /show (code only) | Source |
|---|---|---|---|---|---|
| Code tab (flyout toolbox, config buttons) | yes | yes | no (standalone workspace, no flyout, `showFlyout={false}`) | no (same) | `Gui.tsx` (components) 301, 346, 402-430 |
| Costumes or Backdrops tab | yes | no | no | no | 311, `isCostumesTabEnabled` |
| Sounds tab | yes | no | no | no | 332 |
| Add-extension button | yes | no | no (it sits in the code tab panel, which show has none of) | no | 377 |
| Stage, controls (green flag, stop), stage size and full-screen buttons | yes | yes | yes | no | 449, `StageWrapper.tsx` |
| Assertion state button | only when assertions on | yes (auto) | yes (auto) | n/a | `StageWrapper.tsx:145`, `Gui.tsx:191-219` |
| Task config button | yes | no | no | n/a | `StageWrapper.tsx:146` |
| Task config form (`TaskConfig` is mounted, `isShown` false) | usable | never shown | never shown | n/a | `StageWrapper.tsx:215` |
| Stage canvas | interactive | locked unless `crtConfig.enableStageInteractions` | same as solve | n/a | `Gui.tsx:464-466`, `StageWrapper.tsx:203-209` |
| Stage selector | full `StageSelector` | `MinimalStageSelector`, still clickable | same as solve | n/a (`stage-selector` testid absent) | `TargetPane.tsx:132-152` |
| Sprite list | yes | yes | yes | n/a | |
| Sprite info (name, x, y, size, direction, visible) | editable | locked (`WithoutInteraction`) | locked | n/a | `SpriteSelector.tsx:155-159` |
| Add sprite, upload, paint, surprise | yes | no | no | n/a | `SpriteSelector.tsx:175` |
| Delete, duplicate, export sprite | yes | no | no | n/a | `SpriteList.tsx:130-136` |
| Blocks can be moved | yes | yes (frozen ones not, module 3) | no, whole canvas `pointer-events: none` | no (same) | `gui.css:19-21`, `Gui.tsx:228` |
| Toolbox shows blocks the config disallows | all blocks, with config buttons | only allowed | no flyout | no flyout | `Blocks.tsx:754` |
| Block duplicate in context menu | enabled | disabled | disabled | disabled | `scratch-blocks-overrides.ts:29` |
| Assertions switched on by the app | no (teacher ticks the box) | yes, cleanup emits `DISABLE_ASSERTIONS` | yes (same effect) | yes, but nothing visible | `Gui.tsx:191-219` |
| Reports runs and activity to the platform | no | yes (`isStudentSolving`) | no | no | `Controls.tsx:40,60`, `useEmbeddedScratch.ts:269` |
| Min width of the wrapper | | | yes (`isStageEnabled`) | no | `Gui.tsx:224` |

Two things the table shows: `show` with a stage is the same as solve for the target pane and the stage lock, and the stage can only be made interactive in solve and show by the **crt.json** flag, which the teacher sets in edit through the form, where the stage is always interactive and so the flag has no visible effect.

### Task config form: fields, what they write, when

| Field (testid) | Initial value | Writes | When | Cancel |
|---|---|---|---|---|
| "Allow all standard blocks" button (`allow-all-standard-blocks-button`) | | `config.allowedBlocks = allowAllStandardBlocks` (the module-level constant itself, not a copy; every standard opcode -1, `variables: true`, `customBlocks: true`), sets both checkboxes true | immediately, then dispatches `UpdateBlockToolboxEvent` (`TaskConfig.tsx:90-101`) | restored from snapshot |
| "Disallow all blocks" button (`allow-no-blocks-button`) | | `config.allowedBlocks = allowNoBlocks` (module-level `{}`), sets both checkboxes false | immediately, toolbox event (126-133) | restored |
| "Allow variable blocks" checkbox | `allowedBlocks.variables ?? false` (effect 103-124) | `allowedBlocks.variables` | immediately on change, **no** toolbox event (232-239) | restored |
| "Allow 'My Blocks' custom procedures" checkbox | `allowedBlocks.customBlocks ?? false` | `allowedBlocks.customBlocks` | immediately, no toolbox event (247-254) | restored |
| "Enable students to interact with the stage" checkbox | `enableStageInteractions ?? false` | `enableStageInteractions` | immediately, no toolbox event (262-269) | restored |
| "Enable assertions simulating a student" checkbox (`enable-assertions-checkbox`) | the assertions flag at the moment the form opens (165-172) | nothing in the config; emits `ENABLE_ASSERTIONS` or `DISABLE_ASSERTIONS` | on Save, and **only if the assertions extension is loaded** (146-150) | nothing to undo |
| "Maximum execution time in seconds" (`maximum-execution-time-input`, `type=number min=0 max=120`) | `(maximumExecutionTimeInMs ?? 30000) / 1000`, set by the effect when the config value changes, **not** when the form opens | `config.maximumExecutionTimeInMs = parseInt((s * 1000).toString())` | on Save only (141-143) | the typed value stays in the React state |
| Save (`task-config-form-submit-button`, `value="Save"`) | | the time, assertions event, toolbox event, closes the form | | |
| Close (X, `Modal.tsx:16`) | | `onCancel`: `allowedBlocks` and `enableStageInteractions` back to the snapshot (`{...allowedBlocks}` copy taken on open, 173-178), toolbox event, closes | | |

The last two fields are rendered only `isAssertionsExtensionEnabled` (272-307), which is read each time the form opens (167-169). In edit the extension is loaded at start by `CrtHoc.tsx:70` but a project load resets extensions, so the fields exist after loading a task whose project contains assertion blocks, or after loading the extension by hand.

**Defaults** (`default-crt-config.ts`): `allowedBlocks {}`, `freezeStateByBlockId {}`, `maximumExecutionTimeInMs 30000`, `enableStageInteractions false`. A loaded `crt.json` is merged shallowly (`load-crt-project.ts:143`).

**Validation**: none in code. Only the HTML attributes: `min 0`, `max 120`, default `step 1` (so a fraction such as 1.5 and a value above 120 are refused by the browser and the form stays open; an empty field or `0` are accepted). `parseFloat("")` is `NaN`.

**What persists**: only `vm.crtConfig`, in memory, until the task is exported or submitted (`saveCrtProject`, `JSON.stringify`). A page reload loses everything not exported. The assertions on/off flag is never written to the config (it is runtime state; students always get it on). `maximumExecutionTimeInMs` is used only by `getSubmission` (`useEmbeddedScratch.ts:159, 205`), not by the green flag. `CRT_CONFIG_CHANGED` is emitted only by a task load; the form never emits it (the code has a TODO, `TaskConfig.tsx:48`), so the Gui's `crtConfig` prop is the object of the last load.

Transition sketch for the form:

```
closed --open (edit only)--> open (snapshot of allowedBlocks and enableStageInteractions; assertions box := flag)
open --all/none button--> config.allowedBlocks := shared constant, boxes := true/false, toolbox refresh
open --tick box--> config key written now
open --type time--> React state only
open --Save--> config time := s*1000, ENABLE/DISABLE (if extension), toolbox refresh, closed
open --X--> config restored from snapshot (blocks, stage flag), toolbox refresh, closed; typed time stays in state
```

## Refinement mapping table

"Today" is the concrete Playwright setup. "New fixture" and "new PO" mark what is missing. Bold rows are the first generation targets. Existing tests are named by title.

| # | Abstract scenario | Today (concrete setup) | Expected result | Why | Existing |
|---|---|---|---|---|---|
| S1 | Edit shows the add-extension button | `/edit`, click `add-extension-button`, load the assertions extension | the extension blocks appear once | `Gui.tsx:377` | `can load assertions extension`, `can load assertion extension twice` (Edit) |
| S2 | **Solve and show have no add-extension button** | `/solve` with `TestTaskPage.load`, count `add-extension-button` | 0 | gate at `Gui.tsx:377` | none. `addExtensionButton` lives on `EditTaskPage`; new PO getter on `ScratchEditorPage`. Show has no code tab, so 0 is trivial there. |
| S3 | Task config button only in edit | `/edit` open it; `/solve` count the button | edit: form opens; solve: 0 | `StageWrapper.tsx:146` | edit: `can use button to allow the usage of all blocks`, `can use button to allow the usage of no blocks`; solve: `cannot open task config` (the first expect is awaited, the second is not). **Show with stage is not checked**: new test on `/show?showStage`. |
| S4 | **Tabs per mode** | `/edit`, `/solve`, `/show?showStage`: read `role=tab` names | edit: Code, Costumes (Backdrops when the stage is selected), Sounds; solve: Code only; show: none | route flags, `Gui.tsx:301-344` | none. New PO getter `tabs`. |
| S5 | **Target pane controls per mode** | edit and solve: count the add-sprite button, open the sprite context menu and the selected item buttons | edit: add, delete, duplicate, export; solve and show: none | `Gui.tsx:469-478` | none. New PO getters; selectors (`[class*="action-menu"]`, `[class*="sprite-selector-item"]` delete button) to confirm in the browser. Needs two sprites (`test-task` has Sprite1, Sprite2). |
| S6 | **Sprite info locked outside edit** | edit: fill the sprite x input and read the sprite; solve: same input has the `non-interactive` ancestor | edit changes x, solve cannot (`toHaveCSS("pointer-events","none")`) | `SpriteSelector.tsx:155-159` | none. New PO getter for the sprite info input. |
| S7 | Stage selector in solve and show | click `stage-selector`, then check the toolbox has no motion blocks | the stage target is selected, motion blocks disappear | `TargetPane.tsx:144-151` | `can select the stage` (Solve and Show). **Both have an unawaited `expect`**, so they only prove that the element can be clicked. |
| S8 | **Stage interactivity by mode** | `/edit` and `/solve`: read the class and `pointer-events` of the stage canvas wrapper | edit: interactive; solve with the default config: `none` | `Gui.tsx:464`, `StageWrapper.tsx:203-209` | none. New PO getter, selector `[class*="stage-canvas-wrapper"]` to confirm. |
| S9 | **Stage interactive in solve when the task allows** | `/solve` with a task whose `crt.json` has `enableStageInteractions: true` | wrapper not locked | `Gui.tsx:465` | none. New fixture: `test-task` with the config patched, built in code like `invalid-tasks.ts` (note: that file's local `defaultCrtConfig` already has the flag true, but those tasks fail to load). |
| S10 | Show: stage only with the `showStage` parameter | `/show?showStage` and `/show`: count `stage-selector`, green flag | with: both present; without: both absent | `show.tsx:12,21` | with: `can select the stage`, `can toggle fullscreen`, `does not record student activities from stage controls` (Show); without: `does not show stage` (ShowOnlyCode, **unawaited**, cannot fail) |
| S11 | **Show: blocks cannot be moved, with and without stage** | drag a block on `/show?showStage` and on `/show`, compare the block position (`boundingBox`) | unchanged | `gui.css:19-21` | `cannot move blocks` (ShowOnlyCode only). Its assertion compares two `evaluate` results of a DOM element, which I expect to be `{}` each, so it cannot fail; see Weak existing tests. |
| S12 | Full screen in every mode | click the full-screen button, then the exit button | the header switches; no task config button, no assertion state in full screen | `StageWrapper.tsx:108-136` | `can toggle fullscreen` (Solve, Show): the clicks need the buttons, the `toHaveCount` lines are unawaited |
| S13 | **Assertions switched on automatically outside edit** | `/show?showStage` with `AssertionTaskPage` content: read `assertion-state` | visible without any click (as in solve) | `Gui.tsx:194-202` | solve: `reports the correct numbers of assertions when failing` (module 1); edit stays off: `does not reset to the initial state when running`; show: none |
| S14 | Edit toolbox shows blocks the config disallows, solve hides them | edit: `turnLeft` (limit 0) in the toolbox; solve: no config button | edit has it, solve not | `Blocks.tsx:754` | `lets the editor use a block that students may not use` (EditBlockLimits), `loads the allowed blocks correctly` (Solve). Module 2 owns the detail. |
| S15 | Allow all blocks button | `EditTaskPage`, open form, click, Save | every standard label `∞`, form closed | `TaskConfig.tsx:90-101` | `can use button to allow the usage of all blocks` (labels of two blocks; the two checkboxes are not read) |
| S16 | Disallow all blocks button | set `movesteps` to 5, open form, click, Save | all labels `0` | `TaskConfig.tsx:126-133` | `can use button to allow the usage of no blocks` (labels only) |
| S17 | **Buttons set the checkboxes; checkboxes write their own key** | open form, click "allow all", read both boxes; untick "variable blocks", Save, reopen; read the config buttons of a `data_` or `procedures_` block (`∞` or `0`) | boxes checked after allow-all, unchecked after disallow; unticking variables gives `0` on the variables block label | `TaskConfig.tsx:97-98, 128-129, 237, 252`; labels from `block-config.ts:36,39` | none. New PO: `variablesCheckbox`, `customBlocksCheckbox`, `stageInteractionsCheckbox` (no testids today, add by label text). Needs a locator for a data block config button. |
| S18 | **Shared constants of the two buttons** | allow all, untick "variable blocks", Disallow all, Allow all again, read the box and the label | box and label agree (both on, `∞`) | `config.allowedBlocks = allowAllStandardBlocks` hands out the constant, the checkbox then mutates it (`TaskConfig.tsx:94, 237`) | none (candidate defect D1). Same idea for: Disallow all, set `movesteps` to 5 in the block config, Disallow all again: label should be 0 (`BlockConfig.tsx:86`). |
| S19 | **Stage-interaction checkbox writes the flag and exports it** | open form, tick the box, Save, export the task, read `crt.json` | `enableStageInteractions: true` in the export | `TaskConfig.tsx:262-269`, `save-crt-project.ts:15` | none. New PO `readExportedCrtConfig()`: post `exportTask`, read the blob inside the page, return base64, unzip in Node with JSZip (`window.postedMessages[1].message.result.file`). |
| S20 | **Close (X) restores the config** | tick "variable blocks" and click "allow all", press X, read labels and reopen | labels as before, boxes as before | `onCancel`, `TaskConfig.tsx:182-196` | none. New PO `closeTaskConfig()` (the close button has no testid: `.ReactModalPortal`-free, class `modal_close-button`, to confirm). |
| S21 | Assertions box: initial state and Save | `enableAssertions()` and `disableAssertions()` of `EditTaskPage` | box unchecked at first, checked after enabling, state button appears and disappears | `TaskConfig.tsx:165-172, 145-150` | `can disable assertion mode`, `resets to the initial state when running in assertion mode`, `does not reset to the initial state when running` (Edit); the page object itself asserts the box state with awaited `expect` |
| S22 | **Assertions fields hidden when the extension is not loaded** | `/edit` with `TestTaskPage` (no assertion blocks), open form | no `enable-assertions-checkbox`, no `maximum-execution-time-input` | `TaskConfig.tsx:272` | none |
| S23 | **Saving again with assertions on does not re-baseline** | `AssertionTaskPage`, solve it, enable assertions, run (passed 1), open form, Save unchanged, run again | still 1 of 1 | `TaskConfig.tsx:146-150` emits `ENABLE_ASSERTIONS` every Save, `onEnableAssertions` calls `rememberTargetStates` (`extensions/assertions/index.ts:165-166, 242-253`) | none (candidate defect D3). Race-free, no new fixture. |
| S24 | **Maximum execution time: shown, written in ms, exported, used** | `AssertionTaskPage` (crt 5000): read the input (5), type 7, Save, export, read `crt.json` | input 5; export `7000`; reopening shows 7 | `TaskConfig.tsx:113-116, 141-143` | none. Needs `readExportedCrtConfig()` (S19). |
| S25 | **Maximum execution time validation** | type 200 and Save; type 1.5 and Save; clear the field and Save; type 0 and Save | 200 and 1.5: native validation, form stays open; empty: form should not save `NaN`; 0: to decide | `TaskConfig.tsx:297-302, 141-143` | none (candidate defect D2). Read `input.validity` and the exported value. |
| S26 | **Close (X) after typing a time, reopen** | type 60, X, reopen | input shows the config value again (5), not 60 | effect 165-180 does not reset the time; `onCancel` does not either | none (candidate defect D4) |
| S27 | **Config defaults and sharing between loads** | load a task without `crt.json` in edit, tick "variable blocks", load a second task without the `allowedBlocks` key, read the box | box off | `{...defaultCrtConfig}` shares `allowedBlocks` (`load-crt-project.ts:130,143,166`) | none (candidate defect D5). New fixtures built in code: a zip with no `crt.json`, a zip whose `crt.json` is `{}`. |

### Weak existing tests (read from the bodies)

- `can select the stage` (Solve, line 56; Show, line 45): `expect(...).toHaveCount(0)` is not awaited. Only the click is checked.
- `can toggle fullscreen` (Solve 62, 64, 66, 68; Show 51, 53, 55, 57): four `expect`s per test, none awaited. The test proves the two buttons can be clicked in turn, not that they swap.
- `does not show stage` (ShowOnlyCode, line 44): unawaited. It cannot fail, so the "no stage without `showStage`" leaf is uncovered.
- `cannot open task config` (Solve, line 497): the second `expect` is not awaited, harmless because the first (line 495) is.
- `cannot move blocks` (ShowOnlyCode): `moveBlock` uses `dragTo(..., { force: true })`, and `parentBefore` and `parentAfter` are the results of `locator.evaluate(el => el.closest(".blocklyDraggable"))`, a DOM node. I expect Playwright to give `{}` for both (not confirmed: check by logging), so `toEqual` always holds. If so the test cannot fail whether or not blocks move. It also only uses `editableBlock`, and only the route without stage.
- `does not record student activities from stage controls` (Show): the negative check runs right after the stop click with no wait, while the positive test in Solve (`records a stop-all student activity ...`) needs `waitForFunction`. If the report is asynchronous, a regression could pass. Treat as weak.
- `can use button to allow the usage of all blocks` and `... no blocks`: check only two labels (`moveSteps`, `glideTo` or `goto`); the checkboxes and the written `variables` and `customBlocks` keys are never read.

## Candidate defects found by reading (all unconfirmed, check with a characterization test first)

1. **D1, the two buttons hand out module-level objects that later edits mutate.** `TaskConfig.tsx:94` and `130` assign `allowAllStandardBlocks` and `allowNoBlocks` (`make-toolbox-xml.ts:94, 106`) to `config.allowedBlocks` without copying. After that, the checkboxes (`TaskConfig.tsx:237, 252`) and the block config modal (`BlockConfig.tsx:86, 88`) write into that constant. Result in the same page session: tick "variable blocks" after "Disallow all", then "Disallow all" again: `allowNoBlocks.variables` is still `true`, but the code sets the box to unchecked (128-129) and the effect does not resync because the config value did not change, so the form says off while the config says on. Likewise a limit set on `movesteps` after "Disallow all" survives the next "Disallow all". Needs only the existing `EditTaskPage`. (S18)
2. **D2, the maximum execution time accepts `NaN` and `0`.** `onChange` stores `parseFloat(e.target.value)` (`TaskConfig.tsx:300-302`), `NaN` for an empty field. The input is not `required`, so native validation lets it through; Save writes `parseInt("NaN")`, `NaN` (141-143), `JSON.stringify` turns it into `null`, and `getSubmission` then calls `setTimeout(..., null)` (`useEmbeddedScratch.ts:205`), i.e. 0 ms: every submission would hit the timeout path. `min="0"` also allows 0 for the same effect. The `max="120"` limit lives only in the HTML attribute. (S25)
3. **D3, Save re-baselines assertion state.** `onSubmit` emits `ENABLE_ASSERTIONS` on every Save when assertions are on (`TaskConfig.tsx:146-150`), not only when the box changed. `onEnableAssertions` calls `rememberTargetStates()` (`extensions/assertions/index.ts:165-166`), which overwrites the baseline with the current sprite state and registers every listener a second time (same listener-duplication suspicion as module 1). After a run, an unchanged Save moves the baseline to the end state of that run, so the next run starts from there and a correct solution fails. (S23)
4. **D4, stale time after close.** The form state `maximumExecutionTimeInS` is synced from the config only when a config value changes (`TaskConfig.tsx:103-124`); the open effect (165-180) resets the assertions box but not the time, and `onCancel` (182-196) does not touch it. Type 60, close, reopen: the field shows 60 while the config still holds the old value; Save then stores 60. (S26)
5. **D5, shared default sub-objects.** `loadCrtProject` and `loadCrtConfig` copy the default shallowly (`load-crt-project.ts:130, 143, 166`), so `allowedBlocks` (and `freezeStateByBlockId`, see module 3) of a task with no `crt.json`, or a `crt.json` without that key, is `defaultCrtConfig.allowedBlocks` itself (`default-crt-config.ts:5`). The checkboxes (`TaskConfig.tsx:237, 252`), the block config modal and the automatic `customBlocks = true` of `block-config.ts:177, 181` then write into the default, and the next task without the key starts with those blocks allowed. (S27)
6. **D6, form writes without a refresh.** The three checkboxes write straight into `vm.crtConfig` (`TaskConfig.tsx:235-238, 250-253, 265-268`) and dispatch no toolbox event; only the buttons, Save and Close do. Between ticking and Save the toolbox labels of the variable and custom blocks are stale. Low severity, and the Gui's `crtConfig` prop is never refreshed by the form (`CRT_CONFIG_CHANGED` is only emitted by a load, TODO at line 48).
7. **D7, `crt.json` with a null `allowedBlocks`.** `TaskConfig` is mounted in every mode (`StageWrapper.tsx:213`) and reads `vm.crtConfig.allowedBlocks.customBlocks` and `.variables` (110, 112, 120, 121) with an optional chain only on `crtConfig`. A hand-edited `"allowedBlocks": null` survives the merge (`load-crt-project.ts:143`) and would throw in render. Needs a fixture built in code.
8. **D8, `?showStage=false` shows the stage.** `show.tsx:12` tests only that the parameter exists. Also `router.query` may be empty on the first render for a statically optimized page; the dynamic import with `ssr: false` probably hides that.
9. **D9, a failed load keeps the previous task's stage flag.** `loadCrtProject` replaces `vm.crtConfig` with the default (166) but emits `CRT_CONFIG_CHANGED` only after a successful read (177), so the Gui keeps the last task's `enableStageInteractions`. Low.
10. **D10, the Save button is not translated.** `value="Save"` (`TaskConfig.tsx:311`) while every other label goes through `FormattedMessage`. Visible after `setLocale` `fr`.
11. **D11, docs gap.** `scratch.md:64-74` lacks the task config button, the stage selector, the sprite info lock, `enableStageInteractions`, the time limit and the automatic assertions; it presents `isCostumesTabEnabled` and `isSoundsTabEnabled` as properties, which holds, but `show` and `solve` set them from the page, not from the caller.

## Entity consistency

| Entity | What the test calls it | What the code gives it | Read on the code path? | Consistent? |
|---|---|---|---|---|
| `add-extension-button` | `EditTaskPage.addExtensionButton` | testid at `Gui.tsx:387`, only rendered when `canEditTask` | yes | yes, but the getter sits on the edit page object, so a solve test cannot use it without a change |
| `open-taskconfig-button` | `ScratchEditorPage.openTaskConfigButton` | `StageWrapper.tsx:149` | yes | yes |
| `task-config-form` | `taskConfigForm` | `TaskConfig.tsx:208`, rendered only while the modal is shown | yes | yes (the modal returns null when closed, so `toHaveCount(0)` is valid) |
| `stage-selector` | `ScratchEditorPage.stage` | `TargetPane.tsx:188`, a `display: contents` wrapper present whenever the target pane is | yes | the name is misleading: it is the stage selector wrapper, not the stage canvas. In show without stage the target pane is absent, which is why `does not show stage` uses it. |
| `stage-controls` | `pressGreenFlag`, `pressStopButton` | `StageWrapper.tsx:114, 140` (two places, one per header) | yes | `img:first-child` is the green flag by position, not by id |
| `enable-assertions-checkbox` | `taskConfigFormElements.enableAssertionsCheckbox` | `TaskConfig.tsx:285` | yes | yes |
| `maximum-execution-time-input`, the three config checkboxes | no page object member | the input has a testid (303); the checkboxes (232, 247, 262) have none | no | new PO members; select the checkboxes by label text, or add testids in the source only if the maintainers agree |
| `allow-all-standard-blocks-button`, `allow-no-blocks-button` | `allowAllBlocksButton`, `allowNoBlocksButton` | `TaskConfig.tsx:211, 219` | yes | yes |
| stage canvas wrapper | no locator | `<Box className={stageCanvasWrapper [+ nonInteractive]}>` (`StageWrapper.tsx:203`); CSS module names are `[name]_[local]_[hash]` (`next.config.ts:138`), so a class match on `non-interactive` should work, same as the existing toolbox tests do for the global class | no | to confirm in the browser |
| `crt.json` of `test-task` | `task.crtConfig` | `allowedBlocks` (3 entries), `freezeStateByBlockId` (2), `maximumExecutionTimeInMs: 5000`, **no** `enableStageInteractions` | yes | the flag therefore defaults to false, which is what S8 relies on; S9 needs a variant |

## Fault tree

Top event: **a student gets the controls, the stage behavior or the limits of the wrong mode, or the configuration the teacher sets in the task config form is shown, kept, exported or applied wrongly.**

Covered means a named existing test would fail if that fault happened. This comes from reading names and bodies, not from running mutants, so treat it as an estimate. I was strict: an unawaited `expect`, an assertion that cannot change, or a test that only clicks something and checks nothing else does not count for what it does not check.

| Leaf | Fault | Covered by |
|---|---|---|
| R1 | `canEditTask` has the wrong value on `/edit` or `/solve` | `can use button to allow the usage of all blocks` (config button only exists in edit), `cannot open task config` (awaited count 0 in solve) |
| R2 | `/solve` does not set `isStudentSolving` | `reports a task-started activity once the task is loaded`, `records a stop-all student activity when the stop button is pressed` (Solve) |
| R3 | `/show` sets `isStudentSolving` | weak: `does not record student activities from stage controls` (no wait before the negative check). Counted uncovered. |
| R4 | `/show` loses `cannotInteractWithBlocks` | weak: `cannot move blocks` (ShowOnlyCode) probably compares two empty objects. Counted uncovered. |
| R5 | `/show` ignores `showStage` (stage never shown) | `can select the stage`, `can toggle fullscreen` (Show; both need the stage to click) |
| R6 | `/show` always shows the stage | uncovered: `does not show stage` is unawaited |
| R7 | costumes or sounds tab flags wrong on any route | uncovered: no test looks at tabs |
| G1 | add-extension button missing in edit | `can load assertions extension`, `can load assertion extension twice` |
| G2 | add-extension button shown outside edit | uncovered |
| G3 | task config button gate wrong (missing in edit, or shown in solve) | `can use button to allow the usage of all blocks` and `cannot open task config` |
| G4 | add, delete, duplicate or export sprite controls shown outside edit | uncovered |
| G5 | sprite info editable outside edit | uncovered |
| G6 | the stage selector wrapper missing in solve or show | `can select the stage` (the click needs the element) |
| G7 | clicking the minimal stage selector does not select the stage | uncovered: the toolbox check is unawaited |
| G8 | stage canvas interactive in solve and show by default, or locked in edit | uncovered |
| G9 | `enableStageInteractions` of the loaded config ignored in solve | uncovered |
| G10 | full-screen toggle broken | `can toggle fullscreen` (Solve, Show): both buttons must be clickable in turn |
| G11 | assertions switched on automatically in edit | `does not reset to the initial state when running` (Edit): the first run must persist, which a reset would prevent |
| G12 | assertions not switched on automatically in solve | `reports the correct numbers of assertions when failing`, `... passing` (Solve; module 1) |
| G13 | assertions not switched on in show | uncovered |
| F1 | "Allow all" does not write `allowedBlocks` | `can use button to allow the usage of all blocks` |
| F2 | "Disallow all" does not write `allowedBlocks` | `can use button to allow the usage of no blocks` (a limit of 5 must drop to 0) |
| F3 | variables and custom-blocks boxes: wrong key, not written, or not synced by the two buttons | uncovered |
| F4 | stage-interaction box not written to `enableStageInteractions` | uncovered |
| F5 | the form does not load the config values when it opens (boxes, time) | uncovered |
| F6 | Close (X) does not restore `allowedBlocks` and `enableStageInteractions` | uncovered |
| F7 | Save does not close the form or does not refresh the toolbox | `can use button to allow the usage of all blocks` (`toHaveCount(0)` on the form, labels change after Save) |
| F8 | the assertions box starts in the wrong state, or Save does not apply enable or disable | `can disable assertion mode`, `resets to the initial state when running in assertion mode`; the page object asserts the box state with awaited `expect` |
| F9 | assertions and time fields shown without the extension | uncovered |
| F10 | Save with assertions already on re-baselines (candidate defect D3) | uncovered |
| F11 | time not written, or written in seconds | uncovered |
| F12 | time input: wrong initial value, stale after Close, no validation (D2, D4) | uncovered |
| C1 | form values missing from the exported `crt.json` | uncovered: `can export task via window.postMessage` checks only the file name |
| C2 | default config sub-objects shared between loads (D5) | uncovered |
| C3 | the two button constants mutated by later edits (D1) | uncovered |

Count: 35 leaves, **13 covered** by reading (R1, R2, R5, G1, G3, G6, G10, G11, G12, F1, F2, F7, F8), **22 uncovered**, of which R3 and R4 are weak tests I did not count. That is about 37 percent (43 percent if the two weak ones were counted).

Real coverage is expected to be lower. R1, F1, F2 and F7 hang on two Edit tests; G6 and R5 hang on tests with unawaited assertions that only prove a click works; G10 does too. The first mutant run will probably show that G6 and G10 survive any fault that leaves the element present.

## What cannot be observed from Playwright

- `vm.crtConfig` itself and `CRT_CONFIG_CHANGED`: not on `window`. The config is visible only through effects (labels, form values after reopening) and through the exported `crt.json` (needs the blob read in the page and unzipped in Node).
- Duplicate listener registration (D3, second part), the shared-object mutation as such (D1, D5) and the dependence on Redux state: only the visible consequences can be asserted.
- Whether a stage click reaches the VM (a "when this sprite clicked" hat): possible only with a fixture that has such a script; `pointer-events` and the wrapper class are what the tests can read.
- Native validation messages: the browser shows a bubble that is not in the DOM. Use `input.validity` and "the form is still open".
- `router.query` readiness on the first render of `/show` (D8).
- Timing of the toolbox refresh after the checkboxes (D6): the refresh runs in a `setTimeout(0)` in `Blocks.tsx`; wait on a visible effect.
- The `isStudentSolving` flag itself: only the RPC traffic it causes (module 4 and 7).
- `pointer-events: none` locks are bypassed by Playwright's `force: true` (the existing `moveBlock` and `removeBlock` use it), so a "locked" control must be checked with `toHaveCSS("pointer-events", "none")` or with a real mouse click that must not change anything, never with a forced one.

## Mutants file

`mutant-ideas.json` holds 14 ideas over leaves G3, G2, G8, G9, G4, R7, R4, R6, F3 (twice), F4, F6, F11, G11. Expected outcomes by reading:

- killed: M01 (G3), M14 (G11)
- survive because no test sees them: M02, M03, M04, M05, M06, M09, M10, M11, M12, M13 (M13 may be equivalent, see its note)
- weak: M07 (R4) probably survives because `cannot move blocks` cannot fail; M08 survives in the "always true" form

## Using this as the driver

- **Generation targets**, in order of cost: S2, S4, S8, S13, S22 and S23 need no new fixture (small PO getters at most); S5, S6, S17, S18, S20, S26 need PO members; S9, S27 need fixtures built in code (as `invalid-tasks.ts`); S19, S24, S25 need `readExportedCrtConfig()`. S18, S23, S25 and S26 probe candidate defects and should start as characterization tests whose result decides `test.fail()`.
- **Page-object additions** (put them in a new `ModesTaskConfigPage` extending `ScratchEditorPage`, and move `addExtensionButton` to the base class): `tabs`, `stageCanvasWrapper`, `spriteInfoXInput`, `addSpriteButton`, `variablesCheckbox`, `customBlocksCheckbox`, `stageInteractionsCheckbox`, `maximumExecutionTimeInput`, `closeTaskConfig()`, `readExportedCrtConfig()`.
- **Mutant concerns:** each uncovered leaf is one concern; the mutants file has an edit for 11 of the 22 uncovered leaves (G2, G4, G8, G9, R4, R6, R7, F3, F4, F6, F11). R3, G5, G7, G13, F5, F9, F10, F12, C1 to C3 have none; C2 and C3 live in `load-crt-project.ts` and `TaskConfig.tsx:94, 130` (replace with `{ ...allowAllStandardBlocks }` for the fix, the mutant is the current code).
- **Do not trust for value:** tests that copy `can select the stage`, `can toggle fullscreen`, `does not show stage` (unawaited), and `cannot move blocks` (compares two DOM-node results). Await every `expect`. Compare block positions with `boundingBox()`.
- **Timing:** wait for the form to appear and disappear (`toHaveCount`), not for fixed times. After Save, labels update through the toolbox event, so assert with web-first expectations.
- **Edit versus solve:** open each in its own page load; tests share no state, and D1 and D5 are session-bound, so every test of them must start from a fresh page load.
