# Review (stage 4): Task load and save

Reviewed on 2026-12-03 by a session that did not write the tests. Filters 3 to 5 by reading. Filters 1 and 2 were run again on the three spec files whose code was edited in the review (EditTaskLoad, EditTaskExport, SolveTaskCases). Report: `../../filter-report-2026-12-03-task-load-save-review.txt`. SolveTaskLoad only had a comment changed; its counts are from `../../filter-report-2026-12-03-task-load-save-round1.txt`.

Result: 37 candidates, **33 keep, 3 hold, 1 deleted**. No test is unstable: every remaining test is 10/10 on Desktop and on iPad Mini landscape.

| Test | Spec | Scenario | F1 | F2 Desktop / iPad | F3 valuable | F4 right | F5 conforms | Verdict |
|---|---|---|---|---|---|---|---|---|
| names the missing assets in the error | SolveTaskLoad | S21 | ok | 10/10, 10/10 | yes (leaf A4) | yes | yes | keep |
| names an asset whose file has another format than the project says | SolveTaskLoad | S22 | ok | 10/10, 10/10 | yes (A4, A5) | yes | yes | keep |
| rejects a project file that is json but not a scratch project | SolveTaskLoad | S20 | ok | 10/10, 10/10 | yes (`{}`; the existing no-targets fixture is `{targets: []}`, another path) | yes | yes | keep |
| gives the error message in the language that was set before | SolveTaskLoad | S13 | ok | 10/10, 10/10 | yes (A8) | yes | yes | keep |
| gives the error message in the language of the request that fails | SolveTaskLoad | S13 | ok | 10/10, 10/10 | yes (A8) | bug test B4, `test.fail()` with comment | yes | keep |
| loads a task that lists an extension it does not know | SolveTaskLoad | S15 | ok | 10/10, 10/10 | yes | yes | yes | keep |
| keeps the previous task and its limits when a later load fails | SolveTaskLoad | S25 | ok | 10/10, 10/10 | yes (A9, what the page shows) | yes | yes | keep |
| shows an empty freeze button for a freeze state it does not know and ignores a block that is not there | EditTaskLoad | S17 | ok | 10/10, 10/10 | yes | known quirk? (Q6) | yes | **hold** |
| leaves the editor as it was when the task is fetched | EditTaskLoad | S8 | ok | 10/10, 10/10 | yes (D5) | yes | yes | keep |
| exports the freeze state the editor has set | EditTaskLoad | S7 | ok | 10/10, 10/10 (round 1) | **no: duplicate** | not judged | not judged | **delete** |
| exports the project, the config and every asset the project lists | EditTaskExport | S5 | ok | 10/10, 10/10 | yes (D1, D3) | yes | yes | keep |
| gives the same project and config when the task is fetched as when it is exported | EditTaskExport | S8 | ok | 10/10, 10/10 | yes (D5) | yes | yes after the fix | keep |
| loads an exported task again with the same limits, states and blocks | EditTaskExport | S6 | ok | 10/10, 10/10 | yes (D8) | yes | yes | keep |
| fills the keys a config does not have with their defaults in the export | EditTaskExport | S3 | ok | 10/10, 10/10 | yes after the fix (B5) | yes | yes | keep |
| keeps a key of the config that the app does not know when the task is exported | EditTaskExport | S4 | ok | 10/10, 10/10 | yes | yes | yes | keep |
| loads a task without a config file and exports a full config | EditTaskExport | S2 | ok | 10/10, 10/10 | yes after the fix (B6) | yes | yes | keep |
| shows every stack as editable when the config has no freeze states | EditTaskExport | S17 | ok | 10/10, 10/10 | yes | yes | yes | keep |
| exports the block limit, the stage interaction and the freeze state the editor has set | EditTaskExport | S7 | ok | 10/10, 10/10 | yes (D2) | yes | yes | keep |
| starts the next task without the block limit set on the one before | EditTaskExport | S12 | ok | 10/10, 10/10 | yes (B7) | bug test B8, `test.fail()` with comment | yes | keep |
| starts the next task without the freeze state set on the one before | EditTaskExport | S12 | ok | 10/10, 10/10 | yes (B7) | bug test B8 | yes | keep |
| starts the next task without the variable setting made on the one before | EditTaskExport | S12 | ok | 10/10, 10/10 | yes (B7) | bug test B8 | yes | keep |
| loads a task without a config file and offers students no block to add (was: "... with no block limits") | SolveTaskCases | S2 | ok | 10/10, 10/10 | yes (B6) | yes | yes after the rename | keep |
| replaces the first task and its limits with the second one | SolveTaskCases | S11 | ok | 10/10, 10/10 | yes (C7) | yes | yes | keep |
| loads a task whatever the time limit in its config is | SolveTaskCases | S16 | ok | 10/10, 10/10 | yes | known quirk? (no validation, no Q number yet) | yes | **hold** |
| saves the project only, as it was when the task was opened, in the submission | SolveTaskCases | S9 | ok | 10/10, 10/10 | yes (D7) | yes | yes after the fix | keep |
| shows a submission on top of its task and reports the start of the task | SolveTaskCases | S10 | ok | 10/10, 10/10 | yes (C4) | yes | yes | keep |
| lets the student delete a block of a reopened submission | SolveTaskCases | S10 | ok | 10/10, 10/10 | yes (C3) | bug test B9, `test.fail()` with comment | yes | keep |
| cannot show a submission whose costume files were rewritten by the editor on top of the original task | SolveTaskCases | S10 | ok | 10/10, 10/10 | yes | known quirk? (Q9) | yes | **hold** |
| selects the sprite of a submission that is named in the request | SolveTaskCases | S10 (module 4 S23/S24) | ok | 10/10, 10/10 | yes | yes | yes | keep |
| rejects a submission that is not a project and a task that has no project file | SolveTaskCases | S10 (module 4 S24) | ok | 10/10, 10/10 | yes | yes | yes | keep |
| rejects an empty file and a text file with the same error as a broken zip | SolveTaskCases | S18 | ok | 10/10, 10/10 | yes after the fix (A1) | yes | yes | keep |
| rejects a project file that is in a folder of the zip | SolveTaskCases | S19 | ok | 10/10, 10/10 | yes after the fix (A2) | yes | yes | keep |
| rejects a project file that is json but null or a list | SolveTaskCases | S20 | ok | 10/10, 10/10 | yes | yes | yes | keep |
| names only the costume that is missing, or only the sound that is missing | SolveTaskCases | S21 | ok | 10/10, 10/10 | yes (A4) | yes | yes | keep |
| names an asset whose extension is in capitals or whose file is in a folder | SolveTaskCases | S22 | ok | 10/10, 10/10 | yes | yes | yes | keep |
| rejects a project without targets and one whose targets have no costumes with an error each | SolveTaskCases | S23 | ok | 10/10, 10/10 | yes (adds the message to the existing tests, which accept any error) | yes | yes | keep |
| rejects a config file that is not json and keeps the task that was shown | SolveTaskCases | S24 | ok | 10/10, 10/10 | yes after the fix (A6, A9) | yes | yes | keep |

Hints of the script: no unawaited expectation, no `waitForTimeout`, types clean. Nothing was left unrun. No test failed, so there is no first error to list.

## The holds (a human decides)

1. `shows an empty freeze button for a freeze state it does not know and ignores a block that is not there` (EditTaskLoad, S17, Q6). It asserts `["", "🔒", "+"]`: a stack with the unknown state `"foo"` gets a freeze button without a symbol. That looks unintended. Keep if the maintainers say so; otherwise turn it into a bug test that expects a symbol (probably ✍️).
2. `loads a task whatever the time limit in its config is` (SolveTaskCases, S16). It pins that `maximumExecutionTimeInMs` of `0`, `-1`, `1e10`, `"5"` and `null` are all accepted at load (candidate defect 7 of the mapping, no validation). `0` and `null` can be produced with the editor (Q8). There is no entry in `bugs.md` for the load side: the record stage adds one (next free Q number). Keep if "the load does not validate the config" is intended.
3. `cannot show a submission whose costume files were rewritten by the editor on top of the original task` (SolveTaskCases, S10, Q9). It pins that a submission taken with `getSubmission` cannot be loaded again over the task file it came from ("The project is missing the following assets"). If that also happens with tasks saved by the editor it is a bug of the main student flow; the test comment says it may only affect hand-made task files. Not probed in the review.

## Deleted

`exports the freeze state the editor has set` (EditTaskLoad.spec.tsx). Duplicate: `exports the block limit, the stage interaction and the freeze state the editor has set` (EditTaskExport) clicks the same stack and asserts the same `freezeStateByBlockId[<editable stack>] === "frozen"` in the exported `crt.json`. It also read the exported blob by hand where `exportedCrtConfig` of `rpc-helpers.ts` exists. Row S7 keeps its test. The unused imports (`JSZip`, `EditTaskPage`) went with it. No copy of the deleted test is kept in the state folder; it can be rewritten from this description.

## Fixes made in the review

- EditTaskExport, `fills the keys ...` and `loads a task without a config file and exports a full config`: both used `toMatchObject` with `freezeStateByBlockId: {}` (and `allowedBlocks: {}`). An empty object in `toMatchObject` accepts any object, so a leaked or filled-in value passed, and the default time limit was not looked at. They now use `toEqual` on the whole config, with `maximumExecutionTimeInMs: 30000` and `enableStageInteractions: false`, which is what rows S2 and S3 say. Passed 10/10 on both projects.
- SolveTaskCases, three error tests: `/zip/i` and `/project/i` passed for almost any error text (`/project/i` also for "The Scratch VM failed to load the project."), and the `crt.json` test accepted any string. They now assert the message of the cause: `The project file is not a valid ZIP archive.`, `The project file is missing project.json.`, `The crt.json file is not valid JSON.` (the note left by the review of module 4 asked for this).
- SolveTaskCases, `saves the project only ...`: uses the helper `submittedProject` instead of parsing the blob by hand; the expectation `not.toHaveProperty("allowedBlocks")` on the project is gone, it could not fail (the parse of the file as json is what shows it is not a zip).
- SolveTaskCases, rename: `loads a task without a config file with no block limits` became `... and offers students no block to add`. The test asserts that the toolbox does not have the block; "no block limits" read as "unlimited".
- EditTaskExport and SolveTaskCases: `jszip` is imported at the top like in the other specs, not with `await import("jszip")` inside the tests.
- Comments: EditTaskLoad ("every stack still shows a state symbol" contradicted the next line), SolveTaskLoad ("Known bug candidate" is the confirmed B4).
- Not changed: the line endings. SolveTaskLoad, EditTaskLoad and SolveTaskCases have CRLF, EditTaskExport has LF; prettier only complains about that, eslint does not.

## Left weak on purpose

- `rejects a project file that is json but not a scratch project` (`{}`), `... null or a list`, and `rejects a submission that is not a project ...` expect any error string. The exact text would lock in a defect: `{}`, `null` and `[]` get "The Scratch VM failed to load the project." through a `TypeError` (candidate defect 4; the message "The project file is not a valid Scratch project." exists and is never used), and the `loadSubmission` errors are raw and not localised (candidate defect 6). The tests pin "rejected", which is right.

## Notes for later stages

- **S25 and S24 see the page only.** After a failed second load the tests read the blocks and the limit label "7", which the page does not redraw. `load-crt-project.ts:166` has already replaced `vm.crtConfig` by the defaults at that point (candidate defect 2), and no test reads the config after a failed load. A cheap check for the record or mutation stage: on `/edit`, load the test task, send a broken one, export, read `crt.json`; on `/solve`, try to add an eighth `motion_movesteps`. If the limits are gone this is a bug the two tests do not show.
- **S16 is tested for the time limit only.** The row also names `enableStageInteractions: true`; that half is pinned in module 6 (`SolveModes.spec.tsx`, the test that sets `crt.enableStageInteractions = true`). What the odd time limits do to `getSubmission` is not tested here.
- **S17:** "the stale entry stays in the export" (mapping) is not asserted; the test only shows that the task loads and three buttons exist.
- **S10:** the limits and freeze states of the task's `crt.json` after `loadSubmission` are not asserted, only the block count, the start event and (B9) the delete. `expect(await countPosted(...)).toBe(1)` reads once; it holds because the event is emitted before the response.
- **S5:** the exported `maximumExecutionTimeInMs` (5000) and the sounds are not compared; the S3 and S2 tests now pin the whole config for two other inputs.
- **S8:** the mapping also wanted "task blocks still marked" after `getTask` (`isTaskBlock` restore, leaf D5, mutant idea M13). Not observable in edit mode from the page; the test reads buttons, label and block count.
- **Bug tests:** `test.fail()` covers the whole test, so a broken setup step whose failure is an expectation (not a timeout) also counts as the expected failure. The variable test of B8 has a control (`not.toBeChecked()` before the tick); the other B8 tests and the B4 and B9 tests have none. Same remark as for B1 and B2 in module 3.
- `SolveTaskCases.spec.tsx` holds the `loadSubmission` tests that rows S23 and S24 of module 4 rest on.
- The record stage should: add the quirk entry for hold 2, replace "held" notes for Q6 and Q9 in `bugs.md`, and correct the B8 row (the three tests now fail on the exported config first; note already in `state.json`).
