/* eslint-disable @typescript-eslint/no-explicit-any */
import VM from "@scratch/scratch-vm";
import ScratchBlocks from "scratch-blocks";
import { initializeLockState } from "../blocks/lock-task-variables";
import {
  VariableAction,
  isVariableActionAllowed,
} from "../permissions/variable-permissions";
import { builtInSensingOfValues } from "./sensing-of-built-in-values";

interface OverrideOptions {
  canEditTask: boolean;
}

type OriginalDuplicateOptionType = ReturnType<
  typeof ScratchBlocks.ContextMenu.blockDuplicateOption
>;

export const overrideBlockDuplicateOption = (
  options: OverrideOptions,
): void => {
  const { canEditTask } = options;

  const originalDuplicateOption =
    ScratchBlocks.ContextMenu.blockDuplicateOption;

  ScratchBlocks.ContextMenu.blockDuplicateOption = function (
    block: ScratchBlocks.Block,
    event: Event,
  ): OriginalDuplicateOptionType {
    const option: OriginalDuplicateOptionType = originalDuplicateOption.call(
      ScratchBlocks.ContextMenu,
      block,
      event,
    );

    if (!canEditTask) {
      option.enabled = false;
    }

    return option;
  };
};

// scratch-blocks has no typings for most of what the variable overrides touch
type IsVariableActionAllowed = (
  action: VariableAction,
  variableId: string,
) => boolean;

const isActionAllowedForBlock = (
  block: any,
  action: VariableAction,
  isActionAllowed: IsVariableActionAllowed,
): boolean =>
  (block.getVarModels?.() ?? []).every((variable: any) =>
    isActionAllowed(action, variable.getId()),
  );

const overrideVariablePrototypes = (
  scratchBlocks: any,
  isActionAllowed: IsVariableActionAllowed,
): void => {
  const { Workspace, VariableMap, FieldVariable, BlockSvg } = scratchBlocks;

  // the palette, the block dropdowns and the right-click menus all list from here
  const originalGetVariablesOfType = Workspace.prototype.getVariablesOfType;
  Workspace.prototype.getVariablesOfType = function (
    this: any,
    variableType: string,
  ): unknown[] {
    return originalGetVariablesOfType
      .call(this, variableType)
      .filter((variable: any) =>
        isActionAllowed(VariableAction.OfferInMenus, variable.getId()),
      );
  };

  const originalDeleteVariableById = VariableMap.prototype.deleteVariableById;
  VariableMap.prototype.deleteVariableById = function (
    this: any,
    variableId: string,
  ): void {
    if (isActionAllowed(VariableAction.Delete, variableId)) {
      originalDeleteVariableById.call(this, variableId);
    }
  };

  const originalRenameVariableById = Workspace.prototype.renameVariableById;
  Workspace.prototype.renameVariableById = function (
    this: any,
    variableId: string,
    newName: string,
  ): void {
    if (isActionAllowed(VariableAction.Rename, variableId)) {
      originalRenameVariableById.call(this, variableId, newName);
    }
  };

  const originalShowEditor = FieldVariable.prototype.showEditor_;
  FieldVariable.prototype.showEditor_ = function (
    this: any,
    ...editorArguments: unknown[]
  ): void {
    const variable = this.getVariable?.();
    const isFieldEditable =
      !variable || isActionAllowed(VariableAction.Change, variable.getId());

    if (isFieldEditable) {
      originalShowEditor.apply(this, editorArguments);
    }
  };

  const originalDropdownCreate = FieldVariable.dropdownCreate;
  FieldVariable.dropdownCreate = function (this: any): [string, string][] {
    const options: [string, string][] = originalDropdownCreate.call(this);
    const variableId = this.getVariable?.()?.getId();

    if (!variableId) {
      return options;
    }

    return options.filter(([, value]) => {
      switch (value) {
        case scratchBlocks.RENAME_VARIABLE_ID:
          return isActionAllowed(VariableAction.Rename, variableId);
        case scratchBlocks.DELETE_VARIABLE_ID:
          return isActionAllowed(VariableAction.Delete, variableId);
        default:
          return true;
      }
    });
  };

  // copying a block would let students use its hidden variables in their own scripts
  const originalCopy = scratchBlocks.copy_;
  scratchBlocks.copy_ = function (this: any, toCopy: any): void {
    const copiedBlocks: any[] = toCopy.getDescendants?.(false) ?? [];

    if (
      copiedBlocks.every((block) =>
        isActionAllowedForBlock(block, VariableAction.Change, isActionAllowed),
      )
    ) {
      originalCopy.call(this, toCopy);
    }
  };

  // drops the entries of a task variable's block that students may not use: in the
  // workspace they switch to another variable, in the palette they rename and delete it
  const originalShowContextMenu = BlockSvg.prototype.showContextMenu_;
  BlockSvg.prototype.showContextMenu_ = function (
    this: any,
    event: Event,
  ): void {
    const actionsInMenu = this.isInFlyout
      ? [VariableAction.Rename, VariableAction.Delete]
      : [VariableAction.Change];

    if (
      actionsInMenu.every((action) =>
        isActionAllowedForBlock(this, action, isActionAllowed),
      )
    ) {
      originalShowContextMenu.call(this, event);
      return;
    }

    const originalCustomContextMenu = this.customContextMenu;
    this.customContextMenu = undefined;

    try {
      originalShowContextMenu.call(this, event);
    } finally {
      this.customContextMenu = originalCustomContextMenu;
    }
  };
};

const overrideVariableCreation = (scratchBlocks: any, vm: VM): void => {
  const { Variables, BROADCAST_MESSAGE_VARIABLE_TYPE } = scratchBlocks;

  const originalCreateVariable = Variables.createVariable;
  Variables.createVariable = function (
    this: any,
    workspace: unknown,
    onCreated?: (variableId: string | null) => void,
    variableType?: string,
  ): void {
    const initializeAndNotify = (variableId: string | null): void => {
      // there is no id when the teacher cancels
      if (variableId && variableType !== BROADCAST_MESSAGE_VARIABLE_TYPE) {
        initializeLockState(vm, variableId);
      }

      onCreated?.(variableId);
    };

    originalCreateVariable.call(
      this,
      workspace,
      initializeAndNotify,
      variableType,
    );
  };
};

/**
 * The "(property) of (sprite)" block builds its menu from variable names in the VM.
 */
const overrideSensingOfMenu = (
  scratchBlocks: any,
  vm: VM,
  isActionAllowed: IsVariableActionAllowed,
): void => {
  const sensingOfBlock = scratchBlocks.Blocks.sensing_of;
  const originalInit = sensingOfBlock.init;

  if (originalInit.isVariableAware) {
    return;
  }

  sensingOfBlock.init = function (this: any): void {
    originalInit.call(this);

    const propertyField = this.getField("PROPERTY");
    const originalMenuGenerator = propertyField.menuGenerator_;

    propertyField.menuGenerator_ = function (this: any): [string, string][] {
      const menuOptions: [string, string][] = originalMenuGenerator.call(this);
      const allVariables = vm.runtime.targets.flatMap((target) =>
        Object.values(target.variables),
      );
      const offeredNames = new Set(
        allVariables
          .filter((variable) =>
            isActionAllowed(VariableAction.OfferInMenus, variable.id),
          )
          .map((variable) => variable.name),
      );
      const hiddenNames = new Set(
        allVariables
          .filter((variable) => !offeredNames.has(variable.name))
          .map((variable) => variable.name),
      );
      const currentValue = this.getValue();

      // a block already reading a task variable cannot be switched away from it
      if (
        hiddenNames.has(currentValue) &&
        !builtInSensingOfValues.has(currentValue)
      ) {
        return [[currentValue, currentValue]];
      }

      return menuOptions.filter(
        ([, value]) =>
          builtInSensingOfValues.has(value) || !hiddenNames.has(value),
      );
    };
  };
  sensingOfBlock.init.isVariableAware = true;
};

const scratchBlocksWithVariableAccess = new WeakSet<object>();

/**
 * Applies the variable permissions to the block editor.
 * Call it after every VMScratchBlocks call, which redefines the sensing blocks.
 */
export const overrideVariableAccess = (
  scratchBlocksModule: unknown,
  vm: VM,
): void => {
  const scratchBlocks = scratchBlocksModule as any;
  const isActionAllowed: IsVariableActionAllowed = (action, variableId) =>
    isVariableActionAllowed(vm, action, variableId);

  if (!scratchBlocksWithVariableAccess.has(scratchBlocks)) {
    overrideVariablePrototypes(scratchBlocks, isActionAllowed);
    overrideVariableCreation(scratchBlocks, vm);
    scratchBlocksWithVariableAccess.add(scratchBlocks);
  }

  overrideSensingOfMenu(scratchBlocks, vm, isActionAllowed);
};
