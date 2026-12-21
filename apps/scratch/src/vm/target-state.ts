import VM from "@scratch/scratch-vm";
import { VariableLockStates } from "../blocks/types";
import { getLockState } from "../permissions/variable-permissions";

/**
 * https://github.com/scratchfoundation/scratch-vm/blob/766c767c7a2f3da432480ade515de0a9f98804ba/src/serialization/sb3.js#L470-L500
 */
export interface RememberedTargetState {
  currentCostume: number;
  volume: number;
  customState: Partial<VM.CustomState>;
  variableValues: {
    [variableId: string]: VM.Target["variables"][string]["value"];
  };
}

export interface RememberedStageState extends RememberedTargetState {
  tempo: number;
  videoTransparency: number;
}

export interface RememberedSpriteState extends RememberedTargetState {
  name: string;
  x: number;
  y: number;
  size: number;
  direction: number;
  visible: boolean;
  draggable: boolean;
  rotationStyle: VM.RotationStyle;
  layerOrder: number;
}

const cloneCustomState = (
  customState: Partial<VM.CustomState>,
): Partial<VM.CustomState> => structuredClone(customState);

const rememberVariableValues = (
  target: VM.Target,
): RememberedTargetState["variableValues"] =>
  Object.fromEntries(
    Object.values(target.variables).map(({ id, value }) => [
      id,
      structuredClone(value),
    ]),
  );

const restoreVariableValues = (
  target: VM.Target,
  variableValues: RememberedTargetState["variableValues"],
  isRestored: (variableId: string) => boolean,
): void => {
  for (const variable of Object.values(target.variables)) {
    if (variable.id in variableValues && isRestored(variable.id)) {
      // the flag makes the VM refresh the box of a list on the stage
      Object.assign(variable, {
        value: structuredClone(variableValues[variable.id]),
        _monitorUpToDate: false,
      });
    }
  }
};

/**
 * Only hidden variables and lists go back to their start value. Students are meant
 * to work with the other ones, which keep their value as is usual in Scratch.
 */
export const restoreHiddenVariableValues = (
  vm: VM,
  target: VM.Target,
  { variableValues }: RememberedTargetState,
): void =>
  restoreVariableValues(
    target,
    variableValues,
    (variableId) => getLockState(vm, variableId) === VariableLockStates.hidden,
  );

/**
 * Remembers the values of all variables and lists, whatever their lock state.
 * @returns A function that puts them back.
 */
export const rememberAllVariableValues = (vm: VM): (() => void) => {
  const valuesByTarget = new Map(
    vm.runtime.targets.map((target) => [
      target,
      rememberVariableValues(target),
    ]),
  );

  return () => {
    for (const [target, variableValues] of valuesByTarget) {
      restoreVariableValues(target, variableValues, () => true);
    }
  };
};

export const rememberStageState = (
  target: VM.Target,
): RememberedStageState => ({
  currentCostume: target.currentCostume,
  volume: target.volume,
  tempo: target.tempo,
  videoTransparency: target.videoTransparency,
  customState: cloneCustomState(target._customState),
  variableValues: rememberVariableValues(target),
});

export const rememberSpriteState = (
  target: VM.Target,
): RememberedSpriteState => ({
  currentCostume: target.currentCostume,
  volume: target.volume,
  name: target.getName(),
  x: target.x,
  y: target.y,
  size: target.size,
  direction: target.direction,
  visible: target.visible,
  draggable: target.draggable,
  rotationStyle: target.rotationStyle,
  layerOrder: target.getLayerOrder(),
  customState: cloneCustomState(target._customState),
  variableValues: rememberVariableValues(target),
});

/** Runs a block of the pen extension on the target, if the extension is loaded. */
const runPenBlock = (
  target: VM.Target,
  opcode: "pen_clear" | "pen_penUp",
): void => {
  (target.runtime as VM.RuntimeExtended).getOpcodeFunction(opcode)?.(
    {},
    { target },
  );
};

export const restoreStageStateForExecution = (
  target: VM.Target,
  state: RememberedStageState,
): void => {
  // the pen drawing is on the stage
  runPenBlock(target, "pen_clear");
  target.setCostume(state.currentCostume);
  target.volume = state.volume;
  target.tempo = state.tempo;
  target.videoTransparency = state.videoTransparency;
  target._customState = cloneCustomState(state.customState);
};

export const restoreSpriteStateForExecution = (
  target: VM.Target,
  state: RememberedSpriteState,
): void => {
  // lift the pen before moving the sprite back, so that the move draws nothing
  // and the pen extension stops following the sprite
  runPenBlock(target, "pen_penUp");
  target.setCostume(state.currentCostume);
  target.volume = state.volume;
  target.sprite.name = state.name;
  target.setXY(state.x, state.y);
  target.setSize(state.size);
  target.setDirection(state.direction);
  target.setVisible(state.visible);
  target.setDraggable(state.draggable);
  target.setRotationStyle(state.rotationStyle);
  // see https://github.com/scratchfoundation/scratch-vm/blob/bb1659e1f42de5bd28d7233c8e418c4e536a2bf0/src/sprites/rendered-target.js#L850
  target.renderer?.setDrawableOrder(
    target.drawableID,
    state.layerOrder,
    "sprite",
  );
  target._customState = cloneCustomState(state.customState);
};

export const restoreStageStateForSerialization = (
  target: VM.Target,
  state: RememberedStageState,
): void => {
  target.currentCostume = state.currentCostume;
  target.volume = state.volume;
  target.tempo = state.tempo;
  target.videoTransparency = state.videoTransparency;
  target._customState = cloneCustomState(state.customState);
};

export const restoreSpriteStateForSerialization = (
  target: VM.Target,
  state: RememberedSpriteState,
): void => {
  target.currentCostume = state.currentCostume;
  target.volume = state.volume;
  target.sprite.name = state.name;
  target.x = state.x;
  target.y = state.y;
  target.size = state.size;
  target.direction = state.direction;
  target.visible = state.visible;
  target.draggable = state.draggable;
  target.rotationStyle = state.rotationStyle;
  target._customState = cloneCustomState(state.customState);
};

export interface StartState {
  sprites: Map<string, RememberedSpriteState>;
  stage: RememberedStageState | undefined;
}

export const backupTargetsState = (vm: VM, startState: StartState): void => {
  if (startState.sprites.size !== 0 || startState.stage) {
    return;
  }

  for (const target of vm.runtime.targets) {
    if (target.isStage) {
      startState.stage = rememberStageState(target);
      continue;
    }

    // track every sprite the project file defines whether shown or hidden, skip the stage and runtime clones.
    if (target.isOriginal === false) {
      continue;
    }

    startState.sprites.set(target.id, rememberSpriteState(target));
  }
};
