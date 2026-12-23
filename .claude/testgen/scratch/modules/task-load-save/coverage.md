# Scenario coverage: Task load and save

One row per scenario of every mapping. T: tested, a named test would fail for it. P: partly tested. W: only a weak test that cannot fail (unawaited `expect`, always equal values). TODO: no test yet. B: blocked, something was tried and the reason is written down. Nothing may stay TODO or W when a module is called done (see SKILL.md, No shortcuts).

Mapping: [mapping.md](mapping.md)

| # | Scenario | Status | Test or what is missing |
|---|---|---|---|
| S1 | Valid task with a full crt.json loads and its values arrive (edit and solve) | T | existing: can load task, loads the allowed blocks |
| S2 | Task without crt.json | T | SolveTaskCases: loads a task without a config file and offers students no block to add; EditTaskExport: loads a task without a config file and exports a full config |
| S3 | Partial crt.json (only allowedBlocks) gets the other defaults | T | EditTaskExport: fills the keys a config does not have with their defaults |
| S4 | Unknown keys survive, and an unknown key does no harm | T | EditTaskExport: keeps a key of the config that the app does not know |
| S5 | Edit: export contains the loaded config and the project | T | EditTaskExport: exports the project, the config and every asset |
| S6 | Edit: round trip, export then load again | T | EditTaskExport: loads an exported task again with the same limits, states and blocks |
| S7 | Edit: a config edit is in the export | T | EditTaskExport: exports the block limit, the stage interaction and the freeze state |
| S8 | Edit: getTask returns the task and a submission, and the editor looks unchanged after | T | EditTaskLoad: leaves the editor as it was when the task is fetched |
| S9 | Solve: the submission file is the project only and carries the start state | T | SolveTaskCases: saves the project only, as it was when the task was opened |
| S10 | Load a submission over a task | T | SolveTaskCases: shows a submission on top of its task; reopened submission (bug B9); cannot show a submission whose costume files were rewritten (quirk Q9, held); selects the sprite named in the request; rejects a submission that is not a project |
| S11 | Load a second task in the same page replaces the first, with no leak | T | SolveTaskCases: replaces the first task and its limits with the second one |
| S12 | Defaults are not polluted across loads | T | EditTaskExport: starts the next task without ... (3 bug tests, B8; each reads the exported config first, then the page) |
| S13 | Locale: loadTask with language: "fr" (also error text in that locale) | T | SolveTaskLoad: language of the request (bug B4) and language set before |
| S14 | Extension: a task whose project.json lists the assertions extension loads it, also after a reload | T | existing: loads assertions extension if task contains assertion blocks |
| S15 | Extension: unknown extension id in project.json | T | SolveTaskLoad: unknown extension |
| S16 | Boundary values of the config: zero, negative, huge, non-number time limit; enableStageInteractions: true | T | SolveTaskCases: loads a task whatever the time limit in its config is (0, -1, 1e10, string, null); held in the review (quirk Q14). enableStageInteractions: true is pinned in SolveModes.spec.tsx (module 6) |
| S17 | Freeze state and block ids that do not fit | T | EditTaskLoad + EditTaskExport: unknown state, stale entry, missing key. The EditTaskLoad test is held (quirk Q6) |
| S18 | Not a zip: random bytes, empty file, a text file | T | SolveTaskLoad + SolveTaskCases: not a zip, empty file, text file |
| S19 | Zip without project.json, or with it in a folder | T | SolveTaskLoad + SolveTaskCases: no project file, project file in a folder |
| S20 | project.json is not JSON, or is JSON of the wrong shape (null, {}, []) | T | SolveTaskLoad + SolveTaskCases: not json, {}, null, a list |
| S21 | Assets missing: costumes, sounds, both; the message lists them | T | SolveTaskLoad + SolveTaskCases: costume and sound, only a costume, only a sound |
| S22 | Asset with the wrong format or name | T | SolveTaskLoad + SolveTaskCases: wrong format, capitals, file in a folder |
| S23 | No targets, and targets without costumes or sounds | T | SolveTaskCases: both broken projects give 'The Scratch VM failed to load the project.' |
| S24 | crt.json is not JSON | T | SolveTaskCases: rejects a config file that is not json and keeps the task that was shown. Pins what the page shows only (see S25 and bug B15) |
| S25 | A failed load after a good one (any error above) | T | SolveTaskLoad: keeps the previous task and its limits when a later load fails. Pins what the page shows only; the stored config is lost (bug B15, no test yet) |

## Review

Stage 4, 2026-12-03: verdict per test in [review.md](review.md). 37 candidates, 33 keep, 3 hold, 1 deleted.

## Record

Record stage of 2026-12-03. `testgen-state.mjs check` prints total 25, tested 25, blocked 0, open: 0.

- Scenarios: 25 tested, 0 blocked, 0 open.
- New tests of the module, counted in the files: 36 in 4 untracked spec files (SolveTaskLoad 7, EditTaskLoad 2, EditTaskExport 11, SolveTaskCases 16). 37 were written; verdicts of the review: 33 keep, 3 hold, 1 deleted (`EditTaskLoad: exports the freeze state the editor has set`, a duplicate; row S7 keeps its test). Five tests are marked `test.fail`: B4 (SolveTaskLoad, 1), B8 (EditTaskExport, 3), B9 (SolveTaskCases, 1).
- Holds, a human decides (all 10/10 on both projects): Q6 unknown freeze state shows an empty button (S17, EditTaskLoad); Q14 the time limit of the config is not validated at load (S16, SolveTaskCases; new entry of this stage); Q9 a submission cannot be shown over the original task when the editor rewrote the costume files (S10, SolveTaskCases). The rows stay T: the tests exist and pass; the hold is about whether the behavior is intended.
- Rows that rest on tests outside this module's spec files: S1 and S14 on existing tracked tests (`can load task`, `loads the allowed blocks`, `loads assertions extension if task contains assertion blocks`); the second half of S16 (`enableStageInteractions: true`) on `SolveModes.spec.tsx` of module modes-task-config, which is not filtered or reviewed yet. Update of 2026-12-03 (record stage of module 6): that module is filtered and reviewed; the test, `lets students use the stage when the task allows interaction`, was kept (10/10 on both projects). The row is not reopened.
- Rows of other modules that rest on this module's tests: block-freezing S3 (pointer moved in this stage from the deleted EditTaskLoad test to the EditTaskExport test of S7) and S24; embedded-rpc S3, S4, S22, S23, S24; modes-task-config S27 (B8 tests). None is reopened by the review.
- New in `../../bugs.md` in this stage: bug **B15** (a failed load after a good one resets the stored config: the export in edit has the default config, the toolbox in solve is empty once it is drawn again) and quirk **Q14**. Corrected: the B8 row (the three tests fail on the exported config first), Q6 and Q9 (held), two "suspected" entries now confirmed.
- B15 was found by the probe the review asked for (review.md, "Notes for later stages"): a temporary spec, run once on Desktop against the build, then deleted. It has **no test**: a test written now would skip the filter and review stages. The S24 and S25 tests pass with the bug, because they read the page, which is not drawn again. What to write is in the B15 row.
- Known gaps, not open rows (from the review): the stale freeze entry in the export (S17); limits and freeze states after `loadSubmission` (S10); `isTaskBlock` after `getTask` (S8, leaf D5); the exported time limit and sounds (S5); what odd time limits do to a run (S16); Q9 with a task saved by the editor; no control for the setup of the B4, B9 and two B8 bug tests.
- Last full-count script reports: `../../filter-report-2026-12-03-task-load-save-review.txt` (15:45; EditTaskLoad, EditTaskExport, SolveTaskCases) and `../../filter-report-2026-12-03-task-load-save-round1.txt` (15:07; SolveTaskLoad, where the review changed only a comment). The four spec files were last written at 15:34. Helpers (untracked, shared with modules 4 and 6): `rpc-helpers.ts`, `page-objects/rpc-page.ts`, `tasks/task-builders.ts`. No tracked file of the repo is changed; nothing is committed.
