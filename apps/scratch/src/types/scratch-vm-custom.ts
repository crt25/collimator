import { BlockLimits } from "../blocks/make-toolbox-xml";
import { BlockFreezeStates, VariableLockStates } from "../blocks/types";

export interface CrtBlock {
  isTaskBlock?: boolean;
}

export interface Assertion {
  assertionName: string;
  blockId: string;
  targetId: string;
  targetName: string;
}

export interface CrtEventMap {
  /**
   * Event emitted after the assertions extension has been loaded.
   */
  ASSERTIONS_EXTENSION_LOADED: [];

  /**
   * Event emitted to check if assertions are enabled.
   */
  ARE_ASSERTIONS_ENABLED_QUERY: [];

  /**
   * Event emitted as a response to the query for whether assertions are enabled.
   */
  ARE_ASSERTIONS_ENABLED_RESPONSE: [boolean];

  /**
   * Event emitted to enable assertions.
   */
  ENABLE_ASSERTIONS: [];

  /**
   * Event emitted when assertions are enabled.
   */
  ASSERTIONS_ENABLED: [];

  /**
   * Event emitted to disable assertions.
   */
  DISABLE_ASSERTIONS: [];

  /**
   * Event emitted when assertions are disabled.
   */
  ASSERTIONS_DISABLED: [];

  /**
   * Event emitted after the project's assertions have been evaluated.
   * Note that there is no guarantee this event is ever emitted.
   * It will only be emitted if the assertions extension is loaded.
   * The first argument is a number indicating the total number of checked assertions
   * and the checked assertions.
   */
  ASSERTIONS_CHECKED: [
    // Passed assertions.
    Assertion[],
    // Failed assertions.
    Assertion[],
  ];

  CRT_CONFIG_CHANGED: [ScratchCrtConfig];
}

export interface ScratchCrtConfig {
  /**
   * A map from scratch opcode to a number that defines how many times
   * a given block can be used.
   */
  allowedBlocks: BlockLimits;

  /**
   * Whether initial task blocks can be edited.
   */
  freezeStateByBlockId: {
    [taskBlockId: string]: BlockFreezeStates | undefined;
  };

  /**
   * What students may do with each variable and list that comes with the task.
   * A missing entry means free.
   */
  lockStateByVariableId: {
    [taskVariableId: string]: VariableLockStates | undefined;
  };

  /**
   * The lock state the teacher picked last, which the next new variable or list starts with.
   */
  newVariableLockState?: VariableLockStates;

  /**
   * The maximum time in milliseconds that the solution is allowed to run.
   */
  maximumExecutionTimeInMs: number;

  /**
   * Whether to enable stage interactions.
   */
  enableStageInteractions: boolean;
}

export interface ScratchAsset {
  assetId: string;
  dataFormat: string;
}

export interface ScratchTarget {
  costumes?: ScratchAsset[];
  sounds?: ScratchAsset[];
}

export interface ScratchProject {
  targets: ScratchTarget[];
}
