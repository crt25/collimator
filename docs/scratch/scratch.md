# Scratch

## G-AST converter

Each Scratch block is assigned to one of three categories:

- [Hat Blocks](https://en.scratch-wiki.info/wiki/Hat_Block) - starting blocks reacting to events.
- Statement Blocks - blocks that will be converted to G-AST statement nodes.
- Expression Blocks - blocks that will be converted to G-AST expression nodes.

The conversion process is handled by two main functions :

- `convertBlockTreeToStatement`
- `convertBlockTreeToExpression`

Both functions first branch based on the Scratch block category, such as:

- Motion
- Looks
- Sound
- Event
- Control
- Sensing
- Operator
- Variables (`data`)
- My Blocks (`procedures`)

Then each category is handled by a dedicated converter function. The function name follows the pattern: `convert<category>BlockTreeTo<type>`

For example: 

- `convertMotionBlockTreeToStatement` handles Motion blocks that produce statements.
- `convertSoundBlockTreeToExpression` handles Sound blocks that produce expressions.

Inside these category-specific functions, the **opcode** of each Scratch block is checked against a set of [known values](https://en.scratch-wiki.info/wiki/List_of_Block_Opcodes).

Based on this opcode, the block is then converted to either a statement or an expression.

## The Scratch .sb3 format

Scratch stores its data in a data format called `sb3` and also uses those three letters as a file extension.
The format is a zip file containing resource files such as images and audio data plus a `project.json` file.

[Scratch's Parser GitHub repository](https://github.com/scratchfoundation/scratch-parser) lists a JSON schema for this file [here](https://github.com/scratchfoundation/scratch-parser/blob/master/lib/sb3_definitions.json) and [here](https://github.com/scratchfoundation/scratch-parser/blob/master/lib/sb3_schema.json).

However, the individual inputs to the different blocks are not documented in this JSON schema.
Instead, they may be found in the [respective block definition on the scratch-blocks GitHub repository](https://github.com/scratchfoundation/scratch-blocks/blob/2e3a31e555a611f0c48d7c57074e2e54104c04ce/blocks_vertical/).

## Scratch modifications

This document is intended for developers working on this project and who may need to update or maintain the Scratch integration.

This project modifies Scratch; the scope of the changes and their purpose are described below.

### ClassMosaic embedding (`iframe-rpc`)

To run embedded inside ClassMosaic, the Scratch app implements the [`iframe-rpc` API](../architecture/iframe-rpc.md).
Incoming messages are buffered early (`apps/scratch/src/utilities/iframe-message-buffer.ts`) so none are missed before the app is ready, and the integration itself lives in `apps/scratch/src/hooks/useEmbeddedScratch.ts`.

Besides responding to platform requests (e.g. `loadTask`, `getSubmission`), the app emits app-initiated events back to the platform. In particular, when a solving student opens a task it sends [`postTaskStarted`](../architecture/iframe-rpc.md#task-start-posttaskstarted) — re-emitting it if the task is re-presented in another language — which marks the replay starting point and makes the student visible in the progress view before their first submission. It also reports runs and student interactions via `postSolutionRun` and `postStudentAppActivity`. See the [`iframe-rpc` method list](../architecture/iframe-rpc.md#available-methods) for the full set of events.

### Edit and solve mode

This project extends the Scratch GUI component to additionally accept a `canEditTask` property which, if disabled, deactivates the following built-in Scratch features:

- the button to load extensions is not shown
- the buttons to add new sprites is not shown
- the buttons to load stage sprites is not shown
- the buttons to delete, duplicate or export sprites is not shown
- the rendered stage is made non-interactive using `pointer-events: none`

In the following we will use "Task editing mode" (or "Edit mode") to denote `canEditTask=true` and "Task solve mode" (or "Solve mode") to denote `canEditTask=false`.

Moreover, the new properties `isCostumesTabEnabled` and `isSoundsTabEnabled` allow hiding the costume and sound tabs.

### ClassMosaic config

To store additional information with a scratch project, we add an additional `crt.json` file into the zip archive.

### Block config

To restrict the available blocks, we introduced the block config button rendered at the top left of each button in the [flyout toolbox](https://developers.google.com/blockly/guides/get-started/workspace-anatomy#flyout_toolbox) to the left.
The button shows either a number or the infinity symbol, indicting the number of times this block can be used by a student.

In the task editing mode, clicking this button opens a modal allowing the editor to configure whether the block can be used by students and if so, how many times.

Note that in editing mode, all blocks are shown in the flyout toolbox, even if they are completely disabled.
Otherwise it would be impossible for editors to re-enable blocks.
Moreover, the numbers do not change when blocks are added to the workspace.

In Solve mode, the label shown on the buttons is updated whenever a button is added to a target to keep track of the remaining blocks of that type.
Moreover, when the counter reaches zero, the block is completely disabled.

Blocks which the editor configures to be disallowed (a count of `0`), are never rendered in Solve mode.
However, blocks reaching a remaining count of zero are still shown.

#### Implementation

Because the blocks part of the Scratch GUI is not rendered in React, we need to directly modify the DOM, which leads to unorthodox code in a React project.
Every time the toolbox is updated, we check its contents using CSS selectors and add the buttons whose text value is the number of remaining blocks.
The current number of used blocks is counted by iterating over the Scratch VM's targets (sprites, stage) and the number of allowed blocks is retrieved from the ClassMosaic config.

When pressing any block config button (e.g., to change the maximum number of allowed blocks), we dispatch on the Window object a `ModifyBlockConfigEvent` event containing the opcode of the block whose config we want to modify.
The `BlockConfig` React component listens for this event and, upon being triggered, renders a modal with a form to configure how often the block can be used.

When submitting the form, it directly updates the Scratch VM's config and then dispatches an `UpdateBlockToolboxEvent` event on the Window object. The (modified) Scratch component `Blocks` listens to this event.
Whenever it sees this event, it re-renders the toolbox resulting in updated numbers.

To reduce the number of available blocks of a given type, we add an event listener to listen for workspace changes in the modified `Blocks` component.
This event handler checks whether it is a block create or delete event and if it is, it triggers an update of the respective config button's label.

### Freezing blocks

In order for teachers to provide some initial task blocks that cannot be edited by students, we extend scratch with a block freeze functionality.
There are three possible states: editable (default), appendable and frozen, each applying to an entire stack of blocks.

Whenever a block stack is created in the workspace, we show a small button at the top left, analogous to the block config buttons in the toolbox.
When clicking on the button in Edit mode, it iterates through the different states showing a different symbol for each.
At the same time, the ClassMosaic config is updated to store the new freeze state for the given stack (indexed by the id of the block at the top).

In Solve mode, initial blocks in an appendable or frozen stack are rendered in gray.
For appendable stacks, the respective symbol is shown at the top left of the stack.

The user cannot interact with any of these grayed out blocks.
In the case of frozen stacks, it is also impossible to prepend or append blocks.
In the case of appendable stacks, blocks can be appended at the end of the stack or in between if there are control blocks with a body.

#### Implementation (⚠️ patching npm dependency `scratch-block`)

Because the workspace change updates we use for the block config are not in sync with the DOM elements, we instead rely on a DOM mutation observer for adding and removing the freeze buttons to the workspace stacks.

In addition, we also have a small code snippet in the workspace update listener that removes entries from the ClassMosaic config whenever a block is deleted.

When the blocks are frozen in Edit mode, we need to change the behavior of the npm module `scratch-blocks` to either prevent block prepends and appends ("frozen" state), or only block prepends ("appendable" state).
To avoid forking the entire project, we instead use a tiny patch file modifying the installed dependency.

In particular, we modify the `InsertionMarkerManager` responsible for the insertion markers (i.e. the grayed out area showing where a block will be placed).
Because of how Scratch is implemented, insertions are disabled entirely if we disable the insertion markers under some conditions.

We modify [this](https://github.com/scratchfoundation/scratch-blocks/blob/2e3a31e555a611f0c48d7c57074e2e54104c04ce/core/insertion_marker_manager.js#L476) check and add the following additional checks using a logical and:

- `(!(a.closest.sourceBlock_.svgGroup_.matches(".frozen-block-frozen"))`
to ensure that if stack is frozen, nothing can be added.
- `(!(a.closest.sourceBlock_.svgGroup_.matches(".frozen-block-appendable")) || (a.closest.type === 3 && a.closest.targetConnection === null))`
to ensure we can only append at the end if the stack is appendable.
By reverse-engineering we determined the type `3` to stand for appending and `targetConnection` being the existing connection where a block is inserted.
If there is no existing connection, i.e. the value is null, this means it is an insertion at the end (or within an empty control block slot).

### Locking variables

Teachers can decide what students may do with the variables and lists that come with a task.
There are three possible states:

- free (default): students can do everything with it, as if they had made it themselves.
- shared: students can use it and change its value, but not rename or delete it.
- hidden: students only see its value on the stage. It is not offered in the toolbox or any menu, and blocks using it cannot be copied.

In Edit mode, each variable and list in the toolbox has a button that iterates through the states, analogous to the freeze buttons.
New variables start with the state that was picked last.
The states are stored in the ClassMosaic config (`lockStateByVariableId`, indexed by the id of the variable).

The config is the only place that says what is locked.
Variables made by students have no state in it, so they are free.
Always ask `isVariableActionAllowed` whether something is allowed.

Hidden variables and lists are reset together with the sprites and the stage: when a project is saved after a run, and, if the assertions extension is enabled, when the green flag or the stop button is clicked.
Without the extension they keep their values between runs.
Free and shared ones are never reset, because students are meant to work with them: they keep their values between runs and are saved with them, as is usual in Scratch.
Saving a task or a submission runs the project once to check the assertions. That run does not count: all variables and lists get back the values they had before it.

#### Implementation

The rules are all in `apps/scratch/src/permissions/variable-permissions.ts`.
Because Scratch does not know about them, we override the functions of Scratch that list or change variables:

- `apps/scratch/src/utils/scratch-blocks-overrides.ts`: the toolbox, the dropdowns and context menus of blocks, and copying and cutting blocks.
- `apps/scratch/src/utils/scratch-gui-overrides.tsx`: the boxes on the stage.
- `apps/scratch/src/vm/task-variables.ts`: dragging blocks to another sprite and duplicating sprites.

Dragging blocks to another sprite and duplicating a sprite copy its variables under new ids.
The copies keep the state of the original. When students make them, the new id contains the original one, so that they are recognized when the submission is loaded again with the config of the task.
Saving writes a state for every variable, including the free ones, so only copies made by students are without one.
The id is `StageVarFromLocal_<original id>` on the stage (set by the VM) and `SpriteVarFromLocal_<sprite id><original id>` on a sprite (set by us).

On every Scratch update, check that these overridden internals still exist, as an override of a renamed one fails silently:
`Workspace.getVariablesOfType`, `Workspace.renameVariableById`, `VariableMap.deleteVariableById`, `FieldVariable.showEditor_`,
`FieldVariable.dropdownCreate`, `copy_`, `BlockSvg.showContextMenu_`, `Variables.createVariable`, `Blocks.sensing_of.init`,
`render` of the `Monitor` component, `vm.shareBlocksToTarget` and `vm.duplicateSprite`.

#### Known limits

Students can still move task blocks that use a hidden variable, for example drag its reporter into their own script.
To prevent this, freeze the stacks that use hidden variables (frozen or appendable).

The options of the "(property) of (sprite)" block are not exported by Scratch, so we keep a list of them in `apps/scratch/src/utils/sensing-of-built-in-values.ts`.
A test fails if a Scratch update changes them.
