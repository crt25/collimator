import VM from "@scratch/scratch-vm";
import { Block, Workspace } from "scratch-blocks";
import {
  isScratchBlock,
  isVisualTopOfStackWithId,
} from "../utilities/scratch-selectors";
import { createBlockButton, findBlockInRuntime, ignoreEvent } from "./helpers";
import { BlockButtonKind, BlockFreezeStates } from "./types";

const isFreezeBlockButton = `g.${BlockButtonKind.freeze}`;

const stateDisplayName: Record<BlockFreezeStates, string> = {
  [BlockFreezeStates.frozen]: "🔒",
  [BlockFreezeStates.appendable]: "+",
  [BlockFreezeStates.editable]: "✍️",
};

const defaultState = BlockFreezeStates.editable;

const allStates = Object.values(BlockFreezeStates);

const getNextState = (currentState?: BlockFreezeStates): BlockFreezeStates =>
  allStates[
    (allStates.indexOf(currentState ?? defaultState) + 1) % allStates.length
  ];

const updateStackFreezeButton = (
  stack: SVGGElement,
  state: BlockFreezeStates | undefined,
  canEditTask?: boolean,
): void => {
  const group = stack.querySelector<SVGGElement>(isFreezeBlockButton);
  const s = state ?? defaultState;

  const showButton =
    canEditTask ||
    // for students, only show the state if it is appendable
    s === BlockFreezeStates.appendable;

  if (!group) {
    return;
  }

  group.setAttribute(
    "class",
    showButton ? BlockButtonKind.freeze : `${BlockButtonKind.freeze} d-none`,
  );

  const text = group.querySelector<SVGTextElement>("text");
  if (text) {
    text.textContent = stateDisplayName[s];
  }
};

export const addFreezeButtonsToStack = (
  vm: VM,
  stack: SVGGElement,
  canEditTask?: boolean,
): void => {
  // ensure the buttons are not already present
  if (stack.querySelector(isFreezeBlockButton)) {
    return;
  }

  const blockId = stack.getAttribute("data-id");

  if (!blockId) {
    return;
  }

  const onFreezeStackClick = (event: MouseEvent): void => {
    ignoreEvent(event);

    if (event.currentTarget instanceof Element) {
      const config = vm.crtConfig;

      if (config) {
        config.freezeStateByBlockId[blockId] = getNextState(
          config.freezeStateByBlockId[blockId],
        );

        updateStackFreezeButton(
          stack,
          config.freezeStateByBlockId[blockId],
          canEditTask,
        );
      }
    }
  };

  const { button } = createBlockButton(
    BlockButtonKind.freeze,
    canEditTask ? onFreezeStackClick : ignoreEvent,
  );

  stack.appendChild(button);

  updateStackFreezeButton(
    stack,
    vm.crtConfig?.freezeStateByBlockId[blockId],
    canEditTask,
  );
};

export const removeFreezeButtons = (vm: VM, stack: SVGGElement): void => {
  const blockId = stack.getAttribute("data-id");
  const config = vm.crtConfig;
  if (!blockId || !config) {
    return;
  }

  delete config.freezeStateByBlockId[blockId];
  stack.querySelector(isFreezeBlockButton)?.remove();
};

// the type definitions of the block editor do not describe the connections of a block
type BlockWithOutput = Block & {
  outputConnection: { isConnected: () => boolean } | null;
};

/**
 * Whether a block of a frozen or an appendable stack is one of its task blocks.
 * A block in a value slot goes by the block that holds the slot: students cannot put anything
 * into a slot of a task block of such a stack, and some value blocks, such as the reporter of a
 * variable, get a new id at every load, so that their own flag says nothing.
 */
const isTaskBlockOfLockedStack = (vm: VM, block: Block | null): boolean => {
  let holder = block;

  while ((holder as BlockWithOutput | null)?.outputConnection?.isConnected()) {
    holder = holder?.getParent() ?? null;
  }

  return holder !== null && !!findBlockInRuntime(vm, holder.id)?.isTaskBlock;
};

export const freezeTaskBlocks = (
  vm: VM,
  workspace: Workspace,
  container: HTMLElement,
): void => {
  const stateByBlockId = Object.entries(
    // by default a stack is editable, i.e. does not have an entry
    vm.crtConfig?.freezeStateByBlockId ?? {},
  ).filter(([_, state]) => state !== BlockFreezeStates.editable);

  for (const [taskBlockId, freezeState] of stateByBlockId) {
    const stack = container.querySelector<SVGGElement>(
      isVisualTopOfStackWithId(taskBlockId),
    );

    // add the frozen class to all task blocks in the stack
    if (stack) {
      [stack, ...stack.querySelectorAll(isScratchBlock)]
        .filter((element) =>
          isTaskBlockOfLockedStack(
            vm,
            workspace.getBlockById(element.getAttribute("data-id") ?? ""),
          ),
        )
        .forEach((element) =>
          element.classList.add(`frozen-block-${freezeState}`),
        );
    }

    workspace
      .getBlockById(taskBlockId)
      ?.getDescendants(false)
      .filter((block) => isTaskBlockOfLockedStack(vm, block))
      .forEach((block) => {
        block.setDeletable(false);
        block.setEditable(false);
      });
  }
};
