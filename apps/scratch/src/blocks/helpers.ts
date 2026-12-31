import { WorkspaceChangeEvent } from "../types/scratch-workspace";
import { ScratchCrtConfig } from "../types/scratch-vm-custom";
import { countUsedBlocks } from "./block-config";
import { BlockButtonKind } from "./types";

const logModule = "[Scratch][Block Helpers]";

const svgNamespace = "http://www.w3.org/2000/svg";

const buttonHeight = 20;

const widthByButtonKind: Record<BlockButtonKind, number> = {
  [BlockButtonKind.freeze]: 30,
  [BlockButtonKind.lock]: 30,
  [BlockButtonKind.limit]: 60,
};

export const ignoreEvent = (event: MouseEvent): void => {
  event.stopImmediatePropagation();
  event.preventDefault();
};

export const createBlockButton = (
  kind: BlockButtonKind,
  onClick: (event: MouseEvent) => void,
): { button: SVGGElement; text: SVGTextElement } => {
  const button = document.createElementNS(svgNamespace, "g");

  button.setAttribute("class", kind);
  button.dataset.testid = kind;
  button.setAttribute("transform", "translate(0, -10)");
  button.addEventListener("click", onClick);
  button.addEventListener("mousedown", ignoreEvent);
  button.addEventListener("mouseup", ignoreEvent);

  // create svg rect element with text inside
  const rect = document.createElementNS(svgNamespace, "rect");

  rect.setAttribute("class", "interactive");
  rect.setAttribute("width", widthByButtonKind[kind].toString());
  rect.setAttribute("height", buttonHeight.toString());
  rect.setAttribute("x", "0");
  rect.setAttribute("y", "0");
  rect.setAttribute("rx", "5");
  rect.setAttribute("ry", "5");

  const text = document.createElementNS(svgNamespace, "text");

  text.setAttribute("x", "5");
  text.setAttribute("y", "15");

  button.appendChild(rect);
  button.appendChild(text);

  return { button, text };
};

const pendingRejectionBlockIds = new Set<string>();

// Block created during the current drag gesture
// Used to detect when a block dragged onto another sprite was created in the same gesture
let blockCreatedInCurrentGesture: string | undefined;

// Blocks refused while they were dragged: they stay when they are dropped outside the workspace
const refusedBlockIds = new Set<string>();

// Whether undo or a redraw of the workspace brings the block back, which the limits do not apply to.
// A block is added, newly or by redo, when its creation is on the undo stack and no deletion of it
// waits to be redone. Added blocks and blocks that were refused before are checked.
const isBlockBroughtBack = (
  event: WorkspaceChangeEvent,
  block: ScratchBlocksExtended.Block,
  workspace: ScratchBlocksExtended.Workspace,
): boolean => {
  const { undoStack_, redoStack_ } = workspace as unknown as {
    undoStack_: WorkspaceChangeEvent[];
    redoStack_: WorkspaceChangeEvent[];
  };

  const isAddition =
    undoStack_.some(
      (entry) => entry.type === "create" && entry.blockId === event.blockId,
    ) &&
    !redoStack_.some(
      (entry) => entry.type === "delete" && entry.blockId === event.blockId,
    );

  const holdsRefusedBlock = block
    .getDescendants(false)
    .some((descendant) => refusedBlockIds.has(descendant.id));

  return !isAddition && !holdsRefusedBlock;
};

const shouldPreventBlockCreation = (
  event: WorkspaceChangeEvent,
  vm: VMExtended,
  workspace: ScratchBlocksExtended.Workspace,
): boolean => {
  // when a block is dragged outside the workspace onto a sprite thumbnail, scratch-blocks fires an endDrag event with the serialized block XML
  // the vm uses this event to copy the blocks to the target sprite's workspace
  const isBlockDraggedToSprite =
    event.type === "endDrag" &&
    // see EndBlockDrag in /scratch_blocks/core/scratch_events.js
    event.isOutside &&
    // see BlockDragger.prototype.endBlockDrag in /scratch_blocks/core/block_dragger.js
    event.xml;

  const isBlockCreated = event.type === "create";
  const isEndDrag = event.type === "endDrag" && !event.isOutside;

  // remove the block on endDrag rather than during the flyout drag to prevent weird behaviors
  if (isEndDrag) {
    const blockId = event.blockId ?? "";

    // the drag gesture has ended, forget any blocks created during it
    blockCreatedInCurrentGesture = undefined;

    if (pendingRejectionBlockIds.has(blockId)) {
      pendingRejectionBlockIds.delete(blockId);
      workspace.undo(false);
      return true;
    }

    return false;
  }

  if (!isBlockDraggedToSprite && !isBlockCreated) {
    return false;
  }

  const block = workspace.getBlockById(event.blockId || "");

  if (!block) {
    return false;
  }

  const eventBlockId = event.blockId ?? "";

  if (isBlockCreated && isBlockBroughtBack(event, block, workspace)) {
    // no drag created this block
    blockCreatedInCurrentGesture = undefined;
    return false;
  }

  const excludeStackBlocksInRuntime =
    isBlockDraggedToSprite && blockCreatedInCurrentGesture === eventBlockId;

  if (!wouldExceedLimits(vm, block, excludeStackBlocksInRuntime)) {
    if (isBlockCreated) {
      blockCreatedInCurrentGesture = eventBlockId;
    } else if (isBlockDraggedToSprite) {
      // the drag gesture has ended, forget any blocks created during it
      blockCreatedInCurrentGesture = undefined;
    }

    return false;
  }

  if (isBlockDraggedToSprite) {
    // the drag gesture has ended, forget any blocks created during it
    blockCreatedInCurrentGesture = undefined;
  }

  if (isBlockCreated) {
    // Calling workspace.undo() while a flyout drag gesture is active disposes the block,
    // but the gesture still holds a reference to it and calls moveDuringDrag() on the disposed block
    // This caused the workspace.blockDragSurface_ to be null and throwing on every mouse move
    // To avoid this, we skip the undo when there's an active gesture and store the block id in a set to be removed on the endDrag event
    // by which time the gesture is gone and undo becomes safe.

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hasActiveGesture = !!(workspace as any).currentGesture_;
    if (hasActiveGesture) {
      pendingRejectionBlockIds.add(event.blockId ?? "");
      refusedBlockIds.add(eventBlockId);
    } else {
      // the block is already on the workspace, so we must explicitly undo to remove it
      // see Blockly.onKeyDown_ in scratch-blocks/core/blockly.js
      workspace.undo(false);
    }
  }

  return true;
};

export const findBlockInRuntime = (
  vm: VMExtended,
  blockId: string,
): VMExtended.BlockExtended | undefined => {
  for (const target of vm.runtime.targets) {
    const block = target.blocks._blocks[blockId];
    if (block) {
      return block;
    }
  }

  return undefined;
};

const shouldPreventBlockDeletion = (
  event: WorkspaceChangeEvent,
  vm: VMExtended,
  blockId: string,
): boolean => {
  if (event.type !== "delete") {
    return false;
  }

  const block = findBlockInRuntime(vm, blockId);
  if (!block) {
    return false;
  }

  if (block.isTaskBlock) {
    return true;
  }

  return false;
};

export const shouldPreventBlocksActions = (
  event: WorkspaceChangeEvent,
  props: {
    canEditTask: boolean | undefined;
    vm: VMExtended;
    workspace: ScratchBlocksExtended.Workspace | null;
    blockId: string | undefined;
  },
): boolean => {
  const { canEditTask, vm, workspace, blockId } = props;

  if (canEditTask) {
    return false;
  }

  if (!workspace) {
    return false;
  }

  if (shouldPreventBlockCreation(event, vm, workspace)) {
    return true;
  }

  if (!blockId) {
    return false;
  }

  if (shouldPreventBlockDeletion(event, vm, blockId)) {
    workspace.undo(false);
    return true;
  }

  return false;
};

const getAllowedBlockCount = (
  config: ScratchCrtConfig,
  blockType: string,
  // negative number means unlimited, 0 means not allowed (including not listed in config)
): number | boolean => {
  if (blockType.startsWith("data_")) {
    return config.allowedBlocks.variables ? -1 : 0;
  }

  if (blockType.startsWith("procedures_")) {
    return config.allowedBlocks.customBlocks ? -1 : 0;
  }

  return config.allowedBlocks[blockType] || 0;
};

const countBlocksByType = (
  blocks: ScratchBlocksExtended.Block[],
): Record<string, number> => {
  const counts: Record<string, number> = {};

  for (const block of blocks) {
    counts[block.type] = (counts[block.type] ?? 0) + 1;
  }

  return counts;
};

const countStackBlocksInRuntimeByType = (
  vm: VMExtended,
  blocks: ScratchBlocksExtended.Block[],
): Record<string, number> =>
  countBlocksByType(blocks.filter((block) => findBlockInRuntime(vm, block.id)));

// A shadow block in an input with a stored default value is that value, which the editor puts back on
// its own, as when a reporter leaves. An input just added, as to a custom block, has none stored.
const isDefaultValuePutBack = (block: ScratchBlocksExtended.Block): boolean => {
  const candidate = block as unknown as {
    isShadow: () => boolean;
    outputConnection: {
      targetConnection: { getShadowDom: () => Element | null } | null;
    } | null;
  };

  return (
    candidate.isShadow() &&
    !!candidate.outputConnection?.targetConnection?.getShadowDom()
  );
};

/**
 * Check if adding blocks from the flyout would exceed the limits set in the config.
 * It checks the number of blocks currently used in the workspace and the number of blocks being added, and compares it to the limits set in the config.
 */
export const wouldExceedLimits = (
  vm: VMExtended,
  block: ScratchBlocksExtended.Block,
  excludeStackBlocksInRuntime = false,
): boolean => {
  const config = vm.crtConfig;
  if (!config) {
    console.debug(`${logModule} No config found, not blocking any blocks`);
    return false;
  }

  if (isDefaultValuePutBack(block)) {
    return false;
  }

  // use the vm's block counts rather than workspace.getAllBlocks() because
  // when a create event fires, the block is already on the workspace but the vm hasn't processed it yet
  // using the workspace count would always include the new block, this causes the flyout drags to be blocked
  const usedBlocks = countUsedBlocks(vm);

  const blocksInStack = block.getDescendants(false, true);
  const pastedBlockCounts = countBlocksByType(blocksInStack);

  // record temporary blocks added during flyout-to-sprite drag so we can subtract
  // them from usedBlocks and avoid counting the dragged stack twice
  const stackBlockCountsInRuntime = excludeStackBlocksInRuntime
    ? countStackBlocksInRuntimeByType(vm, blocksInStack)
    : {};

  for (const [blockType, pastedCount] of Object.entries(pastedBlockCounts)) {
    const allowed = getAllowedBlockCount(config, blockType);

    const currentlyUsed =
      (usedBlocks[blockType] ?? 0) -
      (stackBlockCountsInRuntime[blockType] ?? 0);

    const countAfterPaste = currentlyUsed + pastedCount;

    if (allowed === 0) {
      console.debug(
        `${logModule} Block ${blockType} is not allowed, blocking addition of stack`,
      );
      return true;
    }

    // if allowed is a number, the block has a limit, it doesn't for every other type
    const hasLimit = typeof allowed === "number" && allowed >= 0;
    if (hasLimit && countAfterPaste > allowed) {
      console.debug(
        `${logModule} Block limit reached for ${blockType}: ${currentlyUsed} + ${pastedCount} > ${allowed}`,
      );
      return true;
    }
  }

  return false;
};
