# Scenario coverage: Assertions

One row per scenario of every mapping. T: tested, a named test would fail for it. P: partly tested. W: only a weak test that cannot fail (unawaited `expect`, always equal values). TODO: no test yet. B: blocked, something was tried and the reason is written down. Nothing may stay TODO or W when a module is called done (see SKILL.md, No shortcuts).

Mapping: [mapping.md](mapping.md)

| # | Scenario | Status | Test or what is missing |
|---|---|---|---|
| S1 | Enabled, task not solved, one run | T | existing: reports the correct numbers of assertions when failing |
| S2 | Enabled, task solved, one run | T | existing: ... when passing |
| S3 | Enabled, two runs in a row | T | existing reset tests; SolveAssertions: reports the same submission when it is requested twice; reports the submission of the solved task after the project was run and stopped. (EditAssertions "keeps reporting the result after the project was stopped" was deleted in the review: the result of the first run stays on screen through the stop, so its last expectations could not fail) |
| S4 | Run with assertions disabled, then enable, then run | T | existing: does not reset to the initial state when running |
| S5 | Disabled after a result | T | existing: can disable assertion mode |
| S6 | Re-enable after disable | T | existing + EditAssertions: toggled several times |
| S7 | Submission after a failing run | T | existing + SolveAssertionVariants: by name |
| S8 | Submission after a passing run | T | existing + SolveAssertionVariants |
| S9 | Stop-all after a run | T | SolveAssertionScenarios: restores the sprite when the stop button is pressed (sprite info shows 100 and 90 again) |
| S10 | Several assertions in one sprite | T | SolveAssertionVariants: counts a passed and a failed assertion |
| S11 | Assertions in several sprites | T | SolveAssertionVariants: adds up the assertions of several sprites |
| S12 | Project without after-run assertion hats | T | SolveAssertionVariants: reports no tests in the submission when the task has no after-run assertions. ("shows no assertion counts ..." was deleted in the review: the counts are absent before the run too and nothing waits for its end, so it could not fail) |
| S13 | Stop during the after-run phase | T | SolveAssertionScenarios (moved there from EditAssertionScenarios in the review, they are /solve tests): the next run gives its result after a stop 5 ms after the green flag (before the phase; the 20 ms twin was deleted as a duplicate); bug test "whenever the stop button is pressed in the first 120 ms" (`test.fail`, bug B13) sweeps the stop over the phase and replaces the fixed 40 and 80 ms tests, which hit the phase only in some runs |
| S14 | Clone of a sprite that asserts | T | SolveAssertionScenarios: counts an assertion once with a clone (bug B11) |
| S15 | Project load while enabled | T | EditAssertionScenarios: starts from the second task when it is loaded while assertions are on |
| S16 | Sprite properties other than x | T | direction, size, costume, visibility restored (SolveAssertionVariants, SolveAssertionScenarios; the visibility test is now named "shows the sprite again when the stop button is pressed after a run that hid it"). The costume test scrolls the stack out from under the toolbox before the drag and checks the block limit label, see mapping "Repair after the filter run". Rotation style cannot be observed: its popover is not clickable in solve and the reset does not run in edit (tried) |
| S17 | Enable twice | T | EditTaskConfig: keeps a correct solution correct when saved again (bug B5) |
| S18 | Temporary enable in getSubmission | T | EditAssertionScenarios: keeps assertions off when the task is fetched |
| S19 | Execution timeout | T | SolveAssertionVariants: task longer than its time limit |
| S20 | Failing block glow | T | SolveAssertionScenarios: highlights the assertion block that failed and not the one that passed (fill colour of the failing block changes, the passing one keeps its colour). Not pinned: the glow being cleared when a failing assertion passes in a later run |
| S21 | Success styling and modal | T | SolveAssertionVariants: modal; SolveAssertionScenarios: failed and success styling |
