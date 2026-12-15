import VM from "@scratch/scratch-vm";
import {
  VariableAction,
  isVariableActionAllowed,
} from "../permissions/variable-permissions";

export const getAllVariables = (vm: VM): { id: string; name: string }[] =>
  vm.runtime.targets.flatMap((target) => Object.values(target.variables));

// the typings only accept one specific variable type per call
type VariableReceiver = VM.Target & {
  lookupVariableByNameAndType(name: string, type: string): unknown;
  createVariable(id: string, name: string, type: string): void;
};

// the VM gives the copy of a sprite variable on the stage this prefix, followed by the original id
const stageCopyPrefix = "StageVarFromLocal_";
// ours for copies on a sprite, followed by the sprite's id (always 20 characters) and the original id
const spriteCopyPrefix = "SpriteVarFromLocal_";
const copiedVariableId = new RegExp(
  `^(?:${stageCopyPrefix}|${spriteCopyPrefix}.{20})(.+)$`,
);

const findOriginalId = (vm: VM, variableId: string): string | undefined => {
  const originalId = copiedVariableId.exec(variableId)?.[1];

  // a copy can be copied again
  return !originalId || vm.lockedVariableIds?.has(originalId)
    ? originalId
    : findOriginalId(vm, originalId);
};

const lockCopy = (vm: VM, copyId: string, originalId: string): void => {
  vm.lockedVariableIds?.add(copyId);

  if (vm.crtConfig) {
    vm.crtConfig.lockStateByVariableId = {
      ...vm.crtConfig.lockStateByVariableId,
      [copyId]: vm.crtConfig.lockStateByVariableId[originalId],
    };
  }
};

/**
 * Records which variables came with the task, in the same way task blocks are marked.
 */
const lockTaskVariablesOnLoad = (vm: VM): void => {
  vm.runtime.on("PROJECT_LOADED", () => {
    const variableIds = getAllVariables(vm).map((variable) => variable.id);

    vm.lockedVariableIds = new Set(vm.taskVariableIds ?? variableIds);

    // a submission can contain copies of task variables
    for (const variableId of variableIds) {
      const originalId = findOriginalId(vm, variableId);

      if (originalId && !vm.lockedVariableIds.has(variableId)) {
        lockCopy(vm, variableId, originalId);
      }
    }
  });
};

/**
 * Dragging a script to another sprite or the stage copies the sprite's local variables
 * under new ids. The copies of task variables must keep the lock state of the original.
 */
const lockCopiedTaskVariables = (vm: VM): void => {
  const originalShareBlocksToTarget = vm.shareBlocksToTarget.bind(vm);

  vm.shareBlocksToTarget = async (
    blocks,
    targetId,
    optFromTargetId,
  ): Promise<void> => {
    const target = vm.runtime.getTargetById(targetId) as
      | VariableReceiver
      | undefined;

    const fromTarget = optFromTargetId
      ? vm.runtime.getTargetById(optFromTargetId)
      : undefined;

    const sharedVariableIds = new Set(
      blocks
        .flatMap((block) => Object.values(block.fields ?? {}))
        .map((field) => field.id),
    );

    const sharedTaskVariables =
      fromTarget && !fromTarget.isStage
        ? Object.values(fromTarget.variables).filter(
            ({ id }) =>
              sharedVariableIds.has(id) && vm.lockedVariableIds?.has(id),
          )
        : [];

    for (const { id, name, type } of sharedTaskVariables) {
      if (target?.isStage) {
        const copyId = `${stageCopyPrefix}${id}`;

        if (!target.variables[copyId]) {
          lockCopy(vm, copyId, id);
        }
      } else if (target && !target.lookupVariableByNameAndType(name, type)) {
        const copyId = `${spriteCopyPrefix}${target.id}${id}`;

        target.createVariable(copyId, name, type);
        lockCopy(vm, copyId, id);
      }
    }

    await originalShareBlocksToTarget(blocks, targetId, optFromTargetId);
  };
};

export const patchTaskVariables = (vm: VM): void => {
  vm.isVariableReadOnly = (variableId: string): boolean =>
    !isVariableActionAllowed(vm, VariableAction.Change, variableId);

  lockTaskVariablesOnLoad(vm);
  lockCopiedTaskVariables(vm);
};
