# Scenario coverage: Toolbox generation

One row per scenario of the mapping. T: tested, a named test would fail for it. P: partly tested. W: only a weak test that cannot fail (unawaited `expect`, always equal values). TODO: no test yet. B: blocked, something was tried and the reason is written down. Nothing may stay TODO or W when a module is called done (see SKILL.md, No shortcuts).

Mapping: [mapping.md](mapping.md)

Spec files (new, untracked, in `apps/scratch/src/__tests__/`): `EditToolbox.spec.tsx` (route /edit, 19 tests), `SolveToolbox.spec.tsx` (/solve, 23 tests), `ToolboxXml.spec.tsx` (no route: `makeToolboxXML` called in the node process of the runner with a jsdom window, 2 tests). Page object: `page-objects/toolbox-page.ts` (`ToolboxPage.attach(pwPage)`: `categories`, `getCategory`, `flyoutLabels`, `flyoutBlocks`, `getTargetBlockInToolbox` (suffix locator for `<targetId>__<opcode>`), `flyoutBlockIds`, `flyoutOpcodes`, `fieldTexts`).

Test names are abbreviated with the file prefix: Edit = EditToolbox, Solve = SolveToolbox, Xml = ToolboxXml. "(bug)" means the test asserts the correct behavior under `test.fail()`; each bug test was run once without the marker (2026-12-08) and failed at the assertion its comment names, not earlier.

Generate stage, 2026-12-08: every test was run on the build target, Desktop and iPad, `--retries=0`: 88 of 88 passed except one iPad timeout under full load in Solve "shows an extension block the task lists and hides one listed with zero" (the page took the whole 30 s before `sendTask`; 8 of 8 passed when rerun with `--repeat-each=4`). Filter stage: watch that test.

| # | Scenario | Status | Test or what is missing |
|---|---|---|---|
| S1 | Edit shows the whole palette whatever the config says | T | Edit: shows the editor every block and category whatever the task allows (menu has 10 items: the nine core categories and Assertions, see note 1) |
| S2 | Solve shows only blocks listed with a non-zero value | T | Solve: shows students only the blocks the task lists (exact flyout opcode list) |
| S3 | Solve hides a block listed with 0 | T | Solve: hides a block the task lists with a limit of zero |
| S4 | Solve leaves out every category without an allowed block | T | Solve: shows only the categories that have an allowed block |
| S5 | Category order is fixed | T | Solve: shows the categories in the fixed order whatever the order of the task config |
| S6 | Solve block order follows the config key order; edit follows the palette | T | Solve: shows the blocks of a category in the order of the task config (goto, turnright, movesteps). The edit half is pinned by Edit: shows the eighteen motion blocks for a sprite in palette order (S13) |
| S7 | Solve with nothing allowed shows "All blocks are disabled" | T | Solve: shows one category saying all blocks are disabled when the task allows no block; Solve: ... when the task has no config file (both load test-task first, so the message comes from a rebuild) |
| S8 | No message as soon as one category exists | T | Solve: does not say all blocks are disabled when only the variables are allowed |
| S9 | Variables and My Blocks: flags in solve, always in edit | T | Edit: shows the editor the variables and my blocks categories even when the task disallows them (flags set to false). Solve half: SolveToolboxCategories.spec.tsx of module 2 |
| S10 | Unknown keys are ignored | T | Solve: ignores keys of the task config that are no block |
| S11 | Stage selected: label instead of motion blocks | T | Edit: shows a label instead of the motion blocks when the stage is selected |
| S12 | Solve, stage, no motion block allowed: no motion category | T | Solve: leaves out the motion category for the stage when no motion block is allowed |
| S13 | Motion on a sprite: 18 blocks in palette order | T | Edit: shows the eighteen motion blocks for a sprite in palette order |
| S14 | Looks: sprite and stage variants | T | Edit: shows the looks blocks of a sprite for a sprite and the backdrop blocks for the stage (stage has `looks_switchcostumeto`, showing `backdrop1`: quirk Q26, pinned as it is) |
| S15 | Events: clicked hat depends on the target | T | Edit: shows the clicked hat of the selected target in the events |
| S16 | Control: clone blocks sprite only | T | Edit: shows the clone hat and the delete clone block only for a sprite |
| S17 | Sensing: five blocks sprite only | T | Edit: shows the touching, distance and drag mode blocks only for a sprite |
| S18 | Sound and operators same for stage and sprite | T | Edit: shows the same sound and operator blocks for a sprite and for the stage |
| S19 | Solve, only sprite blocks allowed: stage gets the message | T | Solve: says all blocks are disabled for the stage when only sprite blocks are allowed |
| S20 | Switching the sprite rebuilds the toolbox | T | Edit: rebuilds the toolbox for the sprite that is selected (id prefix of the x position reporter changes; back from the stage it is Sprite2's again) |
| S21 | Default costume and backdrop of the dropdown blocks | T | Edit: offers the last costume of the sprite and the last backdrop in the dropdown blocks |
| S22 | Default sound is the last sound | T | Edit: offers the last sound of the sprite in the sound blocks (two sounds added to Sprite1 by `changedTask` with a silent 8-bit wav built as text, see `silentWav`) |
| S23 | Target without sounds still gets the sound blocks | T | Edit: shows the sound blocks with an empty dropdown for a sprite without sounds |
| S24 | Names with XML special characters | T | Edit: shows costume and backdrop names with xml special characters as they are |
| S25 | Default values of the block inputs | T | Edit: fills the inputs of the blocks with their default values (20 blocks, full text list each) |
| S26 | Edit: a loaded extension is the last category after My Blocks | T | Edit: adds a loaded extension once, as the last category after my blocks (the extension is already loaded in /edit before the click, see note 1; the test pins "once and last") |
| S27 | Solve hides an unlisted extension and its category | T | Solve: hides the blocks and the category of an extension the task does not list |
| S28 | Solve shows a listed extension block, hides one listed with 0 | T | Solve: shows an extension block the task lists and hides one listed with zero |
| S29 | High contrast: unlisted extension blocks still hidden | T | Solve: hides the extension blocks the task does not list in the high contrast theme (bug B20) |
| S30 | Category colours come from the theme | T | Edit: colours the categories with the colours of the theme (Motion bubble `rgb(76, 151, 255)` default, `rgb(128, 181, 255)` high contrast) |
| S31 | French category names and stage label | T | Edit: translates the category names and the stage label |
| S32 | French "all blocks disabled" | T | Solve: translates the category saying all blocks are disabled (bug B22) |
| S33 | French default texts of say, think, ask, join | T | Edit: translates the default texts of the say, think, ask and join blocks (bug B21) |
| S34 | Solve before any task is loaded | T | Solve: shows no block before a task is loaded (shows "All blocks are disabled", not the full palette the mapping predicted, see note 2) |
| S35 | `allowedBlocks: null` | T | Solve: shows no category and no block for a task whose allowed blocks are null (quirk Q25: success response, empty toolbox, empty workspace) |
| S36 | A limit that is not a number | T | Solve: shows a block whose limit is not a number (null, true and "0" all show the block, as predicted; D6 of the mapping, see note 3) |
| S37 | `isInitialSetup = true` (caller level) | T | Xml: builds the stage toolbox without the blocks with localized defaults for the initial setup |
| S38 | A core category given by the caller replaces the built one | T | Xml: puts a core category given by the caller in place of the built one, once |
| S39 | A failure in `getToolboxXML` keeps the previous toolbox | T | Solve: keeps the toolbox of the loaded task when a later task cannot be loaded (the load fails with "The Scratch VM failed to load the project."; the toolbox of test-task stays) |
| S40 | Solve: custom block of the task in My Blocks | T | Solve: offers the custom block of the task in my blocks when the task allows custom blocks (the call is in the flyout and can be dragged into the workspace: the teacher's report is not reproduced with a hand-built definition, see note 4); Solve: offers no custom block when the task does not allow custom blocks |
| S41 | Solve: variable made in the second sprite is in its Variables category | T | Solve: shows the variables made in the second sprite in its variables category (bug B23); counterpart that passes: Solve: shows the variables made in the first sprite in its variables category |

## Notes for later stages

1. `/edit` has the assertions extension loaded before any click: the menu already ends with `Assertions` (French `Affirmations`) for the default project and for test-task. S1, S26, S30, S31 expect that 10th item.
2. S34: before the first load `vm.crtConfig` is not undefined (the mapping's D5 assumed it was): the toolbox fails closed with the message. D5 is wrong for S34 and half right for S35 (see Q25).
3. S36 / D6: a limit of `null`, `true` or `"0"` shows the block. Not logged as a bug or quirk on its own (the config is hand-made JSON and module 5's Q14 already records that the config is not validated); the test pins it.
4. S40: the report (custom block missing from My Blocks) was not reproduced with a definition written into `project.json` by hand (one input, `customBlocks: true`). A task saved by the editor may differ (another proccode, a definition in another sprite, `customBlocks` missing). Not a blocker for this row; a human with the teacher's file could add a variant.
5. S41: the global variable is created (it is in the `Stage` of the submission, the local one in `Sprite2`), but neither is shown in the flyout of Sprite2, and the global one is not shown in Sprite1 either after switching. The same steps on Sprite1 work (counterpart test), and in `/edit` on Sprite2 they work (probe, no test). So the fault is in solve mode after a sprite switch.
6. The four bug tests (`test.fail()`): B20 (S29), B21 (S33), B22 (S32), B23 (S41). Their first steps also act as preconditions; a precondition failure would also make them pass, which the filter stage should keep in mind.

## Review (stage 4, 2026-12-08, fresh agent)

**Filter 1 and 2 run.** When the review started, filter stage 3 had no result (its report stopped at "Environment"). The run of that stage (bash pid 61204, started 09:31:57) was still alive, and the review agent's own run (09:34:45) overlapped it: two runs at once on the same files, report and `%TEMP%/filter-run` folder. The agent could not stop either process (permission refused). The results below come from the section of `filter-report-review.txt` (a copy of `%TEMP%/filter-report-toolbox-generation.txt` in this folder) whose repeat table is complete: 10 runs per test on Desktop and iPad Mini, under the load of two runs at once, so failures are more likely than normal, not less. The other repeat table in the same file (iPad 3/10 everywhere, "worker process exited unexpectedly (code=3221225794)", "Target crashed", `ERR_CONNECTION_REFUSED`) is the machine running out of resources with two runs: do not judge from it. Its isolated reruns (Desktop, 1 worker, 20 runs per test) kept running after this review ended; they only add data.

- Filter 1: all three files in the expected place and listed by the runner; no type errors.
- Filter 2: 42 of 44 tests 10/10 on both projects. Two were 9/10 on Desktop with a 30 s timeout under the double load and 20/20 alone: Solve "shows one category saying all blocks are disabled when the task allows no block" (timeout in `beforeEach`), Solve "shows the variables made in the second sprite in its variables category" (bug test B23). The generate stage's watch item (Solve "shows an extension block the task lists and hides one listed with zero", one iPad timeout) was 10/10 on both. No unstable test: none is held for filter 2.
- Script hints: no unawaited locator expectations, no `waitForTimeout`; lint clean.

**Verdicts.** Filter 3 = pins a scenario row no other test pins (checked against `Solve.spec.tsx`, `Edit.spec.tsx`, `ModeControls.spec.tsx`, `SolveTaskCases.spec.tsx`, `SolveToolboxCategories.spec.tsx`, `CustomBlocks.spec.tsx`, `SolveBlockLimits.spec.tsx`). F2 is the repeat count (Desktop / iPad).

| Test | Row | F1 | F2 | F3 | F4 | F5 | Verdict |
|---|---|---|---|---|---|---|---|
| Edit: shows the editor every block and category whatever the task allows | S1 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: shows the editor the variables and my blocks categories even when the task disallows them | S9 | ok | 10/10, 10/10 | ok (solve half is module 2's) | ok | ok | keep |
| Edit: shows a label instead of the motion blocks when the stage is selected | S11 | ok | 10/10, 10/10 | ok (ModeControls pins only the hidden block, in solve) | ok | ok | keep |
| Edit: shows the eighteen motion blocks for a sprite in palette order | S13 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: shows the looks blocks of a sprite for a sprite and the backdrop blocks for the stage | S14 | ok | 10/10, 10/10 | ok | **flag**: pins Q26 (switch costume on the stage) | ok | **hold**: known quirk? |
| Edit: shows the clicked hat of the selected target in the events | S15 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: shows the clone hat and the delete clone block only for a sprite | S16 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: shows the touching, distance and drag mode blocks only for a sprite | S17 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: shows the same sound and operator blocks for a sprite and for the stage | S18 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: rebuilds the toolbox for the sprite that is selected | S20 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: offers the last costume of the sprite and the last backdrop in the dropdown blocks | S21 | ok | 10/10, 10/10 | ok | ok (stock Scratch does the same) | ok | keep |
| Edit: offers the last sound of the sprite in the sound blocks | S22 | ok | 10/10, 10/10 | ok | ok | ok (`silentWav` is needed: `tinyWav` of target-pane.ts has bytes of 128, which `changedTask` rawFiles would mangle as text) | keep |
| Edit: shows the sound blocks with an empty dropdown for a sprite without sounds | S23 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: shows costume and backdrop names with xml special characters as they are | S24 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: fills the inputs of the blocks with their default values | S25 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: adds a loaded extension once, as the last category after my blocks | S26 | ok | 10/10, 10/10 | ok, narrow: the blocks part is in Edit.spec "can load assertions extension"; the menu after the click (one Assertions category, last) is pinned only here | ok | ok | keep |
| Edit: colours the categories with the colours of the theme | S30 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: translates the category names and the stage label | S31 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Edit: translates the default texts of the say, think, ask and join blocks (bug B21, `test.fail`) | S33 | ok | 10/10, 10/10 | ok | ok: expected French texts checked against `scratch-l10n` blocks-msgs (`Bonjour !`, `Quel est ton nom ?`, `pomme`, `banane`, `dire %1`, `demander %1 et attendre`, `regrouper %1 et %2`) | ok | keep |
| Solve: shows students only the blocks the task lists | S2 | ok | 10/10, 10/10 | ok (Solve.spec pins the config buttons, not the exact flyout) | ok | ok | keep |
| Solve: hides a block the task lists with a limit of zero | S3 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: shows only the categories that have an allowed block | S4 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: shows the categories in the fixed order whatever the order of the task config | S5 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: shows the blocks of a category in the order of the task config | S6 | ok | 10/10, 10/10 | ok | **flag**: pins D7, logged as Q28 | ok | **hold**: known quirk? |
| Solve: shows one category saying all blocks are disabled when the task allows no block | S7 | ok | 9/10, 10/10; alone 20/20 | ok | ok | ok | keep |
| Solve: shows one category saying all blocks are disabled when the task has no config file | S7 | ok | 10/10, 10/10 | ok (SolveTaskCases pins only one hidden block) | ok | ok | keep |
| Solve: does not say all blocks are disabled when only the variables are allowed | S8 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: ignores keys of the task config that are no block | S10 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: leaves out the motion category for the stage when no motion block is allowed | S12 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: says all blocks are disabled for the stage when only sprite blocks are allowed | S19 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: hides the blocks and the category of an extension the task does not list | S27 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: shows an extension block the task lists and hides one listed with zero | S28 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: hides the extension blocks the task does not list in the high contrast theme (bug B20, `test.fail`) | S29 | ok | 10/10, 10/10 | ok | ok (waits for the high-contrast zoom icon, so the theme did change) | ok | keep |
| Solve: translates the category saying all blocks are disabled (bug B22, `test.fail`) | S32 | ok | 10/10, 10/10 | ok | ok (`fr.json` text) | ok | keep |
| Solve: shows no block before a task is loaded | S34 | ok | 10/10, 10/10 | ok | ok (fails closed) | ok | keep |
| Solve: shows no category and no block for a task whose allowed blocks are null | S35 | ok | 10/10, 10/10 | ok | **flag**: pins Q25 | ok | **hold**: known quirk? |
| Solve: shows a block whose limit is not a number | S36 | ok | 10/10, 10/10 | ok | **flag**: pins D6 (`"0"` shows the block), logged as Q27 | ok | **hold**: known quirk? |
| Solve: keeps the toolbox of the loaded task when a later task cannot be loaded | S39 | ok | 10/10, 10/10 | ok (SolveTaskCases pins only the error) | ok | ok | keep |
| Solve: offers the custom block of the task in my blocks when the task allows custom blocks | S40 | ok | 10/10, 10/10 | ok (CustomBlocks pins a block the student makes, not one from the task) | ok | ok | keep |
| Solve: offers no custom block when the task does not allow custom blocks | S40 | ok | 10/10, 10/10 | ok, narrow (SolveToolboxCategories pins the missing My Blocks; this pins the definition kept and no call) | ok | ok | keep |
| Solve: shows the variables made in the first sprite in its variables category | S41 | ok | 10/10, 10/10 | ok | ok | ok | keep |
| Solve: shows the variables made in the second sprite in its variables category (bug B23, `test.fail`) | S41 | ok | 9/10, 10/10; alone 20/20 | ok | ok | ok | keep |
| Xml: builds the stage toolbox without the blocks with localized defaults for the initial setup | S37 | ok | 10/10, 10/10 | ok | ok | **needs a human**: see below | **hold** |
| Xml: puts a core category given by the caller in place of the built one, once | S38 | ok | 10/10, 10/10 | ok | ok | **needs a human**: see below | **hold** |

Totals: 44 tests, keep 38, hold 6, delete 0. No test removed from a file.

**Why the two Xml tests are held.** They are the repo's only node-side unit tests: no page, no page object, a jsdom window installed on `globalThis` for the runner process (removed in `afterAll`). `jsdom` is not a dependency in `apps/scratch/package.json`; it is only present in `node_modules` through another package, so the file breaks when that package drops it. They also run once per Playwright project (Desktop and iPad) for nothing, and print `Translation for "crt.gui.toolbox.allBlocksDisabled" in "en" is missing` to stderr on every run. The inputs they cover (`isInitialSetup = true`, a core category from the caller) are never passed by the app. A maintainer must decide whether this kind of test is wanted (and whether to add `jsdom` as a dev dependency); there is no repo abstraction they should have used instead, so this is not a structural delete.

**Cosmetic fixes.** None applied. Moving `import type { Page } from "playwright/test"` in `SolveToolbox.spec.tsx` to the top was tried and reverted: the repo's `import/order` rule wants it where it is.

**For mutation testing.** Bug tests (`test.fail`) pass while the bug is present, so a mutant that breaks their precondition steps makes them pass too; do not count them as killers.

## Record (stage 5, 2026-12-08)

- `testgen-state.mjs check`: total 41, tested 41, blocked 0, open 0.
- Spec files (untracked, `src/__tests__`): `EditToolbox.spec.tsx` (19 tests, 1 `test.fail`), `SolveToolbox.spec.tsx` (23 tests, 3 `test.fail`), `ToolboxXml.spec.tsx` (2 tests, node side); page object `page-objects/toolbox-page.ts` (untracked). Counted from the files at record time: 44 tests, as in the review.
- Verdicts unchanged from the review: keep 38, hold 6, delete 0.
- Bugs of this module: B20 (S29), B21 (S33), B22 (S32), B23 (S41). Quirks: Q25 (S35), Q26 (S14), Q27 (S36), Q28 (S6). All four bugs and four quirks were already in `bugs.md`; the record stage added the not-exercised suspicions (D3 multi-line half, D8, D9) and the gaps of this module to `bugs.md`, no new B or Q number.
- Stray process: at record time (10:25) the `run-filters.sh` run started by the review agent at 09:34:45 (pid 2225 in the Git Bash process list) was still alive, doing its isolated Desktop reruns (20 runs per test). Its partial results in `%TEMP%/filter-report-toolbox-generation.txt` show failures only of the kind `page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3103/...` and one "no tests ran" (the preview server was not there, not a test fault): Edit S1 18/20, Edit S11 19/20, the other Edit tests read so far 20/20. They change no verdict. The process was not stopped (the review agent's attempt was refused); a human may end it. The copy `filter-report-review.txt` in this folder is the report the verdicts were made from.
