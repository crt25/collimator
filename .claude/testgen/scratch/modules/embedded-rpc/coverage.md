# Scenario coverage: Embedded RPC and submission

One row per scenario of every mapping. T: tested, a named test would fail for it. P: partly tested. W: only a weak test that cannot fail (unawaited `expect`, always equal values). TODO: no test yet. B: blocked, something was tried and the reason is written down. Nothing may stay TODO or W when a module is called done (see SKILL.md, No shortcuts).

Mapping: [mapping.md](mapping.md)

| # | Scenario | Status | Test or what is missing |
|---|---|---|---|
| S1 | getHeight in every mode | T | existing: can get height (4 specs) |
| S2 | loadTask with a valid task | T | SolveRpc, EditRpc, ShowRpc: response without error |
| S3 | loadTask with a broken task: missing assets, no targets, no costumes or sounds | T | existing + SolveTaskLoad: error texts |
| S4 | loadTask error text per cause | T | SolveRpc: rejects a task that is not a zip file / without a project file / whose project file is not valid json (exact message each, since the review) + SolveTaskLoad + SolveTaskCases |
| S5 | loadTask with useDefaultTask: true | T | SolveRpc: does not report a task-started activity for the default task |
| S6 | loadTask with language: "fr" | T | SolveRpc: opens the task in the language of the load request |
| S7 | postTaskStarted after a solving load | T | existing + SolveRpc |
| S8 | postTaskStarted payload and target origin | T | SolveRpc: reports the opened project and the origin |
| S9 | postTaskStarted absent in edit | T | existing (message count) |
| S10 | postTaskStarted absent in show and show only code | T | ShowRpc: does not report a task-started activity when a task is loaded (on `/show?showStage` only; the code-only view has no test of its own, same page and same `isStudentSolving`) |
| S11 | setLocale re-emits postTaskStarted with the new locale | T | SolveRpc: reports a task-started activity again with the new language |
| S12 | setLocale in edit and show | T | EditRpc and ShowRpc: changes the language without reporting |
| S13 | getSubmission for a task without assertions | T | existing: can get submission |
| S14 | getSubmission after a failing and after a passing run | T | existing + SolveAssertionVariants |
| S15 | getSubmission twice, and after stop | T | SolveAssertions: same submission twice, after stop |
| S16 | Known (a), bug B3: green flag twice about 50 ms apart | T | SolveAssertions: double green flag (bug B3) |
| S17 | Known (b), Q2: task longer than its limit | T | SolveAssertionVariants: task longer than its time limit |
| S18 | Known (b), second half: ASSERTIONS_CHECKED never fires | B | tried: an after-run script that never ends still gives a normal, empty result, so the check always fires. The 'taking too long' error for a check that never fires could not be reached (see quirk Q10) |
| S19 | Known (c) and (d): VM lag after a drag; green flag starts nothing | T | SolveAssertionScenarios: a task with no green flag script gives its result after the time limit |
| S20 | Two getSubmission requests at once | T | SolveRpc: answers each of two simultaneous submission requests once (review verdict hold: 1 failure in 10 on Desktop under parallel load, the second answer had no tests; see review.md and quirk Q13 in bugs.md) |
| S21 | getTask and exportTask in edit | T | existing: can get task, can export task |
| S22 | exportTask and getTask content | T | EditTaskExport: exports the project, the config and every asset; getTask gives the same |
| S23 | loadSubmission round trip | T | SolveTaskCases: shows a submission on top of its task; cannot show one with rewritten costumes (quirk Q9) |
| S24 | loadSubmission with subTaskId, and failures | T | SolveTaskCases: selects the sprite named in the request; rejects a submission that is not a project |
| S25 | importTask in edit | T | EditRpc: loads a task sent as an import |
| S26 | Messages before ready, foreign messages, unknown methods | T | SolveMessages: before ready, wrong source, not an object, unknown method, repeated id |

## Record

Record stage of 2026-12-03. `testgen-state.mjs check` prints total 26, tested 25, blocked 1, open: 0.

- Scenarios: 25 tested, 1 blocked (S18, see its row and Q10), 0 open.
- New tests of the module, counted in the files: 18 in 4 spec files (SolveRpc 9, EditRpc 2, ShowRpc 2, SolveMessages 5). Verdicts of the review (review.md): 17 keep, 1 hold, 0 deleted. No test of these files is marked `test.fail`.
- Hold: `answers each of two simultaneous submission requests once` (S20), logged in the record stage as quirk Q13 in bugs.md. A human decides whether it is a bug.
- Rows that rest on tests outside this module's spec files: S1, S7, S9, S13, S21 and parts of S3 and S14 on existing tracked tests; S15, S16 on SolveAssertions, S14, S17 on SolveAssertionVariants, S19 on SolveAssertionScenarios (module assertions, reviewed); S3, S4 on SolveTaskLoad and SolveTaskCases, S23, S24 on SolveTaskCases (module task-load-save, not reviewed yet); S22 on EditTaskExport (not reviewed yet). A verdict of delete in those reviews would reopen the row here.
- Update of 2026-12-03 (record stage of module task-load-save): that module is reviewed. Every test the rows S3, S4, S22, S23 and S24 rest on was kept, except `cannot show one with rewritten costumes` (S23, second test), which is held (Q9). No row is reopened.
- Bugs and quirks that touch the module: B3 (S16), B4 (loadTask error language, test in SolveTaskLoad), Q2 (S17), Q5 (S19), Q9 (S23), Q10 (S18), Q13 (S20, new).
- Known gaps, not open rows: S10 only on `/show?showStage`; two concurrent `loadTask` requests; `setLocale` on `/solve` before any load (`emitTaskStarted` does not catch the rejection of `sendRequest`); the errors of `loadSubmission` before its `try`; `vm.taskBlockIds` never reset.
