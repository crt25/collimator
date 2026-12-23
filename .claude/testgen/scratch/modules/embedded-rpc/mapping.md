# Module 4: embedded RPC and submission of the scratch app

## Contents

- Conventions (pointer)
- Source of the module
- Abstract model (methods per mode, ordering rules, app events)
- Refinement mapping table (scenarios S1 to S26) and candidate defects
- Weak existing tests
- Entity consistency
- Fault tree (35 leaves, estimated coverage)
- Not observable from Playwright
- Mutants file
- Using this as the driver

Draft, built by reading code and test bodies in `collimator/apps/scratch` (paths below are relative to it unless they start with `libraries/`). Nothing here was run: leaf coverage and the candidate defects are from reading, and have to be checked with characterization tests and mutants.

## Conventions

See [conventions-collimator-scratch.md](conventions-collimator-scratch.md). Additions for this module:

- Messages are asserted through `window.postedMessages` (the stub `window.parent`, see the `beforeEach` of every spec). Each entry is `{ message, options }`. The page-side array holds **real objects**, so a `Blob` in `message.params.solution` or `message.result.file` can be read inside `pwPage.evaluate` (`await blob.text()`), while `pwPage.evaluate(() => window.postedMessages)` serialises a blob to `{}` (the comment "blobs cannot be transferred" in `Edit.spec.tsx`). New tests that look at file content must read it inside the page.
- `options` (the `targetOrigin`) is never asserted by any test today.
- `bugs.md` already holds B3 and Q2, Q5 for this module. This file adds candidate defects, numbered D1 to D9 below.

## Source of the module

Docs: `docs/architecture/iframe-rpc.md` (method tables, "Task start"), `docs/scratch/scratch.md` lines 55-60 ("ClassMosaic embedding").

| File | Lines | Part of this module |
|---|---|---|
| `src/hooks/useEmbeddedScratch.ts` | 1-514 | everything except the extension events: messages and `getErrorMessage` (50-108, 284-317), `areAssertionsEnabled` (110-130), `buildSubmission` (132-142), `getSubmission` (144-237), `EmbeddedScratchCallbacks` (239-470: `emitTaskStarted` 268-282, `getHeight` 319, `getSubmission` 323, `getTask` 327-344, `loadTask` 346-368, `importTask` 370-376, `exportTask` 378-391, `loadSubmission` 393-454, `setLocale` 456-461, `setScratchLocale` 463-469), the handler map (489-504), the buffer consumption (472, 506), wiring of `sendRequest` (508-510) |
| `src/utilities/iframe-message-buffer.ts` | 1-10 | typed wrapper around `window.stopBufferingIframeMessages` |
| `src/pages/_app.tsx` | 44-77 | the inline `<head>` script that does the buffering: `bufferIncomingMessages` (49-67), `stopBufferingIframeMessages` (69-77) |
| `src/pages/edit.tsx`, `solve.tsx`, `show.tsx` | 22, 23, 28 lines | mode props: `isStudentSolving` only in `solve.tsx:13`; `show.tsx:13, 22` `showStage` from `?showStage` |
| `src/components/CrtHoc.tsx` | 47-51, 62-64 | passes `isStudentSolving` to the hook; renders nothing until `hasLoaded` |
| `src/containers/customized-scratch-containers/Controls.tsx` | 28-72 | `postSolutionRun` and green-flag activity (46-47), stop-all activity (66); only if `isStudentSolving` |
| `src/errors/scratch/{codes,base,inner,wrapper}.ts` | | error classes and codes (only the message string reaches the platform) |
| `src/vm/load-crt-project.ts` | 129-175 | loading and error mapping used by `loadTask`/`loadSubmission`; the queue for concurrent loads (`isLoading`, `nextProject`) |
| `src/vm/save-crt-project.ts` | 10-60 | `saveCrtProject`, `prepareCrtProjectForExport` (reload round trip) used by `exportTask`, `getTask`, `getSubmission` |
| `libraries/iframe-rpc/src/apis/iframe-rpc-api.ts` | 100-340 | `handleWindowMessage` (source check 245), `handleRequest` (buffer 300, unknown method 307-314), `respondToRequest` (response to `event.origin`, 179), `sendRequest` (needs origin and target) |
| `libraries/iframe-rpc/src/apis/app-iframe-rpc-api.ts` | 1-60 | `createRequest`, `createResponse`, `createErrorResponse` for the app side |
| `libraries/iframe-rpc/src/methods/*.ts` | | method names, params, results |
| `libraries/iframe-rpc-react/src/useIframeParent.ts` | 17-130 | sets origin and target, wraps `loadTask`/`loadSubmission` to set the origin synchronously (44-66), replays the early buffer (104-109) |

Not part of the module: the assertions extension (module 1), `utilities/scratch-student-activities` internals (module 7), block limits and freezing (modules 2 and 3). `src/vm/load-crt-project.ts` and `save-crt-project.ts` are shared with module 3 (`crt.json`).

## Abstract model

### Roles and transport

The platform (ClassMosaic) is the parent window. The app answers requests from `window.parent` only. The app is a JSON-RPC 2.0 server for the platform methods and a client for its own events.

- Request: `{jsonrpc: "2.0", id, method, params?}`. Response: `{jsonrpc, id, method, result}` or `{jsonrpc, id, method, error: string}`. `createResponse` always writes the key `result`, also when the value is `undefined` (`app-iframe-rpc-api.ts:41-44`); the platform decides response or request by `"result" in message || "error" in message` (`iframe-rpc-api.ts:~280`).
- Errors travel as **one string**: `e instanceof Error ? e.message : "Unknown error"` (`iframe-rpc-api.ts:~326`). The class and the code of the error never reach the platform, only the (localised) message.
- A response is posted to `event.source` with `targetOrigin: event.origin` (`iframe-rpc-api.ts:179`). Events from the app use the origin stored by the last `loadTask` or `loadSubmission` (`useIframeParent.ts:47-61`, or the cached origin of an earlier load); before that `sendRequest` rejects with "Cannot send messages (yet)".

### Methods the platform calls (all registered in every mode, `useEmbeddedScratch.ts:489-504`)

| Method | Params | Result | Modes where the platform uses it | Notes |
|---|---|---|---|---|
| `getHeight` | none | `number` (`document.body.scrollHeight`) | all | no VM access |
| `loadTask` | `{task: Blob, language}` or `{useDefaultTask: true, language}` | `undefined` | all | sets locale first (348); `useDefaultTask` returns before loading (352-354); loads the project (357); for a solving student emits `postTaskStarted` (359); errors wrapped in `CannotLoadProjectError` with the localised message of the inner code |
| `importTask` | `{task, language}` | `undefined` | edit | same body as `loadTask` (370-376); the response method is the request's (`importTask`) |
| `loadSubmission` | `{task, submission, subTaskId?, language}` | `undefined` | solve, show | sets locale, merges `project.json` of the submission into the task zip, sets `vm.taskBlockIds` (412-416), loads, selects the sprite named `subTaskId`, emits `postTaskStarted` for a solving student |
| `getSubmission` | none | `{file: Blob, passedTests: Test[], failedTests: Test[]}` | solve (and show for graders) | stops the project, enables assertions if needed, saves the project, runs the green flag, waits for `ASSERTIONS_CHECKED` or the time limit, maps assertions to tests (`identifier = target$blockId`) |
| `getTask` | none | `{file: Blob, initialSolution: Submission}` | edit | runs `getSubmission` first, then `prepareCrtProjectForExport` |
| `exportTask` | none | `{file: Blob, filename: "ClassMosaicExportedScratchTask.sb3"}` | edit | `saveCrtProject` only, no run |
| `setLocale` | `Language` (`"en"` or `"fr"`, a bare string) | `undefined` | all | dispatches `selectLocale`; re-emits `postTaskStarted` for a solving student |

### Events the app sends (fire and forget)

| Method | Emitted by | Condition | Params |
|---|---|---|---|
| `postTaskStarted` | `emitTaskStarted`, `useEmbeddedScratch.ts:268-282`, called at 359 (loadTask), 448 (loadSubmission), 460 (setLocale) | `isStudentSolving` and `sendRequest` set; so only on `/solve` | `{solution: Blob(vm.toJSON()), locale: currentLanguage}` |
| `postSolutionRun` | `Controls.tsx:46` on green flag | `isStudentSolving`, not shift-click | `Blob(vm.toJSON())` |
| `postStudentAppActivity` | `Controls.tsx:47` (`greenFlag`), `:66` (`stopAll`), and the block/workspace trackers (module 7) | `isStudentSolving` | `{action, data, solution}` |
| `postSubmission`, `postTaskSolution`, `postMessage` | declared in the library | never sent by the scratch app today (grep finds no caller) | |

### Ordering rules

1. **Buffering before ready.** The inline script in `_app.tsx:44-77` starts buffering `message` events that come from `window.parent` and have an object payload (51, 60). `stopBufferingIframeMessages()` is called at **module load** of `useEmbeddedScratch.ts:472` and returns the buffer array. `useIframeParent` replays it once its effect has run in an iframe, with `splice(0)` so that a remount (locale change) does not replay (`useIframeParent.ts:104-109`, CRT-464). Requests that arrive while the callbacks do not exist yet (vm is null, `handleRequest` null) are buffered a second time inside the library (`iframe-rpc-api.ts:299-301`) and replayed in `setOnRequest` (96-109).
2. **One response per request id**, success or error. A handler that throws gives an error response with the message (`iframe-rpc-api.ts:~320-335`); an unknown method gives `No handler for method <name>` (307-314); a non-object payload or a message from another source is ignored without any response (`~240-246`).
3. **No serialisation of requests.** Every request is handled as soon as it arrives (`handleRequest` is `async` and not queued), so two requests overlap if the first awaits. Replays of buffered requests are fired in a loop without awaiting (`iframe-rpc-api.ts:~103-108`). The platform is expected to wait for each answer before the next request.
4. In `loadTask` the order of posts is: `postTaskStarted` first (359), the `loadTask` response afterwards (the response is posted when the handler returns). Existing tests sort the method list, so this order is not asserted.
5. `postTaskStarted` is emitted after a successful load only. A failed load throws before 359 and sends no event.
6. The submission `file` is `vm.toJSON()` taken **after** the project was saved and reloaded for export (`prepareCrtProjectForExport`) and **before** the green flag (`useEmbeddedScratch.ts:155-157`).

### Transition sketch of `getSubmission`

```
stopAll
ENABLE_ASSERTIONS if the extension says it is off (149-152)
save + reload for export (155), json = vm.toJSON() (157)
once(ASSERTIONS_CHECKED) ; greenFlag (179)
timer(maximumExecutionTimeInMs):
   already checked  -> nothing
   else stopAll + emit PROJECT_RUN_STOP (189-190), then 1000 ms grace:
        checked -> nothing ; else reject TimeoutExceededError (199-203)
finally: DISABLE_ASSERTIONS if they were off before (233-235)
catch: ScratchProjectError passes, anything else becomes CannotSaveProjectError (222-231)
```

## Refinement mapping table

"Today" is the concrete Playwright setup. Fixtures: `tasks/test-task` (blocks, three freeze states, Sprite1 and Sprite2), `tasks/assertion-task` (one assertion, five `movesteps` solve it), `assertion-task-endless` (never ends, limit one second), `assertion-task-no-after-run-hat`, `assertion-task-two-assertions`, `assertion-task-two-sprites`; broken tasks in code (`tasks/invalid-tasks.ts`). Page objects: `TestTaskPage`, `AssertionTaskPage`, `EditTaskPage`, `SolveTaskPage`, `TestFailingTaskPage` (its `errorMessage` locator `.task-error-message` matches nothing in `src`, so no test can use it). Helpers: `loadTask` (always `language: "en"`, always id 0), `waitForPostedMessage`, `findPostedMessage`, `getPostedMessageMethods`, `requestSubmission(Message)`. Bold rows are the first generation targets. "Marked known" rows come from the stage-1 findings (a) to (d) and bugs.md.

| # | Abstract scenario | Today (concrete setup) | Expected result | Why | Existing |
|---|---|---|---|---|---|
| S1 | `getHeight` in every mode | dispatch `getHeight` id 0 on `/edit`, `/solve`, `/show`, `/show` code only | one message `{id: 0, method: "getHeight", result: number}` | handler 319-321 | `can get height via window.postMessage` in Edit, Solve, Show, ShowOnlyCode |
| S2 | `loadTask` with a valid task | `loadTask(pwPage, tasks.testTask)` in every spec | response `{id: 0, method: "loadTask", result: undefined}` | 346-368 | every test through the helper (the `toEqual` ignores a missing `result` key, see weak tests) |
| S3 | `loadTask` with a broken task: missing assets, no targets, no costumes or sounds | `TestFailingTaskPage.load` with the three builders | response has `error: string` | 360-367, `load-crt-project.ts` | `returns missing files when some are not in zip`, `handling project with no targets`, `handling targets with no costumes or sounds` (only the type of `error` and an empty block count) |
| S4 | **`loadTask` error text per cause** | new builders in `invalid-tasks.ts`: not a zip, no `project.json`, `project.json` not JSON, `crt.json` not JSON, assets missing (two names); read `error` | the localised message of the inner code, e.g. `The project is missing the following assets: a.png, b.svg.`, `The project file is not a valid ZIP archive.` | `getErrorMessage` 303-317, `errorMessages` 284-301 | none. New helper: `loadTask` returning the response, and new fixtures built in code. |
| S5 | **`loadTask` with `useDefaultTask: true`** | new helper that sends `params: {useDefaultTask: true, language: "en"}` | response `result: undefined`, no project load, no `postTaskStarted` even on `/solve`, the default project stays | 352-354 returns before 357 and 359 | none. New helper with params. |
| S6 | **`loadTask` with `language: "fr"`** | new helper with a `language` argument, task on `/solve` | UI in French (stage label `Scène`), `postTaskStarted.params.locale` is `"fr"` | `setScratchLocale` 348, 463-469, `emitTaskStarted` 280 | none. The only locale test is `setLocale` after load. |
| S7 | `postTaskStarted` after a solving load | `TestTaskPage.load` on `/solve` | one `postTaskStarted` with `params.solution` defined and `locale: "en"` | 268-282 | `reports a task-started activity once the task is loaded`; the exact method list `["loadTask","postTaskStarted"]` is in `resets to the initial state when running` |
| S8 | **`postTaskStarted` payload and target origin** | after S7, read inside the page: `await params.solution.text()`, parse JSON, compare target names and block ids with the fixture; read `options.targetOrigin` | the solution is the opened project (targets of the task, no student blocks); `targetOrigin` equals the origin of the load event | `vm.toJSON()` at 273, origin set synchronously `useIframeParent.ts:47-61` | none. New helper: read a blob from `window.postedMessages` in the page. |
| S9 | `postTaskStarted` absent in edit | `TestTaskPage.load` on `/edit`, then `exportTask` or `getTask` | exactly 2 messages (load response, export response) | `isStudentSolving` false | `can export task via window.postMessage`, `can get task via window.postMessage` (the `toHaveLength(2)`) |
| S10 | **`postTaskStarted` absent in show and show only code** | `TestTaskPage.load` on `/show`, `getPostedMessageMethods` | `["loadTask"]` only | `show.tsx` has no `isStudentSolving` | none (the Show tests never read the posted messages after a load). Cheap: existing helpers suffice. |
| S11 | **`setLocale` re-emits `postTaskStarted` with the new locale** | `/solve`, task loaded, `setLocale` `fr` (id 50), count `postTaskStarted` | two events, the second with `locale: "fr"`, response `{id: 50, method: "setLocale", result: undefined}` | 456-461 | `keeps the loaded task when the language changes` checks the UI and the task, not the events and not the response |
| S12 | **`setLocale` in edit and show** | `/edit` and `/show`, task loaded, `setLocale` `fr` | UI French, no `postTaskStarted`, one response | `isStudentSolving` false | none |
| S13 | `getSubmission` for a task without assertions | `TestTaskPage.load`, `getSubmission` id 1 | `{file, passedTests: [], failedTests: []}` | 144-237; the extension is loaded by default (`CrtHoc.tsx:20`) | `can get submission via window.postMessage` |
| S14 | `getSubmission` after a failing and after a passing run | assertion task, flag, request | the assertion in `failedTests` or `passedTests` with `contextName`, `identifier`, `name` | `mapToTest` 210-214 | `reports the correct numbers of assertions when failing`, `... when passing`; variants in `SolveAssertionVariants.spec.tsx` (by name, several sprites, no hat) |
| S15 | `getSubmission` twice, and after stop | solved task, request ids 10, 11; flag, stop, request | same result each time | stopAll first, reset at start | `reports the same submission when it is requested twice`, `reports the submission of the solved task after the project was run and stopped` |
| S16 | Known (a), bug B3: green flag twice about 50 ms apart | assertion task, two clicks 50 ms apart, `getSubmission` | should give one failed test; today gives none | stale assertion run, see `bugs.md` B3 | `reports a failing submission ... pressed twice quickly` (`test.fail`, timing sensitive). Witness only, not counted as a leaf. |
| S17 | Known (b), Q2: task longer than its limit | `assertion-task-endless` (one second), `getSubmission` | normal result, no error; the run is stopped and checked | timer 183-205 | `reports the assertions as they stand when the task runs longer than its time limit` |
| S18 | **Known (b), second half: `ASSERTIONS_CHECKED` never fires** | fixture where the check cannot happen, e.g. a project with the `assertions` extension off and no way to enable, or a task whose hats never finish; expected `error` `We stopped the run, it was taking too long.` after limit + 1 s | error string equals `timeoutExceeded` | 193-204, `messages.timeoutExceeded` | none. Needs a new fixture and may not be reachable (unconfirmed); with limit 1 s the test takes about 2 s. |
| S19 | **Known (c) and (d): VM lag after a drag; green flag starts nothing** | (c) run and wait for the assertion state before requesting (done in `SolveAssertions.spec.tsx`); (d) new fixture with no green-flag script and an assertion hat, limit 1 s | (d): a normal result after about 1 s, through the manual `PROJECT_RUN_STOP` emit | 189-190 | (c) the two `SolveAssertions` tests do it. (d) none. Q5 in `bugs.md`. New fixture. |
| S20 | **Two `getSubmission` requests at once** | dispatch ids 20 and 21 in one `evaluate`, wait for both | exactly one response per id, the same lists | 144-237 shares `ENABLE/DISABLE` and the reload in `prepareCrtProjectForExport`; `loadCrtProject` returns early when another load runs (`load-crt-project.ts:~171-175`) | none (candidate defect D3). New helper that sends several requests in one tick. |
| S21 | `getTask` and `exportTask` in edit | `TestTaskPage.load` on `/edit`, request | `getTask`: `{file, initialSolution: {file, passedTests: [], failedTests: []}}`; `exportTask`: `file` and a filename ending `.sb3` | 327-344, 378-391 | `can get task via window.postMessage`, `can export task via window.postMessage` |
| S22 | **`exportTask` and `getTask` content** | edit task with a changed freeze state or block limit, request, read the blob inside the page (JSZip is in the page bundle only; fetch the blob with `URL.createObjectURL` and unzip in the test with `jszip`) | `crt.json` has the config, `project.json` has the targets; `getTask.file` loads again with the same config; filename exactly `ClassMosaicExportedScratchTask.sb3` | `saveCrtProject` 14 | none. New helper: blob out of the page as bytes (`Array.from(new Uint8Array(await blob.arrayBuffer()))`). |
| S23 | **`loadSubmission` round trip** | solve, `TestTaskPage.load`, append a block, `getSubmission`, keep `result.file` in the page; new page load; send `loadSubmission` with the task blob, the kept submission blob, `language: "en"` | student block present, task blocks present, task blocks undeletable and the student block deletable (`taskBlockIds`), one `postTaskStarted`, response `result: undefined` | 393-454, `vm/index.ts:84-94` | none. New helper that sends `loadSubmission` with two blobs (task by route as in `loadTask`; submission from the page). New page-object method for "delete block". |
| S24 | **`loadSubmission` with `subTaskId`, and failures** | same as S23 with `subTaskId: "Sprite2"` and with an unknown name; a task zip without `project.json`; a submission that is not JSON | `Sprite2` is the editing target; an unknown name keeps the first; the failures give an error string (see D5 on the wording) | 438-446, 404-406, 409 | none |
| S25 | **`importTask` in edit** | `/edit`, send `importTask` `{task, language}` | the task is loaded as with `loadTask`, response method `importTask`, id kept, no `postTaskStarted` | 370-376 | none. The helper needs the method name as a parameter. |
| S26 | **Messages before ready, foreign messages, unknown methods** | (a) an init script that hooks the `window.stopBufferingIframeMessages` assignment (setter) and dispatches a `getHeight` event in a microtask, so it arrives while the buffer listener is on; (b) after load: `getHeight` from a source other than `window.parent`; a string payload; an unknown method `foo`; same `id` sent twice | (a) exactly one response, after ready; (b) no response for the foreign source and the string; an `error` `No handler for method foo`; each repeated request answered once each | `_app.tsx:49-77`, `useIframeParent.ts:104-109`, `iframe-rpc-api.ts:245, 307-314` | none. New init-script helper for (a); (b) needs a variant of `MockMessageEvent` with another source. |

### Candidate defects found by reading (all unconfirmed, to be checked with characterization tests first)

D1. **`emitTaskStarted` does not catch the rejection of `sendRequest`.** `useEmbeddedScratch.ts:278` calls `this.sendRequest("postTaskStarted", ...)` without `await`, `.catch` or `void`. `sendRequest` returns a rejected promise when no origin is set (`iframe-rpc-api.ts:~196-203`). That happens on `/solve` when `setLocale` (line 460) arrives before any `loadTask` or `loadSubmission` (the origin is only set by those two, `useIframeParent.ts:47-61`) and `cachedParentOrigin` is still null. The result is an unhandled promise rejection and a `postTaskStarted` that would not have been sent. The same holds for `postSolutionRun` at `Controls.tsx:46`, which is not caught either (S7-like check: green flag before any load on `/solve`). (S11, new scenario variant "setLocale before load".)
D2. **`cannotGetTask` and `cannotExportProject` messages are unreachable, and the wrapper types are not seen by the platform.** `getTask` wraps whatever `getSubmission` throws (always a `ScratchProjectError`, lines 222-231) into `CannotGetTaskError(this.getErrorMessage(e))` (342), and `getErrorMessage` maps by the code of the *inner* error: the platform gets `Could not save the project.` or `We stopped the run, ...`, never `Could not get the task.` The same for `exportTask` (389, inner `unknown`), and for `loadTask` (366). Only the message is serialised, so the classes `CannotGetTaskError`, `CannotExportProjectError`, `CannotLoadProjectError` can be swapped without any observable change. `messages.concurrentLoadError` (95-99) is defined and never used.
D3. **Concurrent requests share global state.** `getSubmission` enables and disables the extension globally (149-152, 233-235) and `prepareCrtProjectForExport` reloads the project through `loadCrtProject`, which **returns immediately** when another load is running (`load-crt-project.ts` `isLoading` guard) and queues the input. With two `getSubmission`, or `getSubmission` during `loadTask`, the second `toJSON()` (157) can run before the reload finished, and the first call's `finally` can disable the extension while the second still waits. `loadTask` during `loadTask` answers success before its project is loaded and emits `postTaskStarted` with the previous project (357-359). (S20)
D4. **Buffer window.** `stopBufferingIframeMessages()` runs at module load (`useEmbeddedScratch.ts:472`) and removes the buffering listener (`_app.tsx:69-77`), but the real listener is added in an effect of `useIframeParent` after `isInIframe` became true (`useIframeParent.ts:~100-112`), a render later and after the dynamic import of the GUI. A message that arrives between the two moments is in neither place. The buffered messages are replayed without awaiting each other (`iframe-rpc-api.ts:~103-108`), so a buffered `loadTask` followed by a buffered `getSubmission` run concurrently and the second can see an unloaded VM (ordering rule 3). (S26)
D5. **`loadSubmission` errors outside the `try` are raw and not localised.** Lines 393-420 (zip load, missing `project.json`, `JSON.parse`, `taskProject.targets.flatMap`) run before the `try` at 433. `MissingProjectJsonError` reaches the platform as `project.json not found in ZIP file` (the technical message of the class), a broken zip as the JSZip text, a project without `targets` as `Cannot read properties of undefined (reading 'flatMap')`. `loadTask` gives the localised sentence for the same causes. (S24)
D6. **`vm.taskBlockIds` is never reset.** Set at 416, read at `vm/index.ts:88-89` (`vm.taskBlockIds ? has(id) : true`). A `loadTask` after a `loadSubmission` in the same iframe keeps the previous task's ids, so blocks of the new task that are not in that set are not marked `isTaskBlock` and can be deleted by the student. Reachable only when the platform reuses an iframe for two different tasks. (S23 variant)
D7. **`getSubmission` with no crt config.** `vm.crtConfig?.maximumExecutionTimeInMs` (159) is `undefined` when no project was loaded yet or `crt.json` was written by hand without the key (`loadCrtConfig` merges with the default, so only the "before any load" case is real). `setTimeout(fn, undefined)` fires at 0 ms: the run is stopped at once and the assertions may be checked before the project ran. A negative or string limit in `crt.json` is not validated either. (S13 variant "before any load")
D8. **`getTask` and `getSubmission` run the project in edit mode and the exported `file` is saved after the run.** `getTask` calls `getSubmission` (which runs `vm.greenFlag()`, 179) and only then `prepareCrtProjectForExport` (330). Sprites that moved during the run are saved at their end position unless the assertions extension reset them (it does only when it was enabled, and `DISABLE_ASSERTIONS` at 234 does not reset). The exported task file could carry the end state of the check run. (S22 variant: sprite `x` of the exported project against the loaded one)
D9. **`setLocale` accepts any value.** `setScratchLocale` (463-469) does no check, although `isLanguage` exists in `libraries/iframe-rpc/src/languages.ts`. `setLocale` with `"de"` or a non-string dispatches `selectLocale` as given; `emitTaskStarted` then reports it as `locale` (typed `Language`). Also `setLocale` re-emits `postTaskStarted` for the same language the task already has (no check of change), each time with the **current** project (`vm.toJSON()`), so the "starting point" of replay moves with the student's progress, against the doc line "the solution the task was opened with". (S11)

### Weak existing tests, found by reading the bodies

- `does not record student activities from stage controls` (`Show.spec.tsx:60-76`): `SolveTaskPage.load` loads **no task**, so the app has no origin and `sendRequest` rejects before it posts anything. The expectation `toHaveLength(0)` also holds when `isStudentSolving` is true on `/show`. The test cannot fail for the fault it names.
- `helpers.loadTask` and `Solve` tests check the load response with `toEqual({..., result: undefined})`; `toEqual` treats a missing `result` key like `undefined`. A response without the key (which the platform would take for a request, `isResponse`) passes.
- `returns missing files when some are not in zip`, `handling project with no targets`, `handling targets with no costumes or sounds`: they pass for any error string and any later state; `blocksOfCurrentTarget` `toHaveCount(0)` is also true for the empty default project (Solve loads nothing before), so it adds nothing.
- `reports a task-started activity once the task is loaded`: asserts `solution` defined and `locale === "en"`, the default of `currentLanguage`; it passes with a hard-coded `"en"` and with an empty solution blob.
- `keeps the loaded task when the language changes` sends id 50 and never reads the response, and never counts `postTaskStarted`.
- `can export task` and `can get task` compare `file: {}` (a serialised blob is always `{}`), so they only check the shape and the file name pattern.
- `can get submission via window.postMessage` and the Edit tests use `waitForFunction(() => window.postedMessages.length > N)`, which would also be satisfied by a different message (an extra `postTaskStarted` would make it pass early); the following `toHaveLength` catches it, so they are acceptable.
- Edit tests `toHaveLength(1)` after pressing the green flag (`does not reset to the initial state when running`, `resets to the initial state when running in assertion mode`) are strict: `Controls.tsx` posts synchronously in the click handler, so a missing `isStudentSolving` check would add messages before the assertion. They are the only cover of "no student events in edit".

## Entity consistency

| Entity | What the test calls it | What the data gives it | Read on the code path? | Consistent? |
|---|---|---|---|---|
| request id | `id: 0` in `loadTask`, `getHeight`, `exportTask`, `getTask`; `1` in `getSubmission` of Solve; `0` again for the assertion submissions; 50 for `setLocale`; 10 to 13, 33 in the submission helpers | `createResponse(id, ...)` echoes `request.id` | yes | yes, but the response of id 0 of `loadTask` and id 0 of `getSubmission` are told apart only by `method`; tests always filter by method |
| `postedMessages` entry | `{message, options}` | `options` is `{targetOrigin}` | `options` never read | the origin is not tested |
| origin of the mock event | `window.location.origin` (`mock-message-event.ts:21`) | the stub parent `postMessage(message, options)` ignores the origin | | the real platform origin differs; a test can only check "equal to the event origin" |
| `postTaskStarted` count | `["loadTask", "postTaskStarted"]` after a solve load | one per load; `setLocale` adds one | yes (exact list) | yes for the load; not read after `setLocale` |
| submission `file` | `{}` after serialisation | `Blob(vm.toJSON())` in `buildSubmission` | no | a blob read inside the page is the only way to look at it |
| `getTask.file` and `exportTask.file` | `{}` | zip with `crt.json` and `project.json` | no | not read |
| test identifier | `Sprite1$=AZYDuVf2OMO^acD9JwZ` | `${targetName}${scratchIdentifierSeparator}${blockId}` (`$`, line 46, 211) | yes | yes |
| error string | `expect.any(String)` | localised message of the inner code | no | only the type is checked |
| sprite selection by `subTaskId` | none | `target.getName() === subTaskId` (440) | no | `test-task` has `Sprite1` and `Sprite2` |

New fixtures for S18, S19(d), S22, S23, S24 need this table filled for their ids and sprite names before the tests are accepted.

## Fault tree

Top event: **the platform cannot reliably open a task, switch the language, fetch a submission, task or export, or does not receive the student events it needs, in one of the three modes.**

Covered means a named existing test would fail if that fault happened. This comes from reading names and bodies, not from running mutants. I was strict: a test that only passes for any error string or any non-empty result does not count, and a test that asserts `toBeDefined` on a value does not cover a wrong value. Where two lines of the code protect the same thing (marked "redundant"), a single removal is not covered.

| Leaf | Fault | Covered by |
|---|---|---|
| A1 | messages that arrive before the app is ready are lost (buffer not started, not returned, or not replayed) | uncovered: every test sends after the zoom button is visible |
| A2 | the buffer is not consumed after replay, so a remount (locale change) answers the old requests again (duplicate responses, CRT-464) | uncovered: `keeps the loaded task when the language changes` has no buffered messages and never counts responses |
| A3 | a message from a source other than the parent is answered | uncovered |
| A4 | an unknown method gets no error response | uncovered |
| A5 | a response has the wrong id or the wrong method | `can get submission via window.postMessage` (id 1 and `method` in a `toEqual`), and the other `toEqual` tests (id 0 and `method`) |
| A6 | a response (or event) is posted to the wrong target origin (for example `"*"`) | uncovered: `options` is never asserted |
| B1 | `loadSubmission` or `importTask` is missing or bound to the wrong callback in the handler map (489-500) | uncovered |
| B2 | one of the six exercised methods is bound to the wrong callback | `can get height via window.postMessage` (four specs), `can get submission via window.postMessage`, `can get task via window.postMessage`, `can export task via window.postMessage`, the `loadTask` helper, `keeps the loaded task when the language changes` (French stage label) |
| C1 | `loadTask` answers before the project is loaded (missing `await` at 357) | uncovered: later checks use auto-waiting locators; `can export task` and `can get task` run right after the load but a short race would not fail them reliably |
| C2 | the language of `loadTask` is not applied (348) | uncovered: every load uses `"en"`, which is the default |
| C3 | a failed load is answered with success (error swallowed in 360-367) | `returns missing files when some are not in zip`, `handling project with no targets`, `handling targets with no costumes or sounds` (the `loadTask` helper with `expectError` requires `error: String`) |
| C4 | the error message is wrong: not localised, wrong code, assets not listed (`getErrorMessage`, `errorMessages`) | uncovered: only the type of the string is checked |
| C5 | `postTaskStarted` is not sent, or sent twice, for a solving student after `loadTask` | `reports a task-started activity once the task is loaded` (missing), `resets to the initial state when running` (exact list `["loadTask","postTaskStarted"]`, so a duplicate fails) |
| C6 | `postTaskStarted` is sent in edit mode (`isStudentSolving` ignored) | `can export task via window.postMessage`, `can get task via window.postMessage` (`toHaveLength(2)` and `messages[1]`) |
| C7 | `postTaskStarted` is sent in show or show only code | uncovered: the Show specs read no posted messages after a load |
| C8 | the payload of `postTaskStarted` is wrong: locale hard-coded or not updated, solution empty, taken before the load | uncovered: `solution` is `toBeDefined`, `locale` is only `"en"` (a hard-coded `"en"` survives) |
| C9 | `postTaskStarted` is sent although the load failed | uncovered |
| D1 | passed and failed assertions are swapped, or the `Test` fields (`identifier`, `name`, `contextName`) are mapped wrongly | `reports the correct numbers of assertions when failing`, `reports the correct numbers of assertions when passing` (the `toEqual` includes all three fields) |
| D2 | the submission `file` is not the project as saved before the run (taken after, or from another state) | uncovered: the blob serialises to `{}`, no test reads it |
| D3 | the extension is left enabled or disabled wrongly after `getSubmission` (the inverted `finally` at 233) | uncovered: no test looks at the assertion state in the UI after a submission was requested, and the second request in `reports the same submission when it is requested twice` is the same either way |
| D4 | the time limit does not stop an endless run (timer branch 183-205 missing) | `reports the assertions as they stand when the task runs longer than its time limit` (it would get a `TimeoutExceeded` error). Redundant inside: removing only 189 or only 190 is probably not caught |
| D5 | the manual `PROJECT_RUN_STOP` emit (190) is missing, which only matters when the green flag starts nothing (known (d), Q5) | uncovered: needs the no-green-flag fixture |
| D6 | the `TimeoutExceededError` path gives another error or message (known (b): only reached when `ASSERTIONS_CHECKED` never fires) | uncovered: no test reaches 199 |
| D7 | a failure in `getSubmission`, `getTask` or `exportTask` is not converted to a typed error with a message, or is converted to the wrong message (222-231, 336-343, 386-390) | uncovered: no test makes these fail |
| D8 | the result shape of `getTask` or `exportTask` is wrong (missing `initialSolution`, missing `filename`, wrong extension) | `can get task via window.postMessage`, `can export task via window.postMessage` (the exact name is not asserted, only the `.sb3` suffix) |
| D9 | the exported or fetched task file has the wrong content (no `crt.json`, no `project.json`, end state of the run) | uncovered: the blob is `{}` for every test |
| E1 | `setLocale` does not apply the language, or applying it loses the loaded task (CRT-464) | `keeps the loaded task when the language changes` (French label and block count) |
| E2 | `setLocale` does not re-emit `postTaskStarted` for a solving student, or with the wrong locale | uncovered |
| E3 | `setLocale` emits `postTaskStarted` in edit or show mode | uncovered: no test sends `setLocale` there |
| F1 | the green flag on `/solve` does not send `postSolutionRun` or the green-flag activity (`Controls.tsx:46-47`) | uncovered: `records a stop-all student activity ...` only waits for the `stopAll` action |
| F2 | student events are sent in edit mode | `does not reset to the initial state when running`, `resets to the initial state when running in assertion mode` (the `toHaveLength(1)` after pressing the green flag) |
| F3 | student events are sent in show mode | uncovered: `does not record student activities from stage controls` cannot fail (no task, so no origin) |
| F4 | the stop-all activity is not sent on `/solve` | `records a stop-all student activity when the stop button is pressed` |
| G1 | `loadSubmission` does not mark the task blocks (`vm.taskBlockIds`, 416) | uncovered |
| G2 | `loadSubmission` ignores or mis-selects `subTaskId` (438-446) | uncovered |

Count: 35 leaves, **11 covered** by reading (A5, B2, C3, C5, C6, D1, D4, D8, E1, F2, F4), 24 uncovered. That is about 31 percent.

Real coverage is expected to be lower. B2 hangs on one test per method; D4 is protected only by the endless fixture and its two inner lines are redundant; C3, A5 and D8 would not catch changes in the message text or the file name. The first mutant run will show whether C5 (two tests) and F2 (two tests) hold, and whether F3 and D3 survive as predicted. Leaf A1 can only be reached with the init-script technique in S26.

## Not observable from Playwright

- The VM, the assertions extension state, `runningAssertions` and listener counts (the stale-run cause of B3) are not on `window`.
- The class and the code of an error: only the message string is serialised (D2). Mutants that swap wrapper classes are equivalent from the outside.
- The real `targetOrigin` of the platform: the stub parent records whatever the app passes, but the mock event uses the app's own origin, so a test can only check "same as the event".
- Blob content through `pwPage.evaluate(() => window.postedMessages)`: a blob becomes `{}`. It can be read inside the page, or turned into bytes there.
- Unhandled promise rejections (D1) only show in the console; `page.on("pageerror")` catches them, but today no spec registers it.
- The timing of the buffering window (D4): the gap between module load and the listener is a race, only a hook on the `window.stopBufferingIframeMessages` assignment makes it reproducible.
- The exact wording in French: `content/locales/fr.json` is not asserted for the error messages; only `Scène` is seen.
- The `Retry` button and `.task-error-message` that `TestFailingTaskPage` expects do not exist in `src`; the failed-load UI cannot be asserted.

## Mutants file

`mutant-ideas.json` holds 14 mutant ideas (M01 to M14), over leaves A6, C1, C2, C4, C6, C8, D2, D3, D5, D6, E2, F1, F3, G1. Expected outcomes by reading:

- killed by an existing test: M05 (C6, `can export task` and `can get task`)
- survive because no test sees them: M01 (C1), M02 (C2), M03 (C8, hard-coded `en`), M04 (E2), M06 (D3), M07 (D5), M08 (D6), M09 (C4), M10 (F1), M11 (G1), M12 (A6), M13 (F3: the Show test cannot fail), M14 (D2)
- candidates for "equivalent from outside": none expected, but swapping a wrapper error class (D2) is equivalent, so no mutant is written for it.

## Using this as the driver

- **Generation targets** (bold rows), cheapest first: S10, S11 (events after load and after `setLocale`; existing helpers suffice), S6 and S12 (`loadTask` helper gets a `language` argument), S4 and S5 (helper that returns the response and accepts the params, builders in code), S8 (read the blob in the page), S20 (several requests in one tick), S22 and S23 and S24 and S25 (new helpers for blobs, `loadSubmission` and `importTask`), S26 (init script and a second mock source), S18 and S19(d) (fixtures, slow).
- **Page-object and helper additions** (a new `EmbeddedRpcPage` or helper file `rpc-helpers.ts`, not more members in `scratch-editor.ts`): `sendRequest(pwPage, {id, method, params, source?})` that dispatches a `MockMessageEvent`; `loadTaskWith(pwPage, task, {language, method})`; `readPostedBlob(pwPage, message path)` that returns text or bytes; `postedEvents(pwPage, method)` filtering by method; `countResponses(pwPage, id, method)`.
- **Mutant concerns:** each uncovered leaf is one concern for the mutant generator; the mutants file has one idea for 14 of them. A2, A3, A4, B1, C9, D7, E3, G2 have no mutant in the first file (the budget is 14): write them when the corresponding tests exist.
- **Do not trust for value:** `does not record student activities from stage controls` (Show, vacuous), the three invalid-task tests in Solve (they only check an error string), and any new test that reads `getSubmission` output with `file: {}`.
- **Timing:** `getSubmission` waits for a real run; the existing timeout test takes about 2 s. Do not use `waitForTimeout`; wait for the response by id with `requestSubmissionMessage`. For concurrent requests use distinct ids.
- **Isolation:** the app keeps `cachedParentOrigin` and `loadCrtProject` flags in module scope, so each test must load a fresh page (the usual `beforeEach` does).
- **Browser limit:** the only observable output of the module is `window.postedMessages` and the UI. The VM is not exposed.
