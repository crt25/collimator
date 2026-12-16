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
  const isCopyAllowed = (toCopy: any): boolean =>
    ((toCopy.getDescendants?.(false) ?? []) as any[]).every((block) =>
      isActionAllowedForBlock(block, VariableAction.Change, isActionAllowed),
    );

  const originalCopy = scratchBlocks.copy_;
  scratchBlocks.copy_ = function (this: any, toCopy: any): void {
    if (isCopyAllowed(toCopy)) {
      originalCopy.call(this, toCopy);
    }
  };

  // cutting copies and then deletes, without the copy the block would be lost
  document.addEventListener(
    "keydown",
    (event) => {
      const isCut =
        event.key.toLowerCase() === "x" &&
        (event.ctrlKey || event.metaKey || event.altKey);

      if (
        isCut &&
        !scratchBlocks.utils.isTargetInput(event) &&
        scratchBlocks.selected &&
        !isCopyAllowed(scratchBlocks.selected)
      ) {
        event.stopImmediatePropagation();
      }
    },
    { capture: true },
  );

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

const getSensingOfTarget = (vm: VM, block: any): VM.Target | undefined => {
  const menu = block?.getInput("OBJECT")?.connection?.targetBlock();

  if (!menu) {
    // the block is still being built
    return undefined;
  }

  const targetName = menu.isShadow() ? menu.getFieldValue("OBJECT") : "_stage_";

  return targetName === "_stage_"
    ? vm.runtime.getTargetForStage()
    : vm.runtime.getSpriteTargetByName(targetName);
};

const getHiddenNames = (
  targets: VM.Target[],
  isActionAllowed: IsVariableActionAllowed,
): Set<string> =>
  new Set(
    targets
      .flatMap((target) => Object.values(target.variables))
      .filter(
        (variable) =>
          !isActionAllowed(VariableAction.OfferInMenus, variable.id),
      )
      .map((variable) => variable.name),
  );

/** Whether the user plugged a reporter into the sprite slot, or pulled one out. */
const isReporterChange = (event: any, block: any): boolean =>
  event.type === "move" &&
  ((event.newParentId === block.id && event.newInputName === "OBJECT") ||
    (event.oldParentId === block.id && event.oldInputName === "OBJECT"));

/**
 * Scratch resets the property when another sprite is picked, but not when a
 * reporter is plugged in or out. Picking a variable and then doing that would
 * read a hidden one of the same name. Blocks nobody touches stay as they are.
 */
const resetHiddenVariableChoice = (
  scratchBlocks: any,
  vm: VM,
  block: any,
  event: any,
  isActionAllowed: IsVariableActionAllowed,
): void => {
  // undo and redo only bring back states that were already checked
  if (!event.recordUndo || !isReporterChange(event, block)) {
    return;
  }

  const property = block.getFieldValue("PROPERTY");
  const menu = block.getInputTargetBlock("OBJECT");
  const target = menu?.isShadow() ? getSensingOfTarget(vm, block) : undefined;

  // a reporter can name any sprite when the script runs
  const targets = target ? [target] : vm.runtime.targets;

  if (
    builtInSensingOfValues.has(property) ||
    !getHiddenNames(targets, isActionAllowed).has(property)
  ) {
    return;
  }

  const { Events } = scratchBlocks;

  const previousGroup = Events.getGroup();

  event.group ||= scratchBlocks.utils.genUid();
  Events.setGroup(event.group);

  // offered for the stage and for sprites
  block.setFieldValue("volume", "PROPERTY");
  Events.setGroup(previousGroup);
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

    this.setOnChange((event: unknown) =>
      resetHiddenVariableChoice(
        scratchBlocks,
        vm,
        this,
        event,
        isActionAllowed,
      ),
    );

    const propertyField = this.getField("PROPERTY");
    const originalMenuGenerator = propertyField.menuGenerator_;

    propertyField.menuGenerator_ = function (this: any): [string, string][] {
      const menuOptions: [string, string][] = originalMenuGenerator.call(this);
      const target = getSensingOfTarget(vm, this.sourceBlock_);
      const hiddenNames = getHiddenNames(
        target ? [target] : vm.runtime.targets,
        isActionAllowed,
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
