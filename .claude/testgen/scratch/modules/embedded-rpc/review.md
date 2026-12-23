# Review (stage 4): Embedded RPC and submission

Reviewed on 2026-12-03 by a session that did not write the tests. Filters 3 to 5 by reading; filters 1 and 2 were run again on all four spec files because two of them were edited in the review. Report: `../../filter-report-2026-12-03-embedded-rpc-review.txt` (earlier runs: `%TEMP%/filter-report-m4.txt` for SolveRpc, EditRpc, ShowRpc and `../../filter-report-2026-12-02.txt` for SolveMessages, all at the full count).

Result: 18 tests, 17 keep, 1 hold, 0 deleted.

| Test | Spec | Scenario | F1 | F2 Desktop / iPad | F3 valuable | F4 right | F5 conforms | Verdict |
|---|---|---|---|---|---|---|---|---|
| opens the task in the language of the load request | SolveRpc | S6 | ok | 10/10, 10/10 | yes (leaf C2) | yes | yes | keep |
| reports the language of the load request in the task-started activity | SolveRpc | S6 | ok | 10/10, 10/10 | yes (C8) | yes | yes | keep |
| reports the opened project and the origin in the task-started activity | SolveRpc | S8 | ok | 10/10, 10/10 | yes (C8, A6) | yes | yes | keep |
| reports a task-started activity again with the new language when the language changes | SolveRpc | S11 | ok | 10/10, 10/10 | yes (E2) | yes | yes | keep |
| does not report a task-started activity when the default task is requested | SolveRpc | S5 | ok | 10/10, 10/10 | yes | yes | yes | keep |
| answers each of two simultaneous submission requests once | SolveRpc | S20 | ok | 9/10, 10/10; alone 20/20 | yes | may be a defect of the app | yes | **hold** (1/10 under load) |
| rejects a task that is not a zip file with an error | SolveRpc | S4 | ok | 10/10, 10/10 | yes after the fix (C4) | yes | yes | keep |
| rejects a task without a project file with an error | SolveRpc | S4 | ok | 10/10, 10/10 | yes after the fix (C4) | yes | yes | keep |
| rejects a task whose project file is not valid json with an error | SolveRpc | S4 | ok | 10/10, 10/10 | yes after the fix (C4) | yes | yes | keep |
| changes the language without reporting a task-started activity | EditRpc | S12 | ok | 10/10, 10/10 | yes (E3) | yes | yes | keep |
| loads a task sent as an import and answers with the import method | EditRpc | S25 | ok | 10/10, 10/10 | yes (B1) | yes | yes | keep |
| does not report a task-started activity when a task is loaded | ShowRpc | S10 | ok | 10/10, 10/10 | yes (C7) | yes | yes | keep |
| changes the language without reporting a task-started activity | ShowRpc | S12 | ok | 10/10, 10/10 | yes (E3) | yes | yes | keep |
| answers a message that arrives before the app is ready, once | SolveMessages | S26 | ok | 10/10, 10/10 | yes (A1) | yes | yes after the fix | keep |
| ignores a message that does not come from the window of the platform | SolveMessages | S26 | ok | 10/10, 10/10 | yes (A3) | yes | yes after the fix | keep |
| ignores a message that is not an object | SolveMessages | S26 | ok | 10/10, 10/10 | yes | yes | yes after the fix | keep |
| answers a request with a method it does not know | SolveMessages | S26 | ok | 10/10, 10/10 | yes (A4) | yes | yes after the fix | keep |
| answers a request that is sent twice with the same id twice | SolveMessages | S26 | ok | 10/10, 10/10 | yes | yes | yes after the fix | keep |

Hints of the script: no unawaited expectation, no `waitForTimeout`, lint clean. Nothing was left unrun.

## The hold

`answers each of two simultaneous submission requests once` (SolveRpc.spec.tsx, S20). One failure in 10 runs on Desktop while the other tests ran in parallel; 20 of 20 alone with one worker; 10 of 10 on iPad; 10 of 10 on both projects in the run of 2026-12-02. First error, at `expect(second.result).toEqual(first.result)`: the answer to id 20 had the failed assertion (`Sprite1$=AZYDuVf2OMO^acD9JwZ`, "Unnamed Assertion"), the answer to id 21 had `failedTests: []` and `passedTests: []`. Both requests were answered once and without an error.

This is what candidate defect D3 of the mapping predicts (two `getSubmission` calls share the enabling and disabling of the extension and the reload in `prepareCrtProjectForExport`): under load the second submission comes back with no tests, which the platform would store as it is. The test is not wrong, so it is neither deleted nor rewritten. For the record stage: add an entry to `bugs.md`. Bug or quirk is for a human to decide, because the platform is expected to wait for each answer (mapping, ordering rule 3). `test.fail()` does not fit a failure that shows in 1 of 10 runs.

## Fixes made in the review

- SolveRpc, the three error tests: the regexes (`/zip/i`, `/project\.json|project file/i`, `/json|project/i`) passed for almost any error text (the last one also for "Could not load the project."), and the zip one repeated what `SolveTaskCases: rejects an empty file and a text file with the same error as a broken zip` asserts. They now assert the exact message of the cause, which is what row S4 and leaf C4 are about: `The project file is not a valid ZIP archive.`, `The project file is missing project.json.`, `The project.json file is not valid JSON.` Run afterwards: 10/10 on both projects.
- SolveMessages: the nested `test.describe("when the app is ready")` with its own `beforeEach` is gone (conventions: one top-level describe, no nesting). The four tests call a local `openApp(pwPage, baseURL)`; the first test opens the page the same way after its init script. The inline `import("playwright/test").Page` became a type import. Run afterwards: 10/10 on both projects.
- No test was removed.

## Notes for later stages

- S10 names "show and show only code"; the test loads `/show?showStage` only. Both are the same page without `isStudentSolving`, so the row stays T, but a mutant on the query handling would not be seen here.
- `reports a task-started activity again ...`: `toMatchObject({ id: 50, method: "setLocale" })` cannot fail (the helper finds the response by id and method). The other two assertions of the test can. Left as it is.
- `answers a request that is sent twice with the same id twice` pins "no deduplication by id". Judged right (a server answers every request), not a quirk.
- Module 5 (`SolveTaskCases`, not reviewed yet) has the weaker `/zip/i` and `/project/i` checks for other inputs (empty file, text file, project file in a folder); they are not duplicates of the three tests here.
- The helpers `rpc-helpers.ts` and `page-objects/rpc-page.ts` are shared with modules 5 and 6. `RpcPage.attach` has no `load`, unlike the other page objects, because these tests send the task themselves with parameters `helpers.loadTask` does not take; accepted.
