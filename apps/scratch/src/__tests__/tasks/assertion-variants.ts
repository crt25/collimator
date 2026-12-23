import * as fs from "fs";
import * as path from "path";
import { ScratchCrtConfig } from "../../types/scratch-vm-custom";
import { zipDirectory } from "./helpers";
import type { TestTask } from "./index";

const cache: { [path: string]: ReturnType<typeof zipDirectory> } = {};

const getVariant = (name: string): TestTask => {
  const taskPath = path.resolve(__dirname, name);

  const sb3 = JSON.parse(
    fs.readFileSync(path.resolve(taskPath, "project.json"), "utf-8"),
  );

  const crtConfig = JSON.parse(
    fs.readFileSync(path.resolve(taskPath, "crt.json"), "utf-8"),
  ) as ScratchCrtConfig;

  cache[taskPath] ??= zipDirectory(taskPath);

  return {
    blocksOfMainTarget: Object.values<{ opcode: string }>(
      sb3.targets[1].blocks,
    ).filter((block) => !block.opcode.endsWith("_menu")).length,
    // none of the variants is used to test freezing
    frozenBlocksOfMainTarget: 0,
    crtConfig,
    file: cache[taskPath],
  };
};

/**
 * Variants of the assertion task, all with a stack the student appends `motion_movesteps` to
 * (except the direction and size one, which is already complete).
 */
const assertionVariants = {
  /** Sprite1 asserts "x is 50" (true once solved) and "x is 100" (false once solved). */
  get twoAssertions(): TestTask {
    return getVariant("assertion-task-two-assertions");
  },
  /** The assertions extension is loaded, but no after-run hat exists. */
  get noAfterRunHat(): TestTask {
    return getVariant("assertion-task-no-after-run-hat");
  },
  /** Sprite1 asserts x is 50 (needs solving), Sprite2 asserts it stays at x 0. */
  get twoSprites(): TestTask {
    return getVariant("assertion-task-two-sprites");
  },
  /** The run never ends and the time limit is one second. */
  get endless(): TestTask {
    return getVariant("assertion-task-endless");
  },
  /** The flag stack creates a clone of Sprite1, then the student adds blocks. The clone ends with the run. */
  get clone(): TestTask {
    return getVariant("assertion-task-clone");
  },
  /** The flag stack creates a clone and then loops forever, so the clone lives while the student works. */
  get cloneRunning(): TestTask {
    return getVariant("assertion-task-clone-running");
  },
  /** The flag stack goes to the next costume, the assertion wants costume 1 (needs two next-costume blocks). */
  get costume(): TestTask {
    return getVariant("assertion-task-costume");
  },
  /** No green flag script exists, the time limit is one second. */
  get noFlagScript(): TestTask {
    return getVariant("assertion-task-no-flag-script");
  },
  /** An appendable stack with a repeat block that has a block in its body. */
  get cBody(): TestTask {
    return getVariant("assertion-task-c-body");
  },
  /** The after-run script never ends, so the assertions can never be checked. The time limit is one second. */
  get endlessAssertion(): TestTask {
    return getVariant("assertion-task-endless-assertion");
  },
  /** The flag stack hides the sprite and sets its rotation style to left-right. Nothing is asserted. */
  get spriteState(): TestTask {
    return getVariant("assertion-task-sprite-state");
  },
  /** The run turns the sprite right by 30 and grows it by 10, and asserts both. Needs no student blocks. */
  get directionAndSize(): TestTask {
    return getVariant("assertion-task-direction-and-size");
  },
};

export default assertionVariants;
