# Pilot: assertions extension of the scratch app

## Contents

- Conventions (pointer)
- Abstract model
- Refinement mapping table (scenarios S1 to S21) and candidate defects
- Entity consistency
- Fault tree (27 leaves, estimated coverage)
- Using this as the pilot's driver
- Observations from candidate runs

Draft, built by reading code and test names in `collimator/apps/scratch`. The scenario and leaf coverage come from reading, not from mutant runs.
Target: `src/extensions/assertions/index.ts`, with `useAssertionsState`, `useAssertionsEnabled`,
`AssertionsState`, `AssertionsModal`, `vm/target-state.ts` and the `getSubmission` flow in `useEmbeddedScratch.ts`.

## Conventions

See [conventions-collimator-scratch.md](conventions-collimator-scratch.md).

## Abstract model

State: `enabled`, `runningAssertions`, `rememberedState` (per target), `results` (passed and failed per target).
Events: `ENABLE_ASSERTIONS`, `DISABLE_ASSERTIONS`, `PROJECT_LOADED`, `PROJECT_START`, `PROJECT_RUN_STOP`, `PROJECT_STOP_ALL`, `targetWasCreated`, and `noop_assert` executing.
Output: `ASSERTIONS_CHECKED(passed, failed)`, rendered as `passed / total` in `assertion-state`, and sent as `passedTests` and `failedTests` by `getSubmission`.

Transition sketch:

```
disabled --ENABLE--> idle(enabled, baseline remembered)
idle --PROJECT_START--> running (targets restored to baseline, results cleared)
running --PROJECT_RUN_STOP, project has after-run hats--> checking (runningAssertions = true, hats started)
running --PROJECT_RUN_STOP, no hats--> idle (ASSERTIONS_CHECKED with empty lists)
checking --PROJECT_RUN_STOP--> idle (runningAssertions = false, ASSERTIONS_CHECKED)
any enabled state --PROJECT_STOP_ALL--> idle (targets restored, results cleared)
any enabled state --DISABLE--> disabled (results cleared, listeners removed)
```

## Refinement mapping table

One row per abstract scenario. "Today" is the concrete Playwright setup. `Existing` names the test that already exercises it, from the test names and the bodies I read.

| # | Abstract scenario | Today (concrete setup) | Expected result | Why | Existing |
|---|---|---|---|---|---|
| S1 | Enabled, task not solved, one run | `AssertionTaskPage.load`, `pressGreenFlag` | `passed` 0, `total` 1 | the assertion on the sprite is false | `reports the correct numbers of assertions when failing`, `can disable assertion mode` |
| S2 | Enabled, task solved, one run | five `motion_movesteps` appended, `pressGreenFlag` | `passed` 1, `total` 1 | the assertion on the sprite is true | `reports the correct numbers of assertions when passing` |
| S3 | Enabled, two runs in a row | solved task, `pressGreenFlag` twice | still 1 / 1 | state resets to the baseline at every start, so the sprite does not drift | `resets to the initial state when running` (Solve), `resets to the initial state when running in assertion mode` (Edit) |
| S4 | Run with assertions disabled, then enable, then run | run once, `enableAssertions`, run again | 0 / 1: the first run persists | no reset while disabled | `does not reset to the initial state when running` |
| S5 | Disabled after a result | `disableAssertions` after a run | `assertion-state` disappears | UI follows `ASSERTIONS_DISABLED` | `can disable assertion mode`, `resets to the initial state when running in assertion mode` |
| S6 | Re-enable after disable | disable, change the task, run several times, enable, run | result from the last run only | baseline is remembered again on enable | `can disable assertion mode` |
| S7 | Submission after a failing run | `getSubmission` over the mocked RPC | one entry in `failedTests`, `Unnamed Assertion`, id `Sprite1$=...` | `getSubmission` maps results to tests | `reports the correct numbers of assertions when failing` |
| S8 | Submission after a passing run | same, solved task | one entry in `passedTests` | same | `reports the correct numbers of assertions when passing` |
| S9 | **Stop-all after a run** | run, `pressStopButton`, then inspect the sprite | sprite back at baseline, no results | `PROJECT_STOP_ALL` resets targets and results | none (only the stop-all activity message is tested) |
| S10 | **Several assertions in one sprite** | new fixture: two assertions, one true, one false | `passed` 1, `total` 2, one in each list | results are accumulated per block | none |
| S11 | **Assertions in several sprites** | new fixture: one assertion in each of two sprites | counts add up, `contextName` is each sprite | results are collected over all targets | none |
| S12 | **Project without after-run assertion hats** | new fixture: no `whenTaskFinishedRunning` hat | `ASSERTIONS_CHECKED` with empty lists, the state shows no counts | `onProjectStop` takes the else branch | none |
| S13 | **Stop during the after-run phase** | run, stop-all while the hats run (timing-sensitive) | next run still reports its results | `runningAssertions` should not stay set | none; candidate defect, see below |
| S14 | **Clone of a sprite that asserts** | new fixture with `create clone` | clone's assertion is counted once, state is inherited | `onTargetCreated` copies custom state | none |
| S15 | **Project load while enabled** | `loadTask` a second task after enabling | baseline is the new project's state | `onProjectLoaded` re-remembers | none |
| S16 | **Sprite properties other than x** | fixture that changes direction, size, visibility, costume | all restored at the next run | `restoreSpriteStateForExecution` | none (only x is observable today) |
| S17 | **Enable twice** | emit `ENABLE_ASSERTIONS` twice, run | one result set, one reset | listeners must not be registered twice | none (`can load assertion extension twice` loads the extension, it doesn't enable twice) |
| S18 | **Temporary enable in `getSubmission`** | edit mode, assertions disabled, `getSubmission` | assertions disabled again afterwards, no UI | `finally` restores the state | none |
| S19 | **Execution timeout** | task with an endless loop and a short `maximumExecutionTimeInMs` | `getSubmission` rejects with the timeout error | the stop grace period passes | none |
| S20 | **Failing block glow** | failing run, then inspect the block | glow on the failing block, off after it passes | `updateBlockGlow` | none |
| S21 | **Success styling and modal** | passing and failing runs, open the modal | green state when `passed > 0` and no failures; modal lists names | `isSuccessful` and `AssertionsModal` | none; visual snapshot candidates |

Bold rows are the scenarios the generators should aim at first. A row is "done" when a kept test exists that passes for the stated reason and fails when the mapped leaf in the fault tree is mutated.

### Candidate defects found by reading (not confirmed, to be checked with characterization tests first)

1. **Leaked `PROJECT_LOADED` listener.** `onEnableAssertions` registers it, `onDisableAssertions` never removes it. `getSubmission` enables and disables assertions every time they were off, so listeners accumulate. Probably harmless to the results, but it grows with every submission. Check with `runtime.listenerCount("PROJECT_LOADED")` over repeated enable/disable. (S17, S18)
2. **Stale `runningAssertions`.** `onProjectStopAll` resets targets but not `runningAssertions`. If stop-all lands between the two phases, the next run may skip the after-run hats and report an empty result. (S13)
3. **Double enable.** `onEnableAssertions` has no guard, so a second call registers every listener again. (S17)

## Entity consistency (adapted from the playbook)

| Entity | What the test calls it | State its data gives it | Read on the code path? | Consistent? |
|---|---|---|---|---|
| `assertion-task` sprite `Sprite1` | the solvable task | one `assertions_noop_assert` on a condition about the x position, one `whenTaskFinishedRunning` hat, `motion_movesteps` stack | yes, the x position decides the outcome | the tests imply a target of x = 50 after five steps (a comment says a second run without reset ends at 100). I haven't confirmed the value in `project.json`. |
| `test-failing-task` | a task that fails | not read | not read | to check |

Every new fixture needs this table filled before its tests are accepted.

## Fault tree

Top event: **after a run with assertions enabled, the reported passed and failed assertions, or the state of the VM, do not match a clean run from the remembered baseline.**

Covered means a named existing test would fail if that fault happened. This comes from reading names and bodies, not from running mutants, so treat it as an estimate.

| Leaf | Fault | Covered by |
|---|---|---|
| A1 | baseline not remembered when enabling | `resets to the initial state when running` (both) |
| A2 | baseline not refreshed when a project loads while enabled | uncovered |
| A3 | restore skips fields other than x (direction, size, visibility, costume, stage values) | uncovered |
| B1 | no reset at `PROJECT_START` | `resets to the initial state when running` (both) |
| B2 | no reset or no result clearing at `PROJECT_STOP_ALL` | uncovered |
| B3 | results accumulate over runs | `resets to the initial state when running` (both): second run must give 1 / 1 |
| C1 | after-run hats never started | all counting tests |
| C2 | `runningAssertions` not cleared after phase 2 | `resets to the initial state when running` (Solve), second run |
| C3 | `runningAssertions` stays set after stop-all | uncovered |
| C4 | wrong behavior when the project has no after-run hats | uncovered |
| D1 | `noop_assert` records pass and fail the wrong way round | S1 and S2 tests |
| D2 | default name not applied when the name is missing | the two `getSubmission` tests |
| D3 | several assertions or several sprites not aggregated | uncovered (single-assertion fixture) |
| D4 | an assertion that runs twice counted once or twice incorrectly | uncovered |
| D5 | clone does not inherit state | uncovered |
| E1 | disabling leaves the `PROJECT_START` listener, so runs still reset | `does not reset to the initial state when running` |
| E2 | disabling does not clear stored results | uncovered (the UI hides itself anyway, so it can't be seen there) |
| E3 | disabling leaves the `PROJECT_LOADED` listener | uncovered |
| E4 | enabling twice registers listeners twice | uncovered |
| E5 | `getSubmission` leaves assertions enabled when it enabled them | uncovered |
| F1 | UI does not follow `ASSERTIONS_CHECKED` | all counting tests |
| F2 | initial enabled-state query unanswered | `loads assertions extension if task contains assertion blocks` |
| F3 | wrong success styling | uncovered |
| F4 | modal lists the wrong assertions | uncovered |
| F5 | failing blocks do not glow, passed blocks keep glowing | uncovered |
| G1 | submission maps names, ids or context names wrongly | both `getSubmission` tests (exact `toEqual`) |
| G2 | timeout path does not reject | uncovered |

Estimated coverage by reading: **11 of 27 leaves** (A1, B1, B3, C1, C2, D1, D2, E1, F1, F2, G1) is about 41 percent.
Real coverage is expected to be lower: several of these leaves only count as covered if the mutation changes the one observable, the x position.

## Using this as the pilot's driver

- **Generation targets:** the bold rows S9 to S21 and the uncovered leaves, each with the row's scenario text in the prompt.
- **Mutant concerns:** each uncovered or weakly covered leaf is one concern for the mutant generator. The mutant must be a concrete edit at that leaf in the extension file or in the hook it names.
- **Verification of this file:** run the mutants. A leaf counts as covered only if a mutant at that leaf is killed by a kept test. Differences from the estimate above are the first result of the pilot.

## Observations from candidate runs

- **Edit candidates** (`EditAssertions.spec.tsx`): stable, 20/20 per test on Desktop and iPad. Scenarios: stop then rerun (S3 variant), several enable and disable toggles (S6, S17 variant), re-enable shows the previous result (a possible quirk, hold).
- **Solve candidates** (`SolveAssertions.spec.tsx`), probed with 10 to 20 runs per variant, one worker:
  - **Solved task, submission requested right after appending the last block:** 0/20. The task is reported as failing (0 passed, 1 failed), not empty. Waiting 3 s first, or running the project and waiting for the assertion state, gives 20/20. This is a test problem: the VM has not caught up with the dragged blocks. Fix by waiting before requesting.
  - **Unsolved task, green flag pressed twice in quick succession:** the assertion state never appears (9 of 10 runs), and a submission requested afterwards comes back with no passed and no failed results (10/10). Existing tests that run twice wait 1 s in between and pass. Likely app behavior: a stale `runningAssertions` (candidate defect 2) or a race between two starts. A student could double-click the green flag, so it is worth a bug report. Unconfirmed, because the VM can't be observed from Playwright.
  - **Unsolved task, cold submission with no runs:** correct (0 passed, 1 failed), 10/10.
- **Browser limit:** the VM isn't exposed on `window`, so the three candidate defects can only be reached by behavior.
- **After the fixes:** the two solved-task submission tests wait for the run result first and pass 10/10 on both projects. The double-flag test (second click 50 ms after the first, run inside the browser, `test.fail()`) reproduces the bug 10/10 on both projects under normal load, but only 6/10 to 17/20 while the machine was heavily loaded: the bug window is about 30 to 70 ms and shifts with CPU load. Verdict hold: report the bug with its repro, and don't merge the test as a stable one.


## Characterization set status

Candidates: `EditAssertions.spec.tsx` (3), `SolveAssertions.spec.tsx` (3), `SolveAssertionVariants.spec.tsx` (9), with five generated fixtures (`assertion-task-*`, generator `tools/make-assertion-fixtures.mjs`). All run 10/10 on Desktop and iPad, lint and types clean, except the held tests below. Value verdicts are by reading, not by mutants.

| Scenario or leaf | Candidate test | Status |
|---|---|---|
| S10, D3: several assertions in one sprite | counts a passed and a failed assertion of one sprite separately; reports the assertions of the solved task by name | keep, provisional |
| S21 (modal part), F4 | lists each assertion with its name and status in the assertions modal | keep, provisional |
| S12, C4: no after-run hat | shows no assertion counts…; reports no tests in the submission… | keep, provisional |
| S11, D3: several sprites | adds up the assertions of several sprites; reports the sprite of each assertion in the submission | keep, provisional |
| S16, A3: direction and size restored | restores direction and size before every run (uses one `waitForTimeout(1000)`, as the existing Solve spec does) | keep, provisional |
| S19, G2: run past the time limit | reports the assertions as they stand when the task runs longer than its time limit. The app stops the run and still checks the assertions; `TimeoutExceededError` is not reached here. Confirm this is the intent. | keep, provisional |
| S3 and S6 variants | keeps reporting the result after the project was stopped; reports the result of the last run after assertions were toggled several times | keep, provisional |
| S1 to S8 gaps | reports the same submission when it is requested twice; reports the submission … after the project was run and stopped | keep, provisional |
| stale result after re-enable | shows the previous result when assertions are enabled again before a new run | hold: possible quirk |
| double green flag | reports a failing submission … pressed twice quickly | hold: bug candidate, timing-sensitive |

Estimated leaf coverage by reading, with the candidates: 14 of 27 (C4, D3, F4 added). A3 and G2 are only partly covered. Still to be measured with mutants.

## Repair after the filter run (2026-12-03, round 1)

Probed with a temporary spec (deleted again), build target, 1 worker.

- **Candidate defect 2 is confirmed (bug B13, leaf C3).** In the browser: green flag, stop after `d` ms, 600 ms pause, green flag, read the assertion state; `d` from 0 to 120 in steps of 4, solved assertion task.
  - stop up to about 25 ms: next run `1 / 1`;
  - stop about 30 to 55 ms (scripts ended, check not started): the check still runs after the stop and shows `0 / 1` (sprite already put back, quirk Q11); next run `1 / 1`;
  - stop about 60 to 95 ms on Desktop, 44 to 90 ms on iPad (hats started, not run): **next run shows no counts**; the run after it is `1 / 1` again;
  - stop about 95 to 100 ms: state without counts after the stop, next run `1 / 1`;
  - later: `1 / 1` throughout.
  The window is about 35 ms wide and its start moves with load and with a cold page (near 40 ms in the filter run). A fixed delay therefore cannot be stable: the 40 ms test failed 0/10 and 9/20, and the 80 ms test passed 10/10 only because the window was earlier under load.
- **S13 tests now:** the 5 and 20 ms tests stay (before the window, 10/10). The 40 and 80 ms tests became one bug test that presses stop every 8 ms from 24 to 120 ms inside the browser and returns the first delay whose next run is not `1 / 1` (`test.fail`). The waits inside it (500 and 800 ms) are needed: neither the end of a stopped run nor the end of the next run can be seen while an old result is shown.
- **Costume test on iPad was a test problem, not the app.** On the iPad viewport the flag stack of `assertion-task-costume` starts under the toolbox (hat x 126, toolbox right edge 312). `scrollBlockIntoView` moves it only to x 257 in one call, so the drop point (x + 50 = 307) is still on the toolbox and the dragged block is removed; nothing is appended and the second run stays `0 / 1`. A second scroll brings it to x 322. With `motion_movesteps` tasks the first scroll ends at x 277, just outside, which is why the other tests pass. Fix: the test calls `page.scrollBlockIntoView` once before the append and checks the limit label (`3` to `2`) so a lost block fails at the drag, not at the result. Any new test that appends to a stack of a variant task on iPad should do the same.
- **The three files the saved report did not cover were run** (script on all five spec files, report `filter-report-2026-12-03.txt` in the scope folder): filter 1 accepted all five, types and lint clean, every test 1/1 and 10/10 on Desktop and iPad Mini landscape, except the B3 bug test "reports a failing submission … after the green flag was pressed twice quickly": 7/10 Desktop, 6/10 iPad, 18/20 alone. Its `test.fail` passed only when the fixed 50 ms hit the window. Probe (second press every 6 ms from 10 to 120 ms, 600 ms pause, then a submission): the state shows no counts for a second press about 40 to 110 ms after the first, and the later submission is correct; so the empty submission of B3 needs the request right after the second press. The test now tries the second press every 10 ms from 20 to 110 ms, asks for the submission at once each time and collects the delays with a wrong submission: 10/10 on both projects, 20/20 alone. This change was made after the report of 2026-12-03, so `SolveAssertions.spec.tsx` is the one file the next script run must cover.
- The changed tests of `EditAssertionScenarios.spec.tsx` and `SolveAssertionScenarios.spec.tsx` are in that report with 10/10 on both projects; the stop sweep also ran 20/20 alone.

## Review (2026-12-03, filters 3 to 5, by a fresh agent)

Read against `extensions/assertions/index.ts`, `useAssertionsState.ts`, `AssertionsState.tsx`, `getSubmission` in `useEmbeddedScratch.ts`, and the existing tests in `Solve.spec.tsx` and `Edit.spec.tsx`. Value verdicts are by reading, not by mutants. 30 tests in, 23 keep, 4 hold, 3 delete. After the edits the script ran again on the four changed files (`filter-report-2026-12-03-review.txt` in the scope folder): filter 1 accepted, types and lint clean, all 24 tests of these files 1/1 and 10/10 on Desktop and iPad Mini landscape. `SolveAssertions.spec.tsx` only had a comment changed (10/10 in the round 2 report).

A fact that decides several verdicts: **the shown result only changes on `ASSERTIONS_CHECKED`.** Stop-all and a new start clear the lists inside the extension but emit nothing, so an old `passed / total` stays on screen until the next check. An expectation that the state shows the same counts as before a stop or a rerun passes at once on the old result and cannot fail, unless the test waits for the run to end by other means.

| Test | File | Scenario | F3 valuable | F4 right | F5 conforms | Verdict |
|---|---|---|---|---|---|---|
| keeps reporting the result after the project was stopped | EditAssertions | S3 | fails: the last expectations are met by the result of the first run, which stays through the stop; the first half repeats the existing edit reset test | - | - | delete |
| reports the result of the last run after assertions were toggled several times | EditAssertions | S6, S17 | ok: three enables and two disables with no run in between; the counts come from the one run | ok | ok | keep |
| shows the previous result when assertions are enabled again before a new run | EditAssertions | S6 (Q1) | ok | stale value shown again: known quirk? | ok | hold |
| reports the same submission when it is requested twice | SolveAssertions | S3, S8 | ok | ok | ok | keep |
| reports the submission of the solved task after the project was run and stopped | SolveAssertions | S3, S9 | ok: the only stable test of run, stop, run with a fresh observable | ok | ok | keep |
| reports a failing submission for the unsolved task after the green flag was pressed twice quickly | SolveAssertions | B3 | ok | bug test, `test.fail`, comment says what is wrong | ok (the flag locator repeats `ModesPage.greenFlag`) | keep |
| counts a passed and a failed assertion of one sprite separately | SolveAssertionVariants | S10 | ok | ok | ok | keep |
| lists each assertion with its name and status in the assertions modal | SolveAssertionVariants | S21 | ok | ok | ok | keep |
| reports the assertions of the solved task by name in the submission | SolveAssertionVariants | S7, S8 | ok | ok | ok | keep |
| shows no assertion counts when the task has no after-run assertions | SolveAssertionVariants | S12 | fails: the fixture has no assertion block at all, the counts are absent before the run too and nothing waits for the end of the run | - | - | delete |
| reports no tests in the submission when the task has no after-run assertions | SolveAssertionVariants | S12 | ok: the submission only resolves through the branch without hats | ok | ok | keep |
| adds up the assertions of several sprites | SolveAssertionVariants | S11 | ok | ok | ok | keep |
| reports the sprite of each assertion in the submission | SolveAssertionVariants | S11 | ok | ok | ok | keep |
| restores direction and size before every run | SolveAssertionVariants | S16 | ok: no stop between the runs, so the reset at the start is what is pinned; the fixed wait is what lets it fail | ok | `waitForTimeout(1000)`, as `Solve.spec.tsx` does; no observable for the end of the second run | keep |
| reports the assertions as they stand when the task runs longer than its time limit | SolveAssertionVariants | S19 (Q2) | ok | ok: the source says so ("Give the VM time to process the stop signal and emit ASSERTIONS_CHECKED before rejecting"), so Q2 is intended | ok | keep |
| counts an assertion once when the sprite has made a clone of itself | SolveAssertionScenarios | S14 (B11) | ok | the behavior is confirmed, but hats run in clones in Scratch and the extension copies its state to clones on purpose: bug or intended? A human decides whether `test.fail` is right | ok | hold |
| counts the blocks a student adds once while a clone of the sprite is alive | SolveAssertionScenarios | B10 | ok | not about this module: it tests the block count of module block-limits (no other test covers B10) | ok | hold: move to the block limits tests |
| restores the costume before every run | SolveAssertionScenarios | S16 | ok | ok | ok | keep |
| reports the assertions of a task that has no green flag script after its time limit | SolveAssertionScenarios | S19 (Q5) | ok: only the manual `PROJECT_RUN_STOP` reaches the check here | ok | ok (`sendRpc` where the variants file uses `requestSubmissionMessage`) | keep |
| reports no assertions when the after-run script never ends | SolveAssertionScenarios | S19 (Q10) | ok | a submission without any test for a check that never finished: known quirk? | ok | hold |
| shows the assertion state as failed until every assertion passes | SolveAssertionScenarios | S21 | ok | ok | ok | keep |
| shows the assertion state as a success when every assertion passes | SolveAssertionScenarios | S21 | ok | ok | ok | keep |
| highlights the assertion block that failed and clears it when the assertion passes | SolveAssertionScenarios | S20 | ok | ok | title promised more than the test checks: renamed to "highlights the assertion block that failed and not the one that passed" | keep |
| restores the sprite when the stop button is pressed after a run | SolveAssertionScenarios | S9 | ok | ok | ok | keep |
| shows the sprite again and in its first rotation style when the stop button is pressed | SolveAssertionScenarios | S16 | ok (visibility) | ok | the rotation style is not checked: renamed to "shows the sprite again when the stop button is pressed after a run that hid it" | keep |
| starts from the second task when it is loaded while assertions are on | EditAssertionScenarios | S15 | ok for the scenario; it would not catch leaf A2, the targets of both fixtures start from the same state | ok | ok | keep |
| keeps assertions off when the task is fetched | EditAssertionScenarios | S18 | ok | ok | ok | keep |
| reports the result of the next run after the stop button was pressed 5 ms after the green flag | was EditAssertionScenarios | S13 | ok | ok | a `/solve` describe in an edit file: moved to SolveAssertionScenarios | keep |
| reports the result of the next run after the stop button was pressed 20 ms after the green flag | was EditAssertionScenarios | S13 | fails: same expectations and same regime as the 5 ms test (the probe gave one result for every stop up to about 25 ms) | - | - | delete |
| reports the result of the next run whenever the stop button is pressed in the first 120 ms after the green flag | was EditAssertionScenarios | S13 (B13) | ok | bug test, `test.fail`; the stale `runningAssertions` is visible in `onProjectStopAll` | moved to SolveAssertionScenarios | keep |

Changes made to the candidate files: the three deleted tests are removed; two titles corrected; the stop tests (5 ms and the sweep) moved from the second describe of `EditAssertionScenarios.spec.tsx` into the describe of `SolveAssertionScenarios.spec.tsx` (one spec per route, one describe), with the delay written out since only 5 ms is left; the comment of the B3 test now names that file. The four held tests are still in their files.

For the record stage and for later agents:
- `bugs.md` still names `EditAssertionScenarios.spec.tsx` for B13: the test is in `SolveAssertionScenarios.spec.tsx` now. Q2 can be closed as intended (see the row above).
- S20: the clearing of a glow when a failing assertion later passes (`BLOCK_GLOW_OFF`) has no test. S15: leaf A2 is not caught by its test.
- Any new test that compares the state with the counts it already showed needs another observable (a submission, the sprite info) or it cannot fail.

## Record (2026-12-03)

Characterization of the module is closed. 21 of 21 scenarios tested, none blocked, none open. 27 tests in five spec files: 23 keep, 4 hold (Q1, Q10, B11, B10; the questions for a human are in `state.json`), 3 deleted in the review. `bugs.md` and the row in `scope.md` were corrected (B13 file, Q2 intended, Q5 and Q10 tests, held marks). The sections "Observations from candidate runs" and "Characterization set status" above are history: the section "Review" is the valid verdict per test. Next is mutation testing: rerun all mutants, since the 13 of 16 were measured before most of these tests existed.
