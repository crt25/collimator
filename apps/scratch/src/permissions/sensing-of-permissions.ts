import VM from "@scratch/scratch-vm";
import { builtInSensingOfValues } from "../utils/sensing-of-built-in-values";
import {
  VariableAction,
  isVariableActionAllowed,
} from "./variable-permissions";

const findTarget = (vm: VM, targetName: string): VM.Target | undefined =>
  targetName === "_stage_"
    ? vm.runtime.getTargetForStage()
    : vm.runtime.getSpriteTargetByName(targetName);

/**
 * The "(property) of (sprite)" block refers to variables by name, not by id.
 * @param targetName The picked sprite, or undefined if a reporter is plugged in,
 * which can name any sprite when the script runs.
 */
export const isHiddenInSensingOf = (
  vm: VM,
  property: string,
  targetName: string | undefined,
): boolean => {
  if (builtInSensingOfValues.has(property)) {
    return false;
  }

  const target =
    targetName === undefined ? undefined : findTarget(vm, targetName);

  return (target ? [target] : vm.runtime.targets)
    .flatMap((candidate) => Object.values(candidate.variables))
    .some(
      ({ id, name }) =>
        name === property &&
        !isVariableActionAllowed(vm, VariableAction.OfferInMenus, id),
    );
};
