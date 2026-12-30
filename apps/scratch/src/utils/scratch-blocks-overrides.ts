/* eslint-disable @typescript-eslint/no-explicit-any */
import VM from "@scratch/scratch-vm";
import ScratchBlocks from "scratch-blocks";
import { initializeLockState } from "../blocks/lock-task-variables";
import { isHiddenInSensingOf } from "../permissions/sensing-of-permissions";
import {
  VariableAction,
  isVariableActionAllowed,
} from "../permissions/variable-permissions";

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

/** The sprite picked in the block, undefined if a reporter is plugged in instead. */
const getSensingOfTargetName = (block: any): string | undefined => {
  const menu = block?.getInputTargetBlock("OBJECT");

  return menu?.isShadow() ? menu.getFieldValue("OBJECT") : undefined;
};

/** Whether this is a "(property) of (sprite)" block that reads a hidden variable. */
const readsHiddenVariable = (vm: VM, block: any): boolean =>
  block.type === "sensing_of" &&
  isHiddenInSensingOf(
    vm,
    block.getFieldValue("PROPERTY"),
    getSensingOfTargetName(block),
  );

const overrideVariablePrototypes = (
  scratchBlocks: any,
  vm: VM,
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
    ((toCopy.getDescendants?.(false) ?? []) as any[]).every(
      (block) =>
        isActionAllowedForBlock(
          block,
          VariableAction.Change,
          isActionAllowed,
        ) && !readsHiddenVariable(vm, block),
    );

  // a refused copy must not leave an earlier copy behind, paste would bring it back
  const emptyClipboard = (): void => {
    scratchBlocks.clipboardXml_ = null;
    scratchBlocks.clipboardSource_ = null;
  };

  const originalCopy = scratchBlocks.copy_;
  scratchBlocks.copy_ = function (this: any, toCopy: any): void {
    if (isCopyAllowed(toCopy)) {
      originalCopy.call(this, toCopy);
    } else {
      emptyClipboard();
    }
  };

  // cutting copies and then deletes, without the copy the block would be lost
  document.addEventListener(
    "keydown",
    (event) => {
      // Scratch cuts on the deprecated key code of X. That is the key that makes an "x", or the
      // one where the X is on a US keyboard when it makes another character: Option+X is "≈"
      // on a Mac and Ctrl+X is "ч" on a Cyrillic layout
      const isCut =
        (event.key.toLowerCase() === "x" || event.code === "KeyX") &&
        (event.ctrlKey || event.metaKey || event.altKey);

      if (
        isCut &&
        !scratchBlocks.utils.isTargetInput(event) &&
        scratchBlocks.selected &&
        !isCopyAllowed(scratchBlocks.selected)
      ) {
        event.stopImmediatePropagation();
        emptyClipboard();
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
): void => {
  // undo and redo only bring back states that were already checked
  if (!event.recordUndo || !isReporterChange(event, block)) {
    return;
  }

  if (!readsHiddenVariable(vm, block)) {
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
const overrideSensingOfMenu = (scratchBlocks: any, vm: VM): void => {
  const sensingOfBlock = scratchBlocks.Blocks.sensing_of;
  const originalInit = sensingOfBlock.init;

  if (originalInit.isVariableAware) {
    return;
  }

  sensingOfBlock.init = function (this: any): void {
    originalInit.call(this);

    this.setOnChange((event: unknown) =>
      resetHiddenVariableChoice(scratchBlocks, vm, this, event),
    );

    const propertyField = this.getField("PROPERTY");
    const originalMenuGenerator = propertyField.menuGenerator_;

    propertyField.menuGenerator_ = function (this: any): [string, string][] {
      const menuOptions: [string, string][] = originalMenuGenerator.call(this);
      const targetName = getSensingOfTargetName(this.sourceBlock_);
      const currentValue = this.getValue();

      // a block already reading a task variable cannot be switched away from it
      if (isHiddenInSensingOf(vm, currentValue, targetName)) {
        return [[currentValue, currentValue]];
      }

      return menuOptions.filter(
        ([, value]) => !isHiddenInSensingOf(vm, value, targetName),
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
    overrideVariablePrototypes(scratchBlocks, vm, isActionAllowed);
    overrideVariableCreation(scratchBlocks, vm);
    scratchBlocksWithVariableAccess.add(scratchBlocks);
  }

  overrideSensingOfMenu(scratchBlocks, vm);
};

// A scrollbar without a length, as in the workspace of a tab that is not shown,
// cannot tell a position, so it must not scroll anything.
const originalOnScroll = (ScratchBlocks as any).Scrollbar.prototype.onScroll_;

(ScratchBlocks as any).Scrollbar.prototype.onScroll_ = function (
  this: any,
): void {
  if (this.scrollViewSize_ === 0) {
    return;
  }

  originalOnScroll.call(this);
};
