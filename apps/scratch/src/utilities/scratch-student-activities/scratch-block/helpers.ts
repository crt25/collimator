import { DeletedBlockRecord } from "../../../types/scratch-student-activities/delete";
import { DeletedBlockInfo } from "../../../types/scratch-student-activities/delete/types";
import { WorkspaceChangeEvent } from "../../../types/scratch-workspace";
import type { Block } from "scratch-blocks";

const minStackSize = 2;

const getStackSize = (topBlock: Block): number => {
  let size = 0;
  let current: Block | null = topBlock;

  while (current) {
    size++;
    current = current.getNextBlock();
  }
  return size;
};

export const isBlockPartOfLargeStack = (block: Block): boolean => {
  if (!block) {
    return false;
  }

  let current: Block | null = block;

  while (current?.getParent()) {
    current = current.getParent();
  }

  if (!current) {
    return false;
  }

  const size = getStackSize(current);
  return size >= minStackSize;
};

export const wasPartOfLargeStack = (event: WorkspaceChangeEvent): boolean => {
  return event.oldParentId != null;
};

export const wasPutUnderParent = (
  block: Block,
  event: WorkspaceChangeEvent,
): boolean => {
  const parent = block.getParent();

  // The editor can take a drop back before its event is handled
  return (
    !!parent &&
    !block.isShadow() &&
    parent.id === event.newParentId &&
    parent.getInputWithBlock(block)?.name === event.newInputName
  );
};

export const mapDeletedBlock = (
  xmlElement: Element,
): DeletedBlockRecord | null => {
  // Extract the block ID and type from the XML element
  const id = xmlElement.getAttribute("id");
  const type = xmlElement.getAttribute("type");

  if (!id || !type) {
    throw new Error(
      "Could not find id or type attributes on deleted block XML",
    );
  }

  const blocks = xmlElement.querySelectorAll("block[id][type]");

  // Find all child blocks within the XML element
  const deletedBlocks: DeletedBlockInfo = Array.from(blocks).flatMap(
    (blockElement) => {
      const id = blockElement.getAttribute("id");
      const type = blockElement.getAttribute("type");
      if (!id || !type) {
        return [];
      }
      return [{ id, type }];
    },
  );

  return {
    id,
    type,
    deletedBlocks,
  };
};

export const hasValidBlockContext = (
  event: WorkspaceChangeEvent,
): event is WorkspaceChangeEvent & { blockId: string } => !!event.blockId;
