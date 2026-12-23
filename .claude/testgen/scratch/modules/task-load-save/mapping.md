# Module 5: task load and save of the scratch app

## Contents

- Conventions (pointer)
- Source of the module
- Abstract model: valid and invalid task, config merge, what load changes, what save writes, round trip
- Scenario table (S1 to S25) and what is new (fixtures, helpers)
- Weak existing tests
- Candidate defects found by reading
- Fault tree (32 leaves, estimated coverage)
- What cannot be observed from Playwright
- Mutants file
- Using this as the driver

Draft, built by reading code and test bodies in `collimator/apps/scratch` (paths below are relative to it). Nothing here was run: leaf coverage and the candidate defects are from reading, and have to be checked with characterization tests and mutants.

## Conventions

See [conventions-collimator-scratch.md](conventions-collimator-scratch.md). Additions for this module:

- Loading goes through `loadTask(pwPage, task, expectError)` (`__tests__/helpers.ts:63-115`). It always sends `id: 0` and `language: "en"`, and waits with `waitForPostedMessage(pwPage, "loadTask")`, which returns as soon as **any** `loadTask` response exists. A second load in the same page therefore reads the response of the first (`findPostedMessage` takes the first match, line 98). Every row that loads two tasks in one page needs a new helper with a unique id (see "New helpers").
- Broken tasks are built in code with JSZip (`tasks/invalid-tasks.ts`), valid variants are directories zipped by `zipDirectory` (`tasks/helpers.ts`). A variant of a valid task should be built in code from the zip of `tasks/test-task` (load with JSZip, edit `crt.json`, regenerate), not copied into a new directory.
- Fixture note: six assertion fixtures carry a `taskBlockIds` key in `crt.json` (`tasks/assertion-task/crt.json:7`, `assertion-task-endless`, `-two-assertions`, `-two-sprites`, `-no-after-run-hat`, `-direction-and-size`). The code never reads it (candidate defect 8).

## Source of the module

Docs: `docs/scratch/scratch.md`, "The Scratch .sb3 format" (lines 39-47) and "ClassMosaic config" (line 76-78: one sentence, "an additional `crt.json` file into the zip archive"). The docs do not list the keys, the defaults or the errors. The type is the only description (`types/scratch-vm-custom.ts:68-92`).

| File | Lines | Part of this module |
|---|---|---|
| `src/vm/load-crt-project.ts` | 1-201 | everything: asset check (28-51), zip (66-78), project.json (85-102), assets (109-119), crt.json and merge (127-145), the entry `loadCrtProject` with the queue (152-201) |
| `src/vm/save-crt-project.ts` | 1-61 | `saveCrtProject` (9-26, writes `crt.json`), `prepareCrtProjectForExport` (28-61, round-trip reload) |
| `src/vm/default-crt-config.ts` | 1-9 | the defaults (30 s from `utilities/constants.ts`, `defaultMaximumExecutionTimeInMs = 1000 * 30`) |
| `src/vm/index.ts` | 54-81 (extension loading), 83-95 (`isTaskBlock` marking, `clearStartState`), 97-122 (start state snapshot at green flag, `toJSON` patch), 124-134 | task blocks marking at load, extension loading, start state used at save |
| `src/vm/target-state.ts` | 1-144 | what the start state remembers and restores for serialization (the submission) |
| `src/vm/utils.ts` | 1-9 | `iterateAllBlocks` |
| `src/errors/scratch/{base,codes,inner,wrapper,index}.ts` | | error classes and codes (`InvalidZip`, `MissingProjectJson`, `InvalidProjectJson`, `CrtConfigParseError`, `VmLoadError`, `MissingAssets` inner; `CannotLoadProject`, `CannotExportProject`, `CannotSaveProject`, `CannotGetTask`, `TimeoutExceeded` wrapper; `InvalidFormat`, `Unknown` never thrown) |
| `src/exceptions/MissingAttributesError.ts` | 1-11 | `MissingAttributeError`, not used by load or save (grep finds no use in this module) |
| `src/types/scratch-vm-custom.ts` | 68-92 | `ScratchCrtConfig`, `ScratchProject` (only `targets`, costumes, sounds are typed) |
| `src/hooks/useEmbeddedScratch.ts` | 40-108 (messages), 144-237 (`getSubmission`, only the call to `prepareCrtProjectForExport`, the `vm.toJSON()` and where it reads `maximumExecutionTimeInMs`), 284-317 (code to message), 327-344 `getTask`, 346-368 `loadTask`, 370-376 `importTask`, 378-391 `exportTask`, 393-454 `loadSubmission`, 463-469 `setScratchLocale` | the calls into load and save. The RPC layer itself (dispatch, timeouts, run) is module 4 |
| `src/components/CrtHoc.tsx` | 78-84 | `patchScratchVm` and the default extensions at VM creation |
| `src/containers/customized-scratch-containers/Gui.tsx` | 206-228 | loads the default project when the VM is empty |
| `src/hooks/useCrtConfig.ts` | 1-23 | the React side of `CRT_CONFIG_CHANGED` (only the stage interaction flag, `Gui.tsx:465`, goes through it) |
| `libraries/iframe-rpc/src/methods/load-task.ts` | 24-26 | `isLoadTaskWithTask`: `"task" in params` |

Not part of the module (modules 1 to 4): the assertions extension internals, the freeze and block-limit logic, the run and the assertion check in `getSubmission`. This module owns **how the config values are read at load and written at save**; the rows below touch a value only to see that it arrived.

## Abstract model

### Valid and invalid task

`loadCrtProject(vm, input)` (`load-crt-project.ts:152`). For an `ArrayBuffer`, in this order (the first failure wins):

| # | Check | Error (inner) | Message source (shown to the platform) |
|---|---|---|---|
| 1 | `JSZip.loadAsync` succeeds (`66-78`) | `InvalidZipError` "Failed to load ZIP file" | `messages.invalidZip`: "The project file is not a valid ZIP archive." |
| 2 | file `project.json` at the zip root (`86-90`; `zip.file(name)` is an exact path match, so `folder/project.json` does not count) | `MissingProjectJsonError` | `messages.projectJsonMissing`: "The project file is missing project.json." |
| 3 | `project.json` is JSON (`94-99`; any JSON value passes, `null`, `[]`, `5`) | `InvalidProjectJsonError` | `messages.invalidProjectJson`: "The project.json file is not valid JSON." |
| 4 | every costume and sound of every target has the file `<assetId>.<dataFormat>` at the root (`28-51`, `109-119`); all missing names are collected | `MissingAssetsError(list)` | `messages.missingAssets` with `{assets}` = names joined by ", " (`useEmbeddedScratch.ts:311-314`) |
| 5 | `crt.json`, if present, is JSON (`132-140`) | `CrtConfigParseError` | `messages.crtConfigParseError` |
| 6 | `vm.loadProject(input)` (`180`): scratch's own parser, which re-opens the zip | any exception becomes `VmLoadError` (`187-188`) | `messages.vmLoadError` |

Anything thrown that is not a `ScratchProjectError` is mapped to `VmLoadError` (`183-188`): this includes the `TypeError` of step 4 when `project.targets` is missing or not iterable (`{}`, `null`, `5`), so those get the "VM failed" message, not the "invalid JSON" one. A target without `costumes` or `sounds` is tolerated by step 4 (`|| []`, lines 35, 42), but scratch's own loader then rejects `{}` targets (the existing test shows an error).

Order matters: a task with missing assets **and** a broken `crt.json` reports the assets. A task with a broken `crt.json` is reported only after `project.json` and the assets are accepted, and **before** the VM loaded anything.

Then `useEmbeddedScratch.loadTask` wraps every failure in `CannotLoadProjectError(<localized message of the inner code>)` (`366`), so the platform sees code `CannotLoadProject` and a message string. `importTask` is `loadTask` (`370-376`). In the test harness the response is `{error: <string>}`; the existing tests check only `expect.any(String)`.

Not a valid task, per the docs and the code: no check at all of `crt.json` content (type, ranges), of block ids, of asset content (the check is by name only), of `targets` being an array of objects.

A non-`ArrayBuffer` input (`171`) is passed to `vm.loadProject` with no validation and no `crt.json`: this is the path of the default project (`Gui.tsx:218`, data from scratch storage) and gives the default config without `CRT_CONFIG_CHANGED`.

### Config

`defaultCrtConfig` (`default-crt-config.ts:4-9`): `allowedBlocks: {}`, `freezeStateByBlockId: {}`, `maximumExecutionTimeInMs: 30000`, `enableStageInteractions: false`.

Merge (`load-crt-project.ts:130, 143, 166`): **shallow, one level**: `{...defaultCrtConfig, ...config}`. Consequences, all read from the code:

- a key present in `crt.json` replaces the default completely: `"allowedBlocks": {"a": 1}` has no other entries, `"freezeStateByBlockId": null` or `"maximumExecutionTimeInMs": "5"` are kept as they are (no validation);
- an absent key gets the **same object** as the default (`allowedBlocks`, `freezeStateByBlockId` are shared references with the module constant, candidate defect 1);
- unknown keys are kept in `vm.crtConfig` and written back by `saveCrtProject` (so `taskBlockIds` in the fixtures survives an export);
- a `crt.json` that is valid JSON but not an object: `null`, `5`, `true` add nothing (the spread of a primitive is empty), an array or a string adds the keys `"0"`, `"1"`...; no error;
- without a `crt.json` the config is a shallow copy of the default (`130`), line 166 does the same before anything is read.

Where each value is read after load: `allowedBlocks` in `blocks/block-config.ts:162-216` and `containers/.../Blocks.tsx:754` (solve only); `freezeStateByBlockId` in `blocks/freeze-task-blocks.ts:127,146` (module 3); `maximumExecutionTimeInMs` in `useEmbeddedScratch.ts:159,205` (as a `setTimeout` delay, no check); `enableStageInteractions` in `Gui.tsx:465` through `useCrtConfig`, which only updates on `CRT_CONFIG_CHANGED` (`useCrtConfig.ts:15`) and in `TaskConfig.tsx:116-117` (edit).

### What load changes in the VM

1. `vm.crtConfig` is replaced twice before parsing is done (lines 166 and 130), then by the merged object (143). It is replaced **even if the load later fails** (candidate defect 2).
2. `CRT_CONFIG_CHANGED` is emitted with the new config (177) **before** `vm.loadProject` (180). Only the stage interaction flag listens through React.
3. `vm.loadProject` replaces the targets and loads the extensions listed in `project.json` through the patched `loadExtensionURL` (`vm/index.ts:54-81`): `ExtensionId.Assertions` only, an unknown id returns 0 without registering anything (`75-77`), an already loaded id returns 0 (`61-63`).
4. `PROJECT_LOADED` runs the handler of `vm/index.ts:84-94`: `isTaskBlock = vm.taskBlockIds ? vm.taskBlockIds.has(block.id) : true` for **every** block of every target, then `clearStartState`. `vm.taskBlockIds` is set only by `loadSubmission` (`useEmbeddedScratch.ts:416`) and never cleared.
5. The initial state of the sprites is **not** captured at load: it is captured at the first green flag (`vm/index.ts:103-106`, `backupTargetsState` returns early if a state exists, `target-state.ts:126-129`) and cleared by the next load.
6. `loadTask` also sets the locale from `params.language` first (`348`), whatever happens next, and, for a solving student, posts `postTaskStarted` (`359`, `emitTaskStarted`, `268-282`).
7. Calls while loading are queued: a second call returns at once (`156-161`), only the last queued input is loaded afterwards (`194-200`).

### What save writes

- Edit `exportTask` (`useEmbeddedScratch.ts:378`): `saveCrtProject`: `vm.saveProjectSb3()` (project.json plus assets, in the VM's own order and ids) plus `crt.json = JSON.stringify(vm.crtConfig)` (`save-crt-project.ts:15`), regenerated as DEFLATE level 6, filename `SCRATCH_TASK_EXPORT_FILENAME`. The whole config, **with the defaults filled in** and unknown keys.
- Edit `getTask` (`327-344`): `getSubmission` (which reloads the project once, see below), then `prepareCrtProjectForExport`: save, reload the saved zip through `loadCrtProject` (to make asset ids equal to those of the submission), restore `isTaskBlock` by block id, save again (`save-crt-project.ts:28-61`). Returns `{file, initialSolution: submission}`.
- Solve `getSubmission` (`144-237`): stops all, `prepareCrtProjectForExport(vm)` (the result is **discarded**, only its reload side effect is used), then `vm.toJSON()` (patched to restore the start state during serialization, `vm/index.ts:111-121`). The submission file is `project.json` only, as a `Blob` of type `application/json`: **no zip, no assets, no `crt.json`**. The platform stores the task (zip with `crt.json`) separately, and `loadSubmission` merges the two (`393-454`): it replaces `project.json` of the task zip by the submission, sets `vm.taskBlockIds` to the block ids of the **task's** `project.json`, and calls `loadCrtProject`, so the config comes from the task's `crt.json`.

### Round-trip expectations (per reading, to be confirmed)

- load(export(T)) equals T for the project and the config, **after** defaults are filled in: a task without `crt.json` or with a partial one gets a full `crt.json` on export; unknown keys, stale ids in `freezeStateByBlockId` and values of the wrong type survive unchanged.
- An export does not change the visible state: buttons, labels, blocks. `getTask` reloads the project twice (once inside `getSubmission`, once in `prepareCrtProjectForExport`), so it must still look the same after.
- The start positions (not the run positions) go into the exported project and the submission.
- `exportTask` after a config edit (limits, stage interactions, freeze clicks) contains the edit.

## Scenario table

"Today" is the concrete Playwright setup on the existing fixtures (`tasks/test-task`: `crt.json` with `allowedBlocks` (3 entries), `freezeStateByBlockId` (2 entries), `maximumExecutionTimeInMs: 5000`, **no** `enableStageInteractions`). "Code-built" means a task built in code in the style of `invalid-tasks.ts`. Bold rows are the first generation targets. Expected results come from reading, not from a run.

| # | Abstract scenario | Today (concrete setup) | Expected result | Why | Existing |
|---|---|---|---|---|---|
| S1 | Valid task with a full `crt.json` loads and its values arrive (edit and solve) | `TestTaskPage.load` on `/edit` and `/solve` | limit buttons show 7, 2, ∞, freeze symbols `✍️`, `🔒`, `+`; blocks are there | merge, `CRT_CONFIG_CHANGED`, `vm.loadProject` | `can load task via window.postMessage` (Edit), `loads the allowed blocks correctly`, `loads the initial task blocks` (Solve, Show, ShowOnlyCode) |
| **S2** | **Task without `crt.json`** | code-built from the zip of `test-task` without the file; load on `/solve` and `/edit` | loads; no limit button enabled (all limits default empty), no freeze state, no crash; an export now contains a full `crt.json` | `loadCrtConfig` `130` | none. New fixture in code. |
| **S3** | **Partial `crt.json` (only `allowedBlocks`) gets the other defaults** | code-built: `crt.json` `{"allowedBlocks":{...}}`; load on `/edit`, export, read `crt.json` | the export has all four keys: `freezeStateByBlockId: {}`, `maximumExecutionTimeInMs: 30000`, `enableStageInteractions: false` | shallow merge `143` | none. New fixture in code, new helper to read the blob. |
| **S4** | **Unknown keys survive, and an unknown key does no harm** | code-built: `crt.json` plus `"someFutureKey": {"a": 1}` | loads as S1; the export contains `someFutureKey` unchanged | spread keeps unknown keys | none (the assertion fixtures carry `taskBlockIds` but no test reads the export) |
| **S5** | **Edit: export contains the loaded config and the project** | load `test-task` on `/edit`, `exportTask`, read the blob inside the page, unzip it in node | zip has `project.json`, `crt.json` equal to the loaded one plus defaults, every asset of `project.json` | `saveCrtProject` | `can export task via window.postMessage` checks only `result.file: {}` and the file name. New helper `readPostedBlob`. |
| **S6** | **Edit: round trip, export then load again** | export (S5), feed the buffer to a new load (`loadTask` with the buffer), compare buttons and block counts | same buttons, same counts, a second export has the same `crt.json` | round-trip property | none. New helper (load from buffer with unique id). |
| **S7** | **Edit: a config edit is in the export** | change a block limit in the block config, tick the stage interaction box in the task config, click a freeze button, export | `crt.json` has the new limit, `enableStageInteractions: true`, the new freeze state | export reads `vm.crtConfig` at save time | none (`can update the block config...` tests do not export). New helper. |
| S8 | Edit: `getTask` returns the task and a submission, and the editor looks unchanged after | `can get task via window.postMessage`, then look at buttons, counts and delete a block | shape as in the test; after it buttons, labels, block counts unchanged and task blocks still marked | `prepareCrtProjectForExport` reload and `isTaskBlock` restore (`45, 51-55`) | `can get task via window.postMessage` (shape only) |
| **S9** | **Solve: the submission file is the project only and carries the start state** | load, append blocks, run the green flag until the sprite moves, `getSubmission`, read the blob as text | JSON with `targets`, **no** `crt.json`, sprite at its start x, y (not the moved position), the appended blocks present | `patchSerialization` `111-121` | `can get submission via window.postMessage` (shape), `reports the submission of the solved task...` (assertions only). New helper `readPostedBlob`. |
| **S10** | **Load a submission over a task** | RPC `loadSubmission` with the task zip and a submission JSON that has one more block than the task | the extra block is shown, the limits and freeze states of the task `crt.json` apply, the task blocks cannot be deleted and the extra block can | `loadSubmission` `393-454`, `vm/index.ts:88` with `taskBlockIds` | none: the method is never called by a test. New helper to send it with two blobs. |
| **S11** | **Load a second task in the same page replaces the first, with no leak** | load `test-task`, then a code-built task without `crt.json` (for example S2), same page | blocks and buttons of the second only, no limits of the first | `166` reset, `vm.loadProject` | none. New helper (unique id). |
| **S12** | **Defaults are not polluted across loads** | edit mode, load a task without `allowedBlocks` key, set a limit in the block config, tick "allow variables", click a freeze button; load a second task without those keys; read buttons and export | the second task has no limit, no variables flag, no freeze state | `{...defaultCrtConfig}` shares nested objects, mutations at `block-config.ts:178,187`, `TaskConfig.tsx:237,252`, `freeze-task-blocks.ts:81` (candidate defect 1) | none. New fixtures in code, new helper. |
| S13 | Locale: `loadTask` with `language: "fr"` (also error text in that locale) | `loadTask` with `language: "fr"` through a new helper; for the error variant load a broken task with `fr` | UI in French (`Scène`), `postTaskStarted.params.locale` is `"fr"`; an error message is French | `setScratchLocale` `348`, `currentLanguage` `248,465`, `getErrorMessage` `303-317` | `reports a task-started activity once the task is loaded` (only `en`, which is also the initial value of `currentLanguage`), `keeps the loaded task when the language changes` (`setLocale`, not `loadTask`). New parameter in the helper. |
| S14 | Extension: a task whose `project.json` lists the assertions extension loads it, also after a reload | `AssertionTaskPage.load`, then `getSubmission` (reload inside) | extension blocks in the toolbox, assertions run | `patchExtensionManager` `54-81` | `loads assertions extension if task contains assertion blocks` (Solve), assertion specs (reload through `getSubmission`). The `has(id)` guard has no direct test. |
| S15 | Extension: unknown extension id in `project.json` | code-built: add `"extensions": ["pen"]` to a valid project | loads without error (the id is ignored, `default: break`); no new blocks | `75-77` | none. Characterize first; the result of the VM for blocks of an unknown extension is open. |
| S16 | Boundary values of the config: zero, negative, huge, non-number time limit; `enableStageInteractions: true` | code-built: `maximumExecutionTimeInMs` `0`, `-1`, `1e10`, `"5"`, `null` and `enableStageInteractions: true` | task loads (no validation); with `true` the stage accepts clicks in solve; the time values change when `getSubmission` completes (`1e10` is above 2^31-1, so `setTimeout` fires at once, candidate defect 7) | `159, 205`, `Gui.tsx:465` | the time limit 1000 of `assertion-task-endless` is used by `reports the assertions as they stand when the task runs longer than its time limit`. Nothing for the rest. |
| S17 | Freeze state and block ids that do not fit | code-built: state `"foo"`; an entry for a block id that does not exist | loads, no crash; the stale entry stays in the export | no validation | none (see `block-freezing-mapping.md` S24, same fixtures) |
| S18 | Not a zip: random bytes, empty file, a text file | code-built `TestTask` with `file: Promise.resolve(Buffer.from("not a zip"))` | error response with the ZIP message | `loadZip` `66-78` | none |
| S19 | Zip without `project.json`, or with it in a folder | code-built: `crt.json` and an asset only; and `folder/project.json` | error with the `project.json` message | `parseProjectJson` `86-90` | none |
| S20 | `project.json` is not JSON, or is JSON of the wrong shape (`null`, `{}`, `[]`) | code-built | text not JSON: the "not valid JSON" message. `null`, `{}`: "VM failed to load" message (the `TypeError` of `project.targets`) | `94-99`, `34`, `183-188` | none |
| S21 | Assets missing: costumes, sounds, both; the message lists them | `createMissingAssetsTask` (one costume present, one costume and one sound missing) | error whose text lists `costume2.svg, sound1.wav` | `getMissingFilenames`, `useEmbeddedScratch.ts:311` | `returns missing files when some are not in zip` (the response only has to be an error, the text is not read) |
| S22 | Asset with the wrong format or name | code-built: costume `a.png` listed, `a.svg` in the zip; `assetId.png` in a subfolder; upper-case extension | error naming `a.png` | file name built by `${assetId}.${dataFormat}` (`36, 43`) | none |
| S23 | No targets, and targets without costumes or sounds | `createNoTargetsTask`, `createNoCostumesOrSoundsTask` | error; the previous (empty) editor stays | `vm.loadProject` failing (`VmLoadError`) | `handling project with no targets`, `handling targets with no costumes or sounds` (error response and 0 blocks) |
| **S24** | **`crt.json` is not JSON** | code-built: valid project, `crt.json` = `{not json` | error with the `crt.json` message; **and** the previously loaded task is still shown with its limits and freeze states | `loadCrtConfig` `135-140`; the config was already replaced at `166` (candidate defect 2) | none |
| **S25** | **A failed load after a good one** (any error above) | load `test-task`, then a broken task, same page; read blocks and buttons | per the code: the first task's blocks stay, and its limit buttons and freeze states are gone (config reset to default at `166`); decide with a characterization test | `166` before validation | none. New helper (unique id). |

Rows not listed because they only repeat another: `importTask` is the same code as `loadTask` (one RPC test would do). Two `loadTask` calls in quick succession (queue, `156-161`, candidate defect 3) can be added to S11 with a helper that sends two messages without waiting.

### New fixtures and helpers

- **In code** (zip of `test-task` edited with JSZip, or built as `invalid-tasks.ts`): S2, S3, S4, S12, S15, S16, S17 (as in freezing S24), S18 to S20, S22, S24. A small builder `taskFromTestTask(edit: (zip) => Promise<void>)` would serve all of them and the broken ones.
- **Helper `loadTaskFile(pwPage, buffer, { id, language, expectError })`**: unique `id`, response matched by id (like `requestSubmissionMessage` in `submission-helpers.ts`), `language` parameter. Needed for S11, S12, S13, S25, S6.
- **Helper `readPostedBlob(pwPage, method)`**: inside the page, take the `Blob` in `window.postedMessages` (the mock stores the object by reference, so the blob is still real there), return its bytes as base64 to node, unzip with JSZip. Needed for S3 to S7, S9. Not yet checked that the blob survives the RPC wrapper; if it does not, the fallback is to read the last `file` argument at the `postMessage` stub.
- **Helper to send `loadSubmission`** with two blobs: S10.
- **Page object**: a `TaskLoadPage` extending `ScratchEditorPage`, instead of more members in `test-task.ts`.

## Weak existing tests

- `returns missing files when some are not in zip`, `handling project with no targets`, `handling targets with no costumes or sounds` (`Solve.spec.tsx:500-528`): `loadTask(..., true)` only checks `error: expect.any(String)`. They pass for **any** error, so they cannot tell the six validation steps apart. The mock assets are the text `"mock"` (`invalid-tasks.ts:32`), so scratch's loader may reject the missing-assets task even without the asset check (I did not run it). `expect(...blocksOfCurrentTarget).toHaveCount(0)` holds as well for a page where nothing was loaded.
- `can export task via window.postMessage` and `can get task via window.postMessage` (`Edit.spec.tsx:66-128`): `file: {}` for the blob (a Blob serializes to `{}`), so the content of the zip is never looked at. They wait on `postedMessages.length > 1`, which is the loadTask response plus the answer.
- `can get submission via window.postMessage` (`Solve.spec.tsx:95-122`): same, `file: {}`, `passedTests: []`.
- `reports the assertions as they stand when the task runs longer than its time limit` (`SolveAssertionVariants.spec.tsx:203-215`) is the only test that depends on `maximumExecutionTimeInMs` from `crt.json`, and only through the 30 s Playwright test timeout: with the default 30 s limit the same test needs more than the timeout. It would not fail for 10 s versus 1 s.
- `reports a task-started activity once the task is loaded` asserts `locale` `"en"`, which is also the initial `currentLanguage` (`useEmbeddedScratch.ts:248`).
- `loadTask` in `helpers.ts` always sends `id: 0`; `waitForPostedMessage` returns on the first `loadTask` response (see Conventions).
- Unawaited expectations at `Solve.spec.tsx:56, 62-67, 195` are outside this module.

## Candidate defects found by reading (unconfirmed)

1. **Shared nested default objects.** `{...defaultCrtConfig}` (`load-crt-project.ts:130, 143, 166`) copies the top level only. For a `crt.json` without `allowedBlocks` or without `freezeStateByBlockId` (or with no `crt.json`), `vm.crtConfig.allowedBlocks` **is** `defaultCrtConfig.allowedBlocks` (`default-crt-config.ts:5-6`). Writers: the block limit modal and `config.allowedBlocks[...]` (`BlockConfig.tsx`), `allowedBlocks.customBlocks = true` and `.variables = true` (`block-config.ts:178, 187`), the task config checkboxes (`TaskConfig.tsx:237, 252`), `freezeStateByBlockId[blockId] =` (`freeze-task-blocks.ts:81`), `delete ...freezeStateByBlockId[...]` (`lifecycle.ts:126`). After an edit, the next task loaded without those keys, and its export, carry the entries. Also the first edit of a task without `crt.json` already changes `defaultCrtConfig`, which `useCrtConfig` compares against by identity (`useCrtConfig.ts:10`). (S12)
2. **A failed load resets the config of the project that stays.** `vm.crtConfig` is replaced by the default at `load-crt-project.ts:166` before the zip is read. Any failure at 172-175 or in `vm.loadProject` leaves the old project in the VM with a default config (limits, freeze states, time limit lost) and no `CRT_CONFIG_CHANGED`. If only `vm.loadProject` fails, the new config was already emitted at `177`, so the UI shows the new config on the old project. (S24, S25)
3. **Concurrent loads report success for a task that is not loaded.** The second call returns at `156-161` with a resolved promise, so `loadTask` answers "ok" and posts `postTaskStarted` for the old project (`useEmbeddedScratch.ts:357-359`). If the first load fails, `clearNextProject` (`182`) drops the queued one, and nobody is told. `messages.concurrentLoadError` ("This project has been queued", `useEmbeddedScratch.ts:95-99`) is defined but never used.
4. **`project.json` of the wrong shape gets the wrong error.** `getMissingFilenames` (`load-crt-project.ts:34`) iterates `project.targets` with no check; `null`, `{}`, a number give a `TypeError`, mapped to `VmLoadError` (`187`). `ScratchProjectErrorCode.InvalidFormat` (`codes.ts:8`) and `Unknown` exist and have a message but are never thrown. (S20)
5. **`vm.taskBlockIds` is never cleared.** `loadSubmission` sets it (`useEmbeddedScratch.ts:416`) and no other code resets it. A later `loadTask` or `importTask` in the same page marks blocks by that stale set (`vm/index.ts:88-90`): blocks of the new task that are not in it get `isTaskBlock = false` (deletable, no task protection). In production a submission page probably loads only once; reachable in tests.
6. **`loadSubmission` errors are not wrapped.** Zip parsing, the missing `project.json` (`MissingProjectJsonError` thrown raw at `405`), `JSON.parse` (`409`) and `taskProject.targets.flatMap` (`412`, a `TypeError` for a task whose `project.json` has no `targets`) are outside the `try` (433-453). The platform gets a raw English message, not `CannotLoadProject` with a localized one, unlike `loadTask`. Also `taskProject.targets` is not guarded as `getMissingFilenames` is not either.
7. **No validation of `maximumExecutionTimeInMs`.** It goes straight into `setTimeout(..., maximumExecutionTimeInMs)` (`useEmbeddedScratch.ts:205`). `null`, `0`, negatives and `"abc"` fire at once; a value above 2147483647 overflows and fires after about 1 ms. A teacher can only produce such values by editing the file, but nothing in the load rejects them. (S16; the run itself is module 4.)
8. **`taskBlockIds` in the fixtures' `crt.json` is dead.** Six fixtures carry it, the type and the loader do not know it, and an export keeps it. Either a leftover from an older design (the ids now come from the task's `project.json`, `useEmbeddedScratch.ts:412-414`) or a planned key. (S4)
9. **Reloads in `getTask`.** `getTask` calls `getSubmission` (a reload inside `prepareCrtProjectForExport`, `useEmbeddedScratch.ts:155`, whose result is thrown away) and then `prepareCrtProjectForExport` again (330): two full reloads, two `CRT_CONFIG_CHANGED`, two `PROJECT_LOADED`. If a load is already running, the reload in `save-crt-project.ts:49` is queued and returns at once, so the second `saveCrtProject` (58) may run before it. Not reachable without a second load in flight. (S8)
10. **`getErrorMessage` uses the `intl` of construction.** `EmbeddedScratchCallbacks` keeps `private intl` (`useEmbeddedScratch.ts:252`) and `loadTask` sets the Scratch locale before loading (348) but a failed load leaves the language changed. If the callbacks object is not re-created after a locale change, the error text may be in the old language. (S13)
11. **Config default not emitted for non-zip input.** `loadCrtProject` with a non-`ArrayBuffer` (default project, `Gui.tsx:218`) sets the default config and skips `CRT_CONFIG_CHANGED` (`load-crt-project.ts:171-178`). `useCrtConfig` starts from `vm?.crtConfig ?? defaultCrtConfig`, so it probably recovers; low value.

## Fault tree

Top event: **a task the teacher built is not loaded as built, or a broken task is accepted or reported wrongly, or what is exported or submitted is not what the teacher or student has.**

Covered means a named existing test would fail if that fault happened. This comes from reading names and bodies, not from running mutants. I was strict: a test that passes for any error, that only checks `file: {}`, or whose second protection hides the fault does not count.

| Leaf | Fault | Covered by |
|---|---|---|
| A1 | a non-zip file is accepted, or gets another error than "not a valid ZIP" | uncovered |
| A2 | a zip without `project.json` is accepted or reported as another error | uncovered |
| A3 | a malformed `project.json` is accepted or reported as another error | uncovered |
| A4 | a missing costume or sound is not detected, or the missing names are not in the message | uncovered: `returns missing files when some are not in zip` passes for any error and the fake assets (`"mock"`) may fail in the VM anyway |
| A5 | the asset file name is built wrongly (`assetId` without format, wrong separator), so valid tasks are rejected | `loads the initial task blocks` (Solve, Show, ShowOnlyCode, Edit tests, every test that loads `test-task`: all would get `MissingAssets`) |
| A6 | a `crt.json` that is not JSON is accepted (default config used) or reported as another error | uncovered |
| A7 | a failed load is reported to the platform as a success | `returns missing files when some are not in zip`, `handling project with no targets`, `handling targets with no costumes or sounds` (the response must have `error`) |
| A8 | error code to message mapping is wrong, or the message is not localized | uncovered |
| A9 | a failed load leaves a half state (old project with default config, candidate defect 2) | uncovered |
| B1 | `crt.json` is not read, the default config is used | `can load task via window.postMessage` (Edit: limit labels `7`, `2`, `∞`), `loads the allowed blocks correctly` (Solve) |
| B2 | `freezeStateByBlockId` is not taken from `crt.json` | `can load task via window.postMessage` (Edit: `🔒` and `+`) |
| B3 | `maximumExecutionTimeInMs` of `crt.json` is ignored (30 s used) | `reports the assertions as they stand when the task runs longer than its time limit`, only through the test timeout (see Weak tests): fragile |
| B4 | `enableStageInteractions` is not read or not delivered to the GUI | uncovered: no fixture sets it, no test clicks the stage in solve |
| B5 | a partial `crt.json` is not merged with the defaults (missing keys are `undefined`) | uncovered: `test-task` lacks only `enableStageInteractions`, and `undefined` and `false` look the same everywhere it is read |
| B6 | a task without `crt.json` gets no config (`vm.crtConfig` undefined, crashes in block-config) | uncovered: all fixtures have a `crt.json` |
| B7 | the default config object is shared and mutated between loads (candidate defect 1) | uncovered |
| B8 | `CRT_CONFIG_CHANGED` is not emitted at load, so the GUI keeps the previous config | uncovered |
| C1 | the project is not loaded into the VM (blocks missing) | `loads the initial task blocks` |
| C2 | the initial blocks are not marked as task blocks | uncovered: `cannot remove frozen blocks` and `cannot remove frozen but appendable blocks` also pass through the CSS protection (see `block-freezing-mapping.md`) |
| C3 | `loadSubmission` does not restrict task block ids to the task's blocks (student blocks protected, or task blocks not) | uncovered: the method is never called |
| C4 | `loadSubmission` does not replace `project.json` of the task by the submission (or drops the task `crt.json`) | uncovered |
| C5 | the extension listed in `project.json` is not loaded | `loads assertions extension if task contains assertion blocks` |
| C6 | the language of `loadTask` is not applied or not reported | uncovered: `en` is also the default of the UI and of `currentLanguage` |
| C7 | a second load in a page is lost, merged or leaks the first (queue, candidate defect 3) | uncovered |
| D1 | `crt.json` is missing from the exported zip | uncovered: `can export task via window.postMessage` reads only the file name |
| D2 | the exported `crt.json` is not the current config (stale, default, or without edits) | uncovered |
| D3 | the exported `project.json` or assets are incomplete or not the project | uncovered |
| D4 | the export has the wrong file name or type | `can export task via window.postMessage` (the name must match `\.sb3$`) |
| D5 | `getTask` loses the config or the task block marks in the round-trip reload | uncovered: `can get task via window.postMessage` checks only the shape |
| D6 | `getTask` and `getSubmission` return another shape (missing `initialSolution`, `passedTests`) | `can get task via window.postMessage`, `can get submission via window.postMessage` (full `toEqual` of the result) |
| D7 | the submission carries the run state of the sprites instead of the start state | uncovered: the assertion tests read `passedTests` only, nobody reads the file |
| D8 | export then load gives a different task (round trip) | uncovered |

Count: 32 leaves, **9 covered** by reading (A5, A7, B1, B2, B3 (fragile), C1, C5, D4, D6), 23 uncovered. That is about 28 percent.

Real coverage is expected to be lower: B1 and B2 hang on one Edit test and one Solve test, A7 on three tests that accept any error, B3 on a timeout, D4 and D6 only check shapes. A5 and C1 are covered by almost every test, so they are the best protected leaves of the module. The first mutant run will probably confirm the uncovered leaves; M05 (merge) and M09 (export without `crt.json`) are the two that I expect to survive for the most worrying reason: nothing reads the export.

## What cannot be observed from Playwright

- `vm.crtConfig` itself, the identity of nested objects (defect 1: only through the behavior of a second load), `vm.taskBlockIds`, `isTaskBlock` of a block (only through a delete that is reverted, and for frozen and appendable stacks the CSS gives the same result), the `startState`, `nextProject` and `isLoading` of the load queue.
- Events: `CRT_CONFIG_CHANGED`, `PROJECT_LOADED` (only through effects: the stage interaction flag, deletability), the number of reloads in `getTask`.
- Console output (`console.error` of the load) is visible with `page.on("console")` but is not a contract.
- The content of exported files: **possible, not yet verified**. The mock `window.parent.postMessage` keeps the message by reference, so the `Blob` in `window.postedMessages` can be read inside the page (`arrayBuffer()`) and passed to node as base64. The Playwright serialization of the whole message gives `{}`, which is why existing tests show `file: {}`.
- What the platform does with the error (the page object `TestFailingTaskPage.errorMessage` `.task-error-message` belongs to the platform UI, not to this app). Only the RPC response is observable.
- Time: whether `setTimeout` fires after 1 ms or 30 s (S16) is seen only as the time `getSubmission` takes.

## Mutants file

`mutant-ideas.json` holds 14 mutant ideas over leaves A1, A4, A5, A6, B1, B5, B7, B8, C2 or C3, C6, D1, D2, D5, D7. Expected outcomes by reading:

- killed by an existing test: M03 (A5), M06 (B1)
- survive because no test sees them: M01, M02, M04, M05, M07, M08, M09, M10, M11, M12, M13, M14
- M02 may be killed by accident if the VM rejects the fake assets of `createMissingAssetsTask` in the same way (then it is equivalent for the existing test, not for a message test).
- M11 survives for `loadTask` (the default branch, `taskBlockIds` undefined, still gives `true`) and is killed only by a test that goes through `loadSubmission`.

## Using this as the driver

- **Generation targets**, in order of cost: S18 to S20, S22 (broken tasks in code, one builder, assert the message text of the error), S24 and S25 (after the helper with unique ids), S2 to S4 (code-built variants plus `readPostedBlob`), S5 to S7 and S9 (read the exported blob), S11 and S12 (two loads), S10 (new RPC helper), S13, S16 (time values, boundary with module 4), S15 and S17 as characterization.
- **Characterization before correctness:** S12, S24, S25, S20 (`null`, `{}`), S15 and S16 describe what the code does today. Where the expected result is a defect (candidate defects 1, 2, 5, 6), the first test passes on today's code and states the current behavior, and a `test.fail()` variant states the correct one, as for the bugs in `bugs.md`.
- **Messages:** the RPC error string is the only contract of the validation. Match it with `toContain` of the English default text from `useEmbeddedScratch.ts:51-107`, not with `expect.any(String)`.
- **Do not trust for value:** the three invalid-task tests (accept any error), the two export tests (shape only), the time-limit test (timeout).
- **Mutant concerns:** each uncovered leaf is one concern; the mutants file has an edit idea for 14 of the 23. A9, C4, C7, D3, D8, A2, A3, A8, B4, B6 have none: A2 and A3 collapse into the same error path as the VM failure unless the message is asserted, B6 and D3 need a crash-level mutation.
