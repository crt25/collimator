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

export const getLockState = (
  vm: VM,
  variableId: string,
): VariableLockStates | undefined =>
  vm.crtConfig?.lockStateByVariableId[variableId];

export const isVariableActionAllowed = (
  vm: VM,
  action: VariableAction,
  variableId: string,
): boolean => {
  if (vm.canEditTask) {
    return true;
  }

  switch (getLockState(vm, variableId) ?? defaultVariableLockState) {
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
