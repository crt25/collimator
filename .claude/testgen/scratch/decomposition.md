# Decomposition of the scratch app

Built from the signals of `apps/scratch/src` and a first read of the code. It is a proposal for the user to correct, not a result.

| # | Module | Source (main parts) | Surfaces | Existing tests | Notes |
|---|---|---|---|---|---|
| 1 | Assertions | `extensions/assertions`, `hooks/useAssertions*`, `components/assertions-state`, `AssertionsModal`, `vm/target-state` | assertion-state test ids, modal, `getSubmission` | `Edit.spec`, `Solve.spec` (few) | pilot, in progress |
| 2 | Block limits and config | `blocks/block-config.ts`, `components/block-config`, limit counting in `containers/.../Blocks.tsx`, `blocks/helpers.ts` | block config buttons and form, toolbox labels | `Solve.spec` (many), `Edit.spec` | 86 uncovered lines sit in `Blocks.tsx` |
| 3 | Block freezing | `blocks/freeze-task-blocks.ts`, freeze handling in `Blocks.tsx` | freeze button, stack states | `Solve.spec` (many) | small state machine |
| 4 | Embedded RPC and submission | `hooks/useEmbeddedScratch.ts`, `utilities/iframe-message-buffer`, `pages/*` | `postMessage` methods: `loadTask`, `getSubmission`, `setLocale`, `getHeight` | all specs | highest churn among logic files, 45 uncovered lines |
| 5 | Task load and save | `vm/load-crt-project.ts`, `vm/save-crt-project.ts`, `vm/index.ts` | `loadTask`, export in edit mode | `Edit.spec`, `Solve.spec` (invalid tasks) | fixtures needed for broken files |
| 6 | Modes and task config | `components/TaskConfig.tsx`, `CrtHoc.tsx`, `pages/*`, `canEditTask` handling in the GUI components | `/edit`, `/solve`, `/show`, task config form | `Show*.spec`, `Edit.spec` | |
| 7 | Student activity tracking | `utilities/scratch-student-activities/*` (31 files) | `postStudentAppActivity` messages | `Solve.spec` (a few) | lowest covered share among the logic files, 73 percent |
| 8 | Target pane and sprites | `containers/.../TargetPane.tsx`, `SpriteSelector`, `SpriteList` | sprite list, drag a block onto a sprite | `Solve.spec` (one) | 29 percent covered, 74 uncovered lines |
| 9 | Toolbox generation | `blocks/make-toolbox-xml.ts`, `blocks/xml/*` | flyout contents per mode | a few | |

Out of scope unless the user adds them: `types/`, `content/` (translations), the `scratch-editor` submodule, `errors/` and `exceptions/` (covered through the modules that raise them).
