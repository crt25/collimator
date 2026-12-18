import VM from "@scratch/scratch-vm";
import { isHiddenInSensingOf } from "../permissions/sensing-of-permissions";
import {
  VariableAction,
  getLockState,
  isVariableActionAllowed,
} from "../permissions/variable-permissions";

export const getAllVariables = (vm: VM): { id: string; name: string }[] =>
  vm.runtime.targets.flatMap((target) => Object.values(target.variables));

// the typings only accept one specific variable type per call
type VariableReceiver = VM.Target & {
  lookupVariableByNameAndType(name: string, type: string): unknown;
  createVariable(id: string, name: string, type: string): void;
};

type SharedBlock = Parameters<VM["shareBlocksToTarget"]>[0][number];

type DuplicableSprite = VM.Target & { duplicate(): Promise<VM.Target> };

// the VM gives the copy of a sprite variable on the stage this prefix, followed by the original id
const stageCopyPrefix = "StageVarFromLocal_";
// ours for copies on a sprite, followed by the sprite's id (always 20 characters) and the original id
const spriteCopyPrefix = "SpriteVarFromLocal_";
const copiedVariableId = new RegExp(
  `^(?:${stageCopyPrefix}|${spriteCopyPrefix}.{20})(.+)$`,
);

/** The closest variable with a lock state that this one is a copy of. */
const findOriginalId = (vm: VM, variableId: string): string | undefined => {
  const originalId = copiedVariableId.exec(variableId)?.[1];

  // a copy can be copied again
  return !originalId || getLockState(vm, originalId)
    ? originalId
    : findOriginalId(vm, originalId);
};

const copyLockState = (vm: VM, copyId: string, originalId: string): void => {
  const lockState = getLockState(vm, originalId);

  if (vm.crtConfig && lockState) {
    vm.crtConfig.lockStateByVariableId = {
      ...vm.crtConfig.lockStateByVariableId,
      [copyId]: lockState,
    };
  }
};

/**
 * A submission can contain copies of task variables, but it is loaded with the config
 * of the task, which has no lock states for them. The variables of the task itself
 * all have one, see getCrtConfigToSave.
 */
const restoreLockStatesOfCopiesOnLoad = (vm: VM): void => {
  vm.runtime.on("PROJECT_LOADED", () => {
    for (const { id } of getAllVariables(vm)) {
      const originalId = getLockState(vm, id)
        ? undefined
        : findOriginalId(vm, id);

      if (originalId) {
        copyLockState(vm, id, originalId);
      }
    }
  });
};

/** Whether this is a "(property) of (sprite)" block that reads a hidden variable. */
const readsHiddenVariable = (
  vm: VM,
  block: SharedBlock,
  blocks: SharedBlock[],
): boolean => {
  if (block.opcode !== "sensing_of") {
    return false;
  }

  const pluggedInId = block.inputs.OBJECT?.block;
  const menu = blocks.find(({ id }) => id === pluggedInId);

  // a reporter that is plugged in has no such field
  return isHiddenInSensingOf(
    vm,
    block.fields.PROPERTY.value,
    menu?.shadow ? menu.fields.OBJECT?.value : undefined,
  );
};

const copyLockStatesToVariableCopies = (
  vm: VM,
  variables: { id: string; name: string; type: string }[],
  target: VariableReceiver,
): void => {
  for (const { id, name, type } of variables) {
    if (target.isStage) {
      const copyId = `${stageCopyPrefix}${id}`;

      if (!target.variables[copyId]) {
        copyLockState(vm, copyId, id);
      }
    } else if (!target.lookupVariableByNameAndType(name, type)) {
      const copyId = `${spriteCopyPrefix}${target.id}${id}`;

      target.createVariable(copyId, name, type);
      copyLockState(vm, copyId, id);
    }
  }
};

/**
 * Dragging a script to another sprite or the stage copies the sprite's local variables
 * under new ids. The copies of task variables must keep the lock state of the original,
 * and students cannot copy blocks that use a hidden variable at all.
 */
const keepLockStateWhenSharingBlocks = (vm: VM): void => {
  const originalShareBlocksToTarget = vm.shareBlocksToTarget.bind(vm);

  vm.shareBlocksToTarget = async (
    blocks,
    targetId,
    optFromTargetId,
  ): Promise<void> => {
    const sharedVariableIds = new Set(
      blocks
        .flatMap((block) => Object.values(block.fields ?? {}))
        .map((field) => field.id),
    );

    for (const variableId of sharedVariableIds) {
      if (
        variableId &&
        !isVariableActionAllowed(vm, VariableAction.Change, variableId)
      ) {
        return;
      }
    }

    if (blocks.some((block) => readsHiddenVariable(vm, block, blocks))) {
      return;
    }

    const target = vm.runtime.getTargetById(targetId) as
      | VariableReceiver
      | undefined;

    const fromTarget = optFromTargetId
      ? vm.runtime.getTargetById(optFromTargetId)
      : undefined;

    const sharedTaskVariables =
      fromTarget && !fromTarget.isStage
        ? Object.values(fromTarget.variables).filter(
            ({ id }) => sharedVariableIds.has(id) && getLockState(vm, id),
          )
        : [];

    if (target) {
      copyLockStatesToVariableCopies(vm, sharedTaskVariables, target);
    }

    await originalShareBlocksToTarget(blocks, targetId, optFromTargetId);
  };
};

/**
 * Duplicating a sprite copies its local variables under random new ids.
 */
const keepLockStateWhenDuplicatingSprites = (vm: VM): void => {
  const originalDuplicateSprite = vm.duplicateSprite.bind(vm);

  vm.duplicateSprite = async (targetId): Promise<void> => {
    const sprite = vm.runtime.getTargetById(targetId) as
      | DuplicableSprite
      | undefined;

    if (!sprite) {
      return originalDuplicateSprite(targetId);
    }

    const originalDuplicate = sprite.duplicate;

    // the VM opens the duplicate right away, so the lock states have to be there before that
    sprite.duplicate = async (): Promise<VM.Target> => {
      const duplicate = await originalDuplicate.call(sprite);

      for (const copy of Object.values(duplicate.variables)) {
        const original = Object.values(sprite.variables).find(
          ({ name, type }) => name === copy.name && type === copy.type,
        );

        if (original) {
          copyLockState(vm, copy.id, original.id);
        }
      }

      return duplicate;
    };

    try {
      await originalDuplicateSprite(targetId);
    } finally {
      sprite.duplicate = originalDuplicate;
    }
  };
};

export const patchTaskVariables = (vm: VM): void => {
  vm.isVariableReadOnly = (variableId: string): boolean =>
    !isVariableActionAllowed(vm, VariableAction.Change, variableId);

  restoreLockStatesOfCopiesOnLoad(vm);
  keepLockStateWhenSharingBlocks(vm);
  keepLockStateWhenDuplicatingSprites(vm);
};
