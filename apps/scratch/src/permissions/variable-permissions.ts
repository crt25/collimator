import VM from "@scratch/scratch-vm";
import { VariableLockStates, defaultVariableLockState } from "../blocks/types";

/**
 * What a user can do with a variable or list.
 * Every place that shows or changes one asks isVariableActionAllowed first.
 */
export enum VariableAction {
  SeeOnStage = "see-on-stage",
  OfferInMenus = "offer-in-menus",
  Change = "change",
  Rename = "rename",
  Delete = "delete",
}

/**
 * Only the variables and lists that come with the task can be locked. A missing
 * lock state means the default one. Without any states we cannot tell, so those
 * variables are all hidden.
 */
export const isVariableActionAllowed = (
  vm: VM,
  action: VariableAction,
  variableId: string,
): boolean => {
  if (vm.canEditTask || !vm.lockableVariableIds?.has(variableId)) {
    return true;
  }

  const lockStateByVariableId = vm.crtConfig?.lockStateByVariableId;
  const lockState = lockStateByVariableId
    ? (lockStateByVariableId[variableId] ?? defaultVariableLockState)
    : VariableLockStates.hidden;

  switch (lockState) {
    case VariableLockStates.free:
      return true;

    case VariableLockStates.shared:
      return (
        action !== VariableAction.Rename && action !== VariableAction.Delete
      );

    default:
      return action === VariableAction.SeeOnStage;
  }
};
