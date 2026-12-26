import { task } from "../task/solve-submit-helpers";

type Block = Record<string, unknown>;
export type Blocks = Record<string, Block>;
type Sprite = { blocks: Blocks; variables: Record<string, unknown> };

/** A block as the editor stores it; the links are filled in by the helpers. */
export const block = (opcode: string, rest: Partial<Block> = {}): Block => ({
  opcode,
  next: null,
  parent: null,
  inputs: {},
  fields: {},
  shadow: false,
  topLevel: false,
  ...rest,
});

/** A number typed into an input of a block (a shadow, as the editor stores it). */
export const typed = (value: string): [number, [number, string]] => [
  1,
  [4, value],
];

/**
 * A script: the first block is the hat, each of the others hangs under the one
 * before it. Returns the ids in the order of the blocks.
 */
export const script = (
  blocks: Blocks,
  name: string,
  steps: Block[],
): string[] => {
  const ids = steps.map((_, index) => `${name}-${index}`);
  steps.forEach((step, index) => {
    blocks[ids[index]] = {
      ...step,
      parent: index === 0 ? null : ids[index - 1],
      next: index === steps.length - 1 ? null : ids[index + 1],
      topLevel: index === 0,
      ...(index === 0 ? { x: 0, y: 300 * Object.keys(blocks).length } : {}),
    };
  });

  return ids;
};

/** A block which reports a value, hanging in an input of the block `parent`. */
export const reporter = (
  blocks: Blocks,
  id: string,
  parent: string,
  opcode: string,
  rest: Partial<Block> = {},
): string => {
  blocks[id] = block(opcode, { parent, ...rest });

  return id;
};

/**
 * The incorrect solution of the task (a flag hat and a move) with the scripts
 * the edit adds to the first sprite. The text is the project as the app
 * submits it.
 */
export const projectWith = async (
  edit: (sprite: Sprite, project: { targets: Sprite[] }) => void,
): Promise<string> => {
  const project = JSON.parse(
    (await task.solutions.incorrect[0]()).toString("utf-8"),
  );
  const sprite = project.targets.find(
    (target: { isStage: boolean }) => !target.isStage,
  );
  edit(sprite, project);

  return JSON.stringify(project);
};

export const flagHat = (): Block => block("event_whenflagclicked");

export const moveBy = (steps = "10"): Block =>
  block("motion_movesteps", { inputs: { STEPS: typed(steps) } });

/** The hat block "when the key is pressed". */
export const keyHat = (key = "space"): Block =>
  block("event_whenkeypressed", { fields: { KEY_OPTION: [key, null] } });

/** The sprite keeps no script: the scripts are the ones added after this. */
export const emptied = (sprite: Sprite): void => {
  sprite.blocks = {};
};
