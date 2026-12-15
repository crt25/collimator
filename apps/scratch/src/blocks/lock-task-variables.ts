/* eslint-disable @typescript-eslint/no-explicit-any */
import VM from "@scratch/scratch-vm";
import { isBlockInFlyoutCanvas } from "../utilities/scratch-selectors";
import { ScratchCrtConfig } from "../types/scratch-vm-custom";
import { createBlockButton, ignoreEvent } from "./helpers";
import {
  BlockButtonKind,
  VariableLockStates,
  defaultVariableLockState,
} from "./types";

const stateDisplayName: Record<VariableLockStates, string> = {
  [VariableLockStates.hidden]: "🔒",
  [VariableLockStates.shared]: "🔓",
  [VariableLockStates.free]: "✍️",
};

const allStates = Object.values(VariableLockStates);

const getNextState = (currentState?: VariableLockStates): VariableLockStates =>
  allStates[
    (allStates.indexOf(currentState ?? defaultVariableLockState) + 1) %
      allStates.length
  ];

const variableFieldByReporterType: Record<string, string> = {
  data_variable: "VARIABLE",
  data_listcontents: "LIST",
};

const getVariableId = (
  flyoutWorkspace: any,
  reporter: SVGGElement,
): string | undefined => {
  const block = flyoutWorkspace.getBlockById(reporter.getAttribute("data-id"));
  const fieldName = variableFieldByReporterType[block?.type];

  return fieldName ? block.getFieldValue(fieldName) : undefined;
};

const setLockState = (
  config: ScratchCrtConfig,
  variableId: string,
  state: VariableLockStates,
): void => {
  config.lockStateByVariableId = {
    ...config.lockStateByVariableId,
    [variableId]: state,
  };
};

/**
 * Gives a variable or list that the teacher just made the lock state they picked last.
 */
export const initializeLockState = (vm: VM, variableId: string): void => {
  const config = vm.crtConfig;

  if (vm.canEditTask && config?.newVariableLockState) {
    setLockState(config, variableId, config.newVariableLockState);
  }
};

const addLockButtonToVariable = (
  vm: VM,
  reporter: SVGGElement,
  variableId: string,
): void => {
  const onLockVariableClick = (event: MouseEvent): void => {
    ignoreEvent(event);

    const config = vm.crtConfig;

    if (config) {
      const state = getNextState(config.lockStateByVariableId[variableId]);

      setLockState(config, variableId, state);
      config.newVariableLockState = state;

      showState();
    }
  };

  const { button, text } = createBlockButton(
    BlockButtonKind.lock,
    onLockVariableClick,
  );

  const showState = (): void => {
    text.textContent =
      stateDisplayName[
        vm.crtConfig?.lockStateByVariableId[variableId] ??
          defaultVariableLockState
      ];
  };

  reporter.appendChild(button);

  showState();
};

/**
 * Lets the teacher choose, in the palette, what students may do with each variable and list.
 */
export const addLockButtonsToVariables = (
  vm: VM,
  flyoutWorkspace: any,
  container: HTMLElement,
): void => {
  container
    .querySelectorAll<SVGGElement>(isBlockInFlyoutCanvas)
    .forEach((reporter) => {
      if (reporter.querySelector(`g.${BlockButtonKind.lock}`)) {
        return;
      }

      const variableId = getVariableId(flyoutWorkspace, reporter);

      if (variableId) {
        addLockButtonToVariable(vm, reporter, variableId);
      }
    });
};
