import VM from "@scratch/scratch-vm";
import { VariableLockStates, defaultVariableLockState } from "../blocks/types";

/**
 * What a user can do with a variable or list.
 * Every place that shows or changes one asks isActionAllowedByRules first.
 */
export enum VariableAction {
  SeeOnStage = "see-on-stage",
  OfferInMenus = "offer-in-menus",
  Change = "change",
  Rename = "rename",
  Delete = "delete",
}

export interface VariableRules {
  canEditTask: boolean | undefined;
  /** Ids of the variables and lists that come with the task. */
  lockedVariableIds: ReadonlySet<string> | undefined;
  /** What students may do with each of them, a missing entry means the default state. */
  lockStateByVariableId:
    | Readonly<Record<string, VariableLockStates | undefined>>
    | undefined;
}

export const isActionAllowedByRules = (
  action: VariableAction,
  variableId: string,
  { canEditTask, lockedVariableIds, lockStateByVariableId }: VariableRules,
): boolean => {
  if (canEditTask || !lockedVariableIds?.has(variableId)) {
    return true;
  }

  switch (lockStateByVariableId?.[variableId] ?? defaultVariableLockState) {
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

export const isVariableActionAllowed = (
  vm: VM,
  action: VariableAction,
  variableId: string,
): boolean =>
  isActionAllowedByRules(action, variableId, {
    canEditTask: vm.canEditTask,
    lockedVariableIds: vm.lockedVariableIds,
    lockStateByVariableId: vm.crtConfig?.lockStateByVariableId,
  });
