# Module 9: toolbox generation of the scratch app

Built by reading code and test bodies in `collimator/apps/scratch` (paths below are relative to `apps/scratch`). Nothing here was run: scenario results are predictions, leaf coverage comes from reading test bodies, not from mutants. The repo has no `.codegraph/` folder, so the source was read directly.

## 1. Module

**Purpose.** Builds the scratch-blocks toolbox XML (the categories and the blocks of the flyout) for the current editing target, from the task's `allowedBlocks`, the mode (edit or solve), the target type (stage or sprite), the theme colours and the extension categories of the VM.

### Source files

| File | Lines | What |
|---|---|---|
| `src/blocks/make-toolbox-xml.ts` | 15-45 | message `crt.gui.toolbox.allBlocksDisabled`, `xmlEscape`, `xmlOpen`, `xmlClose`, module-level constant `allBlocksAreDisabled` |
| | 55-106 | type `BlockLimits`, `createDictionaryWithAllValuesInfinite`, the seven `allowAll<Category>Blocks`, exported `allowAllStandardBlocks` and `allowNoBlocks` (the two constants the task config buttons hand out, module 6) |
| | 125-286 | `makeToolboxXML(isInitialSetup, isStage, targetId, colors, categoriesXML, costumeName, backdropName, soundName, blockLimits)`: `isStage = isInitialSetup \|\| isStage` (136), escape of the three names (139-141), `moveCategory` (144-154), seven built categories with `blockLimits ?? allowAll...` (155-220), variables and my blocks (221-226, shown by 244 and 246), extension loop with the regex filter (249-277), "all blocks disabled" fallback (279-282) |
| `src/blocks/xml/constants.ts` | 1-3 | `categorySeparator`, `blockSeparator` (both `<sep gap="36"/>`; `blockSeparator` is used nowhere) |
| `src/blocks/xml/helpers.ts` | 4-7 | `filterNotAllowedBlocks`: keeps an entry when its value `!== 0` |
| `src/blocks/xml/motion.ts` | 6-25, 27-159, 161-196 | `MotionOpCode` (18), XML per opcode (three with `id="${targetId}__..."`), `buildMotionXml` (stage: a label instead of the blocks, line 192) |
| `src/blocks/xml/looks.ts` | 6-28, 30-31, 33-218, 220-253 | `LooksOpCode` (21), module-level `hello` and `hmm`, XML per opcode with stage and sprite variants, `buildLooksXml` |
| `src/blocks/xml/sound.ts` | 5-15, 17-75, 77-109 | `SoundOpCode` (9), XML per opcode (three with target id), `buildSoundXml` |
| `src/blocks/xml/event.ts` | 5-15, 17-59, 61-92 | `EventOpCode` (9), stage and sprite variants of the two "clicked" hats, `buildEventXml` (category id is `events`, not `event`) |
| `src/blocks/xml/control.ts` | 5-17, 19-65, 67-102 | `ControlOpCode` (11), the two clone blocks are sprite only, `buildControlXml` |
| `src/blocks/xml/sensing.ts` | 6-25, 27-30, 32-123, 125-160 | `SensingOpCode` (18), module-level `name`, five sprite-only blocks, `askandwait` hidden when `isInitialSetup`, `buildSensingXml` |
| `src/blocks/xml/operators.ts` | 6-25, 27-38, 40-242, 244-279 | `OperatorsOpCode` (18), module-level `apple`, `banana`, `letter`, four string blocks hidden when `isInitialSetup`, `buildOperatorsXml` |
| `src/blocks/xml/data.ts` | 3-19 | `buildVariablesXml`: empty category with `custom="VARIABLE"`, id `variables` |
| `src/blocks/xml/my-blocks.ts` | 3-19 | `buildMyBlocksXml`: empty category with `custom="PROCEDURE"`, id `myBlocks` |
| `src/containers/customized-scratch-containers/Blocks.tsx` | 717-759 | `getToolboxXML`, the only caller: `isInitialSetup` is always `false`; last costume of the target, last backdrop of the stage, last sound of the target or `""`; limits are `canEditTask ? null : vm.crtConfig?.allowedBlocks`; any exception gives `null` (toolbox is then not updated) |
| | 761-766, 907-911 | `onWorkspaceUpdate` and `handleExtensionAdded` call `getToolboxXML` and store the XML in redux |
| | 402-437, 483-543 | the XML is rendered when it differs from `_renderedToolboxXML` (`requestToolboxUpdate`, `updateToolbox`) |

Outside the module, read to understand the inputs: `scratch-editor/packages/scratch-vm/src/engine/runtime.js` 1394-1437 (`getBlocksXML`: one `{id, xml}` per extension, block XML is `<block type="${extendedOpcode}">${mutation}${inputs}</block>` on one line, line 1212), `scratch-editor/packages/scratch-gui/src/lib/themes/blockHelpers.js` 27-52 (`injectExtensionCategoryTheme`: returns the input untouched for the default theme, otherwise parses and re-serializes each category with `XMLSerializer`), `scratch-editor/packages/scratch-gui/src/lib/themes/themePersistance.js` (theme from the cookie `scratchtheme` or the media query `prefers-contrast: more`), `src/extensions/assertions/index.ts` 387-420 (the only extension: `assertions_event_whenTaskFinishedRunning` without inputs, `assertions_noop_assert` with two inputs), `src/vm/load-crt-project.ts` 130-143 (`{...defaultCrtConfig, ...config}`: a key in `crt.json` overrides the default even when it is `null`).

### What belongs to other modules

| Topic | Module | Their rows |
|---|---|---|
| Labels and counters on flyout blocks, the limit check, the modal | 2 block limits | S1 to S25 there; its S1 and S18 pin "listed, unlimited, unlisted" for `test-task`, its S25 pins the variables and my blocks flags (`SolveToolboxCategories.spec.tsx`, `CustomBlocks.spec.tsx`) |
| "Allow all" and "allow none" buttons, the mutation of `allowAllStandardBlocks` and `allowNoBlocks` | 6 modes and task config | D1 there |
| No flyout in `/show` (`showFlyout={false}`) | 6 | table "Code tab" there |
| `UpdateBlockToolboxEvent`, listener never removed | 2 | candidate defect 4 there |
| x, y, direction values written into flyout reporters (`onTargetsUpdate`) | 8 target pane | |
| Second `loadTask` replaces the toolbox | 5 task load | `replaces the first task and its limits with the second one` |

### Surfaces a test can reach

- Routes `/edit` (limits are `null`: full palette), `/solve` (limits from `crt.json`), `/show` (no flyout).
- RPC `loadTask` with a zip built by `changedTask(tasks.testTask, { crt, project })` (`__tests__/tasks/task-builders.ts`, untracked) and sent with `sendTask` (`__tests__/rpc-helpers.ts`, untracked); `setLocale` or `loadTask` with `params.language`.
- Category menu: `.scratchCategoryMenuItem` (text is the translated name; order in the DOM is the menu order), bubble `.scratchCategoryItemBubble` (colour).
- Flyout blocks: `ScratchEditorPage.getBlockInToolbox(opcode)` = `svg.blocklyFlyout .blocklyBlockCanvas g.blocklyDraggable[data-id='<opcode>']`. A flyout block without an `id` in the XML gets its type as id. **Blocks whose XML carries an id do not match that locator**: `${targetId}__motion_xposition`, `__motion_yposition`, `__motion_direction`, `__looks_switchcostumeto`, `__looks_costumenumbername`, `__looks_size`, `__sound_playuntildone`, `__sound_play`, `__sound_volume` need `[data-id$='__<opcode>']`. Blocks with `id` equal to the opcode (`control_forever`, `sensing_askandwait`, ...) match as usual.
- Flyout label: `svg.blocklyFlyout .blocklyFlyoutLabelText` (the stage label of the motion category).
- Field texts inside a flyout block: `.blocklyText` children (default numbers, texts and dropdown values).
- Target selection: `page.selectStage()` (`stage-selector`), `getSpriteSelectorItem(name).click()`.
- Edit only: `addExtensionButton`, `loadExtension(Extension.Assertions)` (`page-objects/edit-task.ts`).
- Theme: `page.emulateMedia({ contrast: "more" })` before `goto`, or the cookie `scratchtheme=high-contrast`.
- No unit test runner is configured (`package.json` only has Playwright). `makeToolboxXML` imports `scratch-blocks` and the scratch-gui themes, so a direct call from the node side of a Playwright test may not load; to try for S37 and S38.

Fixtures at hand: `test-task` (Stage with backdrop `backdrop1`, no sounds; `Sprite1` with `costume1`, `costume2`, no sounds, 11 blocks; `Sprite2` with `costume1`; `allowedBlocks` `{motion_movesteps: 7, motion_turnright: 2, motion_goto: -1}`; no extension), `assertion-task` (extension `assertions`, `allowedBlocks` `{motion_movesteps: 6}`), the default project of `/edit` (`EditTaskPage.load`).

### Existing tests

Tracked: `Solve.spec.tsx` `loads the allowed blocks correctly` (132), `can select the stage` (51, **the `expect` is not awaited**), `loads assertions extension if task contains assertion blocks` (530); `Show.spec.tsx` `can select the stage` (40, not awaited); `Edit.spec.tsx` `can load assertions extension` (238), `can load assertion extension twice` (256), `can load task via window.postMessage`.

Untracked, written for other modules of this run (they exist and pass their filters, but belong to those modules): `SolveToolboxCategories.spec.tsx` (three tests on the variables and my blocks categories), `ModeControls.spec.tsx` `hides the motion blocks when students select the stage`, `SolveTaskCases.spec.tsx` `loads a task without a config file and offers students no block to add` (renamed in the review of module 5; was `... with no block limits`), `EditBlockLimits.spec.tsx` `lets the editor use a block that students may not use`.

## 2. Scenario table

"Sprite" and "stage" mean the selected editing target. "Edit palette" means limits `null`. Expected values are predictions from the code; the test records what the app does.

| # | Scenario | Today (concrete setup) | Observable | Existing test |
|---|---|---|---|---|
| S1 | Edit shows the whole palette whatever the config says | `/edit`, load `test-task` (three opcodes listed) | flyout has blocks the config does not list (`motion_turnleft`, `looks_say`, `control_wait`); all nine category menu items are present | Edit: `can load task via window.postMessage` (labels only); EditBlockLimits (module 2): `lets the editor use a block that students may not use` (turnleft only). Categories: none |
| S2 | Solve shows only blocks listed with a non-zero value | `/solve`, `test-task` | `motion_movesteps`, `motion_turnright`, `motion_goto` count 1; `motion_turnleft` count 0 | Solve: `loads the allowed blocks correctly` |
| S3 | Solve hides a block listed with `0` | `changedTask` with `allowedBlocks.motion_turnright = 0` | `motion_turnright` count 0, `motion_movesteps` count 1 | none (no fixture has an explicit `0`) |
| S4 | Solve leaves out every category without an allowed block | `/solve`, `test-task` | category menu items are exactly `Motion` (no Looks, Sound, Events, Control, Sensing, Operators, Variables, My Blocks) | none |
| S5 | Category order is fixed, whatever the key order of `crt.json` | `changedTask`: `allowedBlocks` `{operator_add: -1, control_wait: -1, event_whenflagclicked: -1, sound_stopallsounds: -1, looks_nextbackdrop: -1, sensing_timer: -1, motion_movesteps: -1, variables: true, customBlocks: true}` | menu item texts in order: Motion, Looks, Sound, Events, Control, Sensing, Operators, Variables, My Blocks | none |
| S6 | In solve the blocks of a category follow the key order of `crt.json`; in edit they follow the palette order | `changedTask`: `{motion_goto: -1, motion_turnright: 2, motion_movesteps: 7}`; compare with `/edit` | solve: flyout order (by y position or DOM order) goto, turnright, movesteps; edit: movesteps, turnright, turnleft, goto | none |
| S7 | Solve with nothing allowed shows one category "All blocks are disabled" and no block | `changedTask` with `allowedBlocks = {}`; also `removeFiles: ["crt.json"]` | one menu item with the text `All blocks are disabled`; flyout has 0 blocks | SolveTaskCases (module 5): `loads a task without a config file and offers students no block to add` checks only that movesteps is absent |
| S8 | The message is not shown as soon as one category exists | `allowedBlocks = {variables: true}` | menu items: only `Variables`; no `All blocks are disabled` | SolveToolboxCategories (module 2) checks Variables and My Blocks, never the message |
| S9 | Variables and My Blocks follow their flags in solve and are always there in edit | solve: flags true/false (module 2 tests); edit: `test-task` with both flags absent | solve as module 2; edit: both menu items present | solve: SolveToolboxCategories (module 2). Edit: none |
| S10 | A key that is no known opcode is ignored | `allowedBlocks = {motion_movesteps: 7, motion_doesnotexist: 3, foo: 1}` | toolbox is built: movesteps count 1, menu items only `Motion`, no error response to `loadTask` | none |
| S11 | Stage selected: the motion category shows a label instead of blocks | `/edit`, `selectStage()` | `Motion` menu item present; flyout label text `Stage selected: no motion blocks`; `motion_movesteps` and `[data-id$='__motion_xposition']` count 0 | Solve and Show `can select the stage`: unawaited, cannot fail. ModeControls (module 6): awaited, movesteps count only; label: none |
| S12 | Stage selected in solve without an allowed motion block: no motion category at all | `allowedBlocks = {looks_nextbackdrop: -1}`, `selectStage()` | menu items only `Looks`; no flyout label | none |
| S13 | Motion on a sprite: the 18 blocks in palette order | `/edit`, sprite selected | data-ids in order: movesteps, turnright, turnleft, goto, gotoxy, glideto, glidesecstoxy, pointindirection, pointtowards, changexby, setx, changeyby, sety, ifonedgebounce, setrotationstyle, `<id>__motion_xposition`, `<id>__motion_yposition`, `<id>__motion_direction` | none |
| S14 | Looks: sprite and stage variants | `/edit`, sprite, then stage | sprite: 20 blocks (all but `looks_switchbackdroptoandwait`); stage: `switchbackdropto`, `switchbackdroptoandwait`, `nextbackdrop`, `switchcostumeto` (see D4), `changeeffectby`, `seteffectto`, `cleargraphiceffects`, `backdropnumbername`; no say, think, size, show, hide, layer, costume number blocks | none |
| S15 | Events: the "clicked" hat depends on the target | `/edit`, sprite, then stage | sprite: `event_whenthisspriteclicked` 1, `event_whenstageclicked` 0; stage: the reverse; the other seven in both | none |
| S16 | Control: the two clone blocks are sprite only | `/edit`, sprite, then stage | sprite: 11 blocks; stage: 9, without `control_start_as_clone` and `control_delete_this_clone`, with `control_create_clone_of` | none |
| S17 | Sensing: five blocks are sprite only, ask and wait is shown | `/edit`, sprite, then stage | sprite: 18 blocks including `sensing_askandwait`; stage: 13, without touchingobject, touchingcolor, coloristouchingcolor, distanceto, setdragmode | none |
| S18 | Sound and Operators are the same for stage and sprite | `/edit`, sprite, then stage | sound: 9 blocks (three by suffix id); operators: 18 blocks including join, letter_of, length, contains | none |
| S19 | Solve, stage selected, only sprite-only blocks allowed: the stage gets the "disabled" message, the sprite its blocks | `allowedBlocks = {looks_say: -1}`; sprite, then `selectStage()`, then the sprite again | sprite: `Looks` with `looks_say`; stage: `All blocks are disabled`, no block; back on the sprite: `looks_say` again | none |
| S20 | Switching the sprite rebuilds the toolbox for that target | `/edit`, `test-task`, select `Sprite2` | the id prefix of `[data-id$='__motion_xposition']` changes (differs between Sprite1 and Sprite2); after stage and back, motion blocks are there again | none |
| S21 | Default costume and backdrop of the dropdown blocks | `/edit`, `test-task`, Sprite1 (costumes `costume1`, `costume2`), Sprite2 | `[data-id$='__looks_switchcostumeto']` shows `costume2` for Sprite1 and `costume1` for Sprite2; `looks_switchbackdropto` shows `backdrop1` | none |
| S22 | Default sound is the last sound of the target | `changedTask` adding two sounds to Sprite1 (or the default edit project, which has a sound) | `[data-id$='__sound_play']` and `__sound_playuntildone` show the last sound's name | none |
| S23 | A target without sounds still gets the sound blocks | `/edit`, `test-task` (no target has a sound) | `Sound` menu item present, `[data-id$='__sound_play']` count 1, `sound_stopallsounds` count 1 | none |
| S24 | Names with XML special characters do not break the toolbox | `changedTask` renaming the last costume of Sprite1 and the backdrop to `a<b>&"c'd` | toolbox is built (motion blocks present), the costume and backdrop blocks show that name literally | none |
| S25 | Default values of the block inputs | `/edit`, sprite | texts: movesteps `10`, turnright `15`, gotoxy `0` `0`, pointindirection `90`, wait `1`, repeat `10`, sayforsecs `Hello!` `2`, thinkforsecs `Hmm...` `2`, setsizeto `100`, changeeffectby `25`, sound changevolumeby `-10`, setvolumeto `100`, whengreaterthan `10`, askandwait `What's your name?`, join `apple` `banana`, letter_of `1` `apple`, random `1` `10`, gt `50` (values of operators to read from `operators.ts` 44-242) | none |
| S26 | Edit: a loaded extension is added as a category after My Blocks | `/edit`, `addExtensionButton`, `loadExtension(Extension.Assertions)` | both `assertions_*` blocks count 1; the last menu item is the extension's name (`Assertions`), after `My Blocks` | Edit: `can load assertions extension` (blocks only), `can load assertion extension twice`; position and name: none |
| S27 | Solve hides the blocks and the category of an extension whose opcodes the config does not list | `/solve`, `assertion-task` | both `assertions_*` flyout blocks count 0; no `Assertions` menu item | Solve: `loads assertions extension if task contains assertion blocks` (block config buttons count 0, which follows from the absent blocks); menu item: none |
| S28 | Solve shows an extension block that the config lists with a non-zero value and hides one listed with `0` | `changedTask(assertionTask)`: `assertions_noop_assert: -1`, `assertions_event_whenTaskFinishedRunning: 0` | `assertions_noop_assert` count 1, the hat count 0, `Assertions` menu item present | none |
| S29 | High-contrast theme: solve still hides the unlisted extension blocks | `emulateMedia({contrast: "more"})`, `/solve`, `assertion-task` | expected by intent: both `assertions_*` count 0. Predicted from the code: the hat block **is shown** (D3) | none |
| S30 | Category colours come from the theme | `/edit` default theme, then high contrast | bubble colour of `Motion` differs between the two themes (default `#4C97FF`); all nine categories still present in high contrast | none |
| S31 | French: category names and the stage label are translated | `sendTask` with `params.language: "fr"` (or `setLocale`), `/edit`, then `selectStage()` | menu items carry the French names (`Mouvement`, `Apparence`, ...); the stage label is the French `MOTION_STAGE_SELECTED` text, not the English one | none (`keeps the loaded task when the language changes` looks at blocks and labels of limits) |
| S32 | French: the "all blocks disabled" category | `/solve`, `allowedBlocks = {}`, language `fr` | expected by intent: `Tous les blocs sont désactivés`. Predicted: stays `All blocks are disabled` (D1) | none |
| S33 | French: default texts of say, think, ask, join | `/edit`, language `fr`, sprite | expected by intent: the French scratch defaults (`Bonjour !`, ...). Predicted: stay `Hello!`, `Hmm...`, `What's your name?`, `apple`, `banana` (D2) | none |
| S34 | Solve before any task is loaded | `/solve`, wait for the editor, send nothing | what the flyout holds: full palette or nothing. Depends on `vm.crtConfig` before the first load (`undefined` gives `null` limits, so the full palette; see D5) | none |
| S35 | `crt.json` with `"allowedBlocks": null` | `changedTask` with `crt.allowedBlocks = null`, `/solve` | predicted: the full palette is shown to the student (D5); record what the app does, including the response of `loadTask` | none |
| S36 | A limit that is not a number | `allowedBlocks = {motion_movesteps: null, motion_turnright: true, motion_goto: "0"}` | predicted: all three blocks are in the flyout (`!== 0`) | none |
| S37 | `isInitialSetup = true` (caller level) | direct call of `makeToolboxXML(true, false, ...)`; no UI path passes `true` (`Blocks.tsx:744`) | returned XML: stage variant although `isStage` is false; no `sensing_askandwait`, `operator_join`, `operator_letter_of`, `operator_length`, `operator_contains` | none |
| S38 | A category of `categoriesXML` with a core id replaces the built one (caller level) | direct call with `categoriesXML = [{id: "motion", xml: "<category id=\"x\"><block type=\"a\"></block></category>"}]`; the VM never returns a core id | returned XML holds the given string in the motion position and not again at the end; the caller's array is not shortened (`slice`, 143) | none |
| S39 | A failure inside `getToolboxXML` keeps the previous toolbox | a target without costumes (`targetCostumes[length - 1].name` throws): `tasks.createNoCostumesOrSoundsTask` | the load is refused before the toolbox matters (module 5 owns the result); if it loads, the flyout keeps its previous content. Record what happens | module 5 specs on the invalid tasks (load result only) |
| S40 | Solve: a custom block defined in the task is in My Blocks (teacher report, item 7) | `changedTask` of `test-task` whose Sprite1 has a procedure definition (`procedures_definition` + `procedures_prototype` "interrupteur" with one input) and `customBlocks: true`; a second variant with `customBlocks: false` | true: the My Blocks category exists and its flyout holds a `procedures_call` "interrupteur" a student can drag in; false: record what the student sees (category absent, the definition still in the workspace). If the block is missing with `true`, it is a bug test | none |
| S41 | Solve: a variable made in the second sprite is in that sprite's Variables category (teacher report, item 6) | task with two sprites and `variables: true`; select Sprite2, "Make a Variable", once "for all sprites" and once "for this sprite only"; then select Sprite1 | Sprite2's flyout shows both new variables; Sprite1's shows only the global one (standard Scratch). Record whether "Make a Variable" works at all in the second sprite. If it does not, or the flyout misses the variable, it is a bug test | none |

Notes for the generator:
- S13 to S18 can share one helper that returns the data-ids of the flyout blocks in order (per category the flyout is one list; the category of a block is recognised by the opcode prefix). One test per row, or per target type with one assertion per category; every row must end up with an assertion that fails when a block is added, dropped or moved to the other target type.
- S29, S32, S33 state the intended behavior; if the app does what is predicted, they are bug tests (`test.fail`) and D1 to D3 go to `bugs.md`. S34 to S36 have no clear intent: record and log as quirks or bugs after looking.
- S37 and S38 have no UI surface. Try a direct import in the Playwright (node) process first, then `page.evaluate` with a dynamic import of the built module; only then status B.

## 3. Fault tree

Top event: **the flyout of the current target shows a block or a category it should not, misses one it should show, or shows it with wrong content, for the mode, the config, the target and the language.**

"Covered by" names a tracked test, or an untracked test of another module in brackets; "uncovered" means no test body read would fail.

### A. Mode and limits source

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| A1 | edit applies the task's limits (blocks hidden for the teacher) | `Blocks.tsx:754` `canEditTask ? null : ...` | (EditBlockLimits: `lets the editor use a block that students may not use`); tracked: Edit `can load task via window.postMessage` only if it reads the turnleft label |
| A2 | solve ignores the limits (full palette for the student) | `Blocks.tsx:754`; `make-toolbox-xml.ts` `blockLimits ?? allowAll...` | Solve: `loads the allowed blocks correctly` (turnleft count 0) |
| A3 | one category ignores the limits while the others apply them | one of the seven `blockLimits ?? ...` arguments, 162-219 | motion only (A2 test); looks, sound, event, control, sensing, operators: uncovered |
| A4 | a missing or `null` `allowedBlocks` opens the full palette in solve | default parameter `= null` (134), `?.` in `Blocks.tsx:754` | uncovered (S34, S35) |

### B. Filter per block

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| B1 | a block listed with `0` is shown | `xml/helpers.ts:7` | uncovered (no fixture with `0`) |
| B2 | a block listed with a positive or negative value is hidden | `xml/helpers.ts:7` | Solve: `loads the allowed blocks correctly` (7, 2, -1) |
| B3 | an unknown key breaks the build or shows a stray entry | `if (!entry) return ""` in each builder | uncovered |
| B4 | blocks appear in another order than the config (solve) or the palette (edit) | `Object.entries(blockLimits)`; `createDictionaryWithAllValuesInfinite` | uncovered |
| B5 | a category with no allowed block is still emitted (empty category in the menu) | `if (xml.length === 0) return ""` in each builder | uncovered |
| B6 | a category with allowed blocks is dropped | same check inverted, or the entry left out of `everything` (228-247) | motion: Solve `loads the allowed blocks correctly`; other categories: uncovered |

### C. Categories and order

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| C1 | categories in the wrong order | `everything` 228-247 | uncovered |
| C2 | variables shown although the flag is false or absent (solve) | 244 | (SolveToolboxCategories) |
| C3 | variables hidden although the flag is true | 244 | (SolveToolboxCategories) |
| C4 | my blocks shown although the flag is false | 246 | (SolveToolboxCategories) |
| C5 | my blocks hidden although the flag is true | 246 | (SolveToolboxCategories), (CustomBlocks) |
| C6 | variables or my blocks missing in edit | `blockLimits == null \|\|` in 244, 246 | uncovered |
| C7 | the two flags are swapped | 244, 246 | (SolveToolboxCategories: `shows only the category the task allows`) |
| C8 | "All blocks are disabled" not shown when nothing is allowed | 279-282 | uncovered |
| C9 | "All blocks are disabled" shown although a category exists | 279 condition | uncovered |
| C10 | wrong `custom` attribute or id of the variables or my blocks category (empty or wrong dynamic content) | `data.ts:13-16`, `my-blocks.ts:13-16` | (CustomBlocks: make a block), variables content: uncovered |

### D. Stage and sprite variants

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| D1 | motion blocks shown on the stage | `motion.ts:192` | (ModeControls: `hides the motion blocks when students select the stage`); tracked tests are unawaited |
| D2 | the stage label is missing or has the wrong text | `motion.ts:168-171, 192` | uncovered |
| D3 | the label is shown for a sprite, or the motion blocks are missing on a sprite | `motion.ts:192` inverted | Solve: `loads the allowed blocks correctly` |
| D4 | motion category on the stage although no motion block is allowed, or none although one is | `motion.ts:186` | uncovered |
| D5 | a sprite-only looks block on the stage, or missing on the sprite | `looks.ts` 42-95, 135-161, 180-217 | uncovered |
| D6 | `looks_switchbackdroptoandwait` on a sprite or missing on the stage | `looks.ts:115-124` | uncovered |
| D7 | the wrong "clicked" hat for the target | `event.ts:23-32` | uncovered |
| D8 | clone blocks on the stage or missing on a sprite | `control.ts:55-64` | uncovered |
| D9 | a sprite-only sensing block on the stage or missing on a sprite | `sensing.ts` 36-74, 100-104 | uncovered |
| D10 | `isStage` not passed on (always sprite or always stage) | `Blocks.tsx:745`, `make-toolbox-xml.ts:136` | (ModeControls) for motion; tracked: uncovered |
| D11 | the toolbox is not rebuilt when the target changes | `Blocks.tsx:761-766` | (ModeControls); block ids of the new target: uncovered |
| D12 | wrong target id in the ids of the reporter blocks (checkbox and value updates hit the wrong block) | `motion.ts:153-158`, `looks.ts:128, 212, 217`, `sound.ts:22, 30, 74` | uncovered |

### E. Block content

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| E1 | a block is missing from a category's map or enum | the seven `...XmlByOpCode` records and enums | movesteps, turnright, goto, turnleft only; the other 100: uncovered |
| E2 | a block has the wrong `type` (another block appears under its limit key) | the `<block type=...>` strings | uncovered beyond the four motion blocks |
| E3 | a wrong default number or shadow type | the `<field name="NUM">` values | uncovered |
| E4 | the costume dropdown shows another costume than the target's last | `Blocks.tsx:749`, `looks.ts:131` | uncovered |
| E5 | the backdrop dropdown shows another backdrop than the stage's last, or the costume name | `Blocks.tsx:750`, argument order in 166-173, `looks.ts:105, 120` | uncovered |
| E6 | the sound dropdown shows another sound; a target without sounds breaks the build | `Blocks.tsx:751-753`, `sound.ts:25, 33` | uncovered |
| E7 | a name is not escaped (a `<` or `&` in a costume name breaks the toolbox) | `xmlEscape` 23-40, 139-141 | uncovered |
| E8 | a name is escaped twice or with the wrong entity (`&amp;lt;` shown) | `xmlEscape` | uncovered |
| E9 | `sensing_askandwait` or the four string operators hidden outside the initial setup | `sensing.ts:75-77`, `operators.ts:154-212` | uncovered |
| E10 | category colours not taken from the theme, or two categories share a colour key | `colors.motion`, `.looks`, `.sounds`, `.event`, `.control`, `.sensing`, `.operators`, `.data`, `.more` (161-226) | uncovered |
| E11 | wrong category id (`events`, `variables`, `myBlocks`: scroll to category and the selected category after a rebuild break) | the `id="..."` attributes | (CustomBlocks uses My Blocks), others uncovered |

### F. Extension categories

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| F1 | extension category missing in edit | 249, 273-276 | Edit: `can load assertions extension` |
| F2 | extension category placed before the core categories or duplicated | 249-277, `slice` 143 | Edit: `can load assertion extension twice` (count 1); position: uncovered |
| F3 | unlisted extension blocks shown in solve | 262-265 | Solve: `loads assertions extension if task contains assertion blocks` |
| F4 | an extension block listed with `0` shown | 258-261 | uncovered |
| F5 | a listed extension block hidden | 256-267 | uncovered |
| F6 | an extension category left without blocks is still shown | 273 | uncovered |
| F7 | the regex misses a block (self-closed or multi-line XML), so it stays visible | 253 | uncovered (S29) |
| F8 | a core category supplied by the caller is ignored or emitted twice | `moveCategory` 144-154 | uncovered, caller level only |

### G. Language

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| G1 | category names not translated | `%{BKY_CATEGORY_*}` names | uncovered |
| G2 | stage label not translated | `motion.ts:168` (inside the function) | uncovered |
| G3 | "All blocks are disabled" stays in the language of the module load | 45 (module-level constant) | uncovered |
| G4 | default texts stay in the language of the module load | `looks.ts:30-31`, `sensing.ts:27-30`, `operators.ts:27-38` | uncovered |

### H. Build and refresh

| Leaf | Fault | Code | Covered by |
|---|---|---|---|
| H1 | an exception in `getToolboxXML` leaves a stale toolbox without any sign | `Blocks.tsx:758-760` | uncovered |
| H2 | `isInitialSetup` passed as true (stage variant for every target) | `Blocks.tsx:744`, `make-toolbox-xml.ts:136` | Solve: `loads the allowed blocks correctly` (motion blocks would vanish) |
| H3 | the extension XML of the VM is changed in place, so a second build filters an already filtered string | 252 assigns to `extensionCategory.xml` of the caller's objects | uncovered; harmless today because `getBlocksXML` returns new objects on every call |

Leaves: A 4, B 6, C 10, D 12, E 11, F 8, G 4, H 3 = **58**. Covered by a tracked test: A2, B2, D3, F1, F3, H2, partly A1, A3, B6, E1 (10). Covered only by untracked tests of other modules: C2, C3, C4, C5, C7, D1, D10, D11 partly. Uncovered: the rest.

## 4. Suspected defects

Suspicions from reading; none was run.

| # | Suspicion | Why | Scenario |
|---|---|---|---|
| D1 | "All blocks are disabled" is never translated | `allBlocksAreDisabled` (`make-toolbox-xml.ts:45`) calls `formatMessage` once when the module is loaded, before any locale is set; `fr.json` has `Tous les blocs sont désactivés` | S32 |
| D2 | The default texts of say, think, ask and join are never translated | `hello`, `hmm` (`looks.ts:30-31`), `name` (`sensing.ts:27`), `apple`, `banana`, `letter` (`operators.ts:27-38`) are module-level constants read from `ScratchMsgs` at import; stock scratch-gui reads them inside `makeToolboxXML` on every build. The stage label in `motion.ts:168` is read inside the function and should follow the language | S33, S31 |
| D3 | In the high-contrast theme a student sees the "when task finished running" hat of the assertions extension | For a non-default theme `injectExtensionCategoryTheme` re-serializes the category with `XMLSerializer`, which writes an element without children as `<block type="..."/>`. The filter regex `/<block type="([^"]+)">.*?<\/block>/g` (253) needs `">` and a closing tag, so the self-closed block is not removed; the category then still contains `<block` and is shown. The theme is reachable through the system setting `prefers-contrast: more`. `assertions_noop_assert` has inputs and is still removed. The same regex would miss any multi-line block XML (`.` does not match a newline) | S29 |
| D4 | The stage offers "switch costume to" | `looks.ts:127` ignores `isStage`; stock scratch shows `looks_switchcostumeto` only for sprites. May be intended; a quirk until someone decides | S14 |
| D5 | Solve fails open when `allowedBlocks` is missing or `null` | `blockLimits` defaults to `null`, which means "allow everything" (the edit mode value). `crt.json` with `"allowedBlocks": null` overrides the default `{}` (`load-crt-project.ts:143`), and `vm.crtConfig?.allowedBlocks` is `undefined` when no config is set. A student would get the whole palette; the limit check of module 2 treats the same config as "nothing allowed" (`config.allowedBlocks[type] \|\| 0` would even throw on `null`) | S34, S35 |
| D6 | A non-numeric limit shows the block | `filterNotAllowedBlocks` is `!== 0`, so `null`, `false`, `"0"` all count as allowed; the type says number, the file is unvalidated JSON | S36 |
| D7 | Solve block order depends on the key order of `crt.json` | `Object.entries(blockLimits)`: the teacher's click order in edit decides the order the student sees; the same task re-saved after "allow all" has the palette order. Probably unintended, harmless | S6 |
| D8 | The extension loop changes the objects it was given | line 252 writes `extensionCategory.xml`; only the array is copied (143). No effect today (H3) | none (S38 shows the array part) |
| D9 | `blockSeparator` is exported and never used; its comment ("about 28px") contradicts its value `36` | `xml/constants.ts:3` | none, dead code |
| D10 | Tracked tests `can select the stage` (Solve.spec:56, Show.spec:45) cannot fail | `expect(...).toHaveCount(0)` without `await`; already noted by module 6 (its S7, leaf G7) | S11 |

## 5. Needs

| Need | For | Note |
|---|---|---|
| Spec files of this module | all | proposed `src/__tests__/EditToolbox.spec.tsx` (S1, S9 edit part, S11, S13 to S18, S20 to S26, S30, S31, S33) and `src/__tests__/SolveToolbox.spec.tsx` (the solve rows). Do not add to `SolveToolboxCategories.spec.tsx`: it is listed in module 2's `state.json` |
| Helper: category menu texts in order | S1, S4, S5, S7, S8, S12, S19, S26 to S28, S31, S32 | `page.locator(".scratchCategoryMenuItem").allTextContents()` behind an `expect.poll` or `toHaveText([...])`; put it in a new untracked helper or page object (for example `page-objects/toolbox-page.ts` extending `ScratchEditorPage`), not in the tracked `scratch-editor.ts` |
| Helper: data-ids of the flyout blocks in order | S6, S13 to S18 | from `svg.blocklyFlyout .blocklyBlockCanvas > g.blocklyDraggable[data-id]`, top-level only (shadow blocks are nested), sorted by the `translate` y of the element if the DOM order is not the visual order |
| Locator for blocks with a target id | S13, S14, S18, S20 to S23 | `svg.blocklyFlyout .blocklyBlockCanvas g.blocklyDraggable[data-id$='__<opcode>']` |
| Locator for the flyout label | S11, S12, S31 | `svg.blocklyFlyout .blocklyFlyoutLabelText`; confirm the class in the browser |
| Fixtures by `changedTask` | S3, S5 to S8, S10, S12, S19, S22, S24, S28, S35, S36 | `crt` callback for `allowedBlocks`; `project` callback to rename a costume (keep `assetId` and `md5ext`) or to add sounds (a sound needs an asset file in the zip: add it with a second builder step, or use the default edit project for S22) |
| `tasks.assertionTask` as base | S27 to S29 | exists (`tasks/index.ts`) |
| Theme switch | S29, S30 | `pwPage.emulateMedia({ contrast: "more" })` before `goto`; check that the theme really changed (bubble colour) before asserting S29, otherwise the test passes for the wrong reason |
| Language switch | S31 to S33 | `sendTask(..., { params: { language: "fr" } })` or `sendRpc` `setLocale`; module 4's `SolveRpc.spec.tsx` and `Solve.spec.tsx` `keeps the loaded task when the language changes` show the working call. The French scratch texts must be read from the scratch-l10n data, not guessed |
| Direct call of `makeToolboxXML` | S37, S38 | no unit runner; see the note under the scenario table |
| Stage selection in edit | S11, S14 to S18 | `selectStage()` exists; wait on an observable of the rebuilt toolbox (the label or a stage-only block), not on time |

## 6. Corrections from the generate stage (2026-12-08)

Seen in the running app (build target); the scenario table above keeps the predictions, `coverage.md` names the tests.

- `/edit` has the assertions extension loaded before any click: its menu has ten items, the last `Assertions` (`Affirmations` in French). S26 can only pin "once and last".
- The flyout of a sprite in `/edit`, top to bottom, matches the predicted lists of S13 to S18 exactly; the stage lists too, with `looks_switchcostumeto` on the stage showing the backdrop name (D4, now quirk Q26).
- `.blocklyFlyoutLabelText` also holds the category headings of the flyout (one per category), not only the stage label: filter by text.
- Top-level flyout blocks: `svg.blocklyFlyout .blocklyBlockCanvas > g.blocklyDraggable[data-id]`; sorting by the y position gives the palette order. A variable reporter has the variable id as data id, the procedures call has `procedures_call`.
- Field texts of a flyout block come in DOM order with dropdown and number values first for most blocks (`["10", "move", "steps"]`), but not for all (`["Hello!", "2", "say", "for", "seconds"]`, `[" ", "interrupteur"]`); empty inputs render as a non-breaking space.
- S34: before the first load the toolbox shows "All blocks are disabled" and no block (fails closed). D5 is wrong for S34.
- S35: `allowedBlocks: null` gives a success response, then no category, no block and an empty workspace (quirk Q25), not the full palette.
- S29: confirmed (bug B20). In high contrast the zoom button is `/scratch/static/blocks-media/high-contrast/zoom-reset.svg`, so `ScratchEditorPage.zoomResetButtonSelector` does not match; the Motion bubble is `rgb(128, 181, 255)` (default `rgb(76, 151, 255)`).
- S31: category names and the stage label are translated (`Scène sélectionnée: pas de blocs de mouvement`). S32 and S33 confirmed (B22, B21).
- S37, S38: `makeToolboxXML` can be imported in the node process of the Playwright runner when a jsdom window is installed on `globalThis` first (`ToolboxXml.spec.tsx`); the default export arrives nested once (`module.default.default`).
- S39: the task without costumes fails with "The Scratch VM failed to load the project." and the toolbox of the previous task stays.
- S40: a hand-written procedure definition in `project.json` gives a `procedures_call` in My Blocks that a student can drag in; the teacher's report is not reproduced this way.
- S41: confirmed as bug B23 (variable made after switching to Sprite2 in solve is not shown).
