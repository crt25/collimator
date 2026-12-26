import { task } from "../task/solve-submit-helpers";

/** A block of a script: the control blocks hold stacks of blocks. */
export type Step = {
  opcode: string;
  /** The first stack (the body of a loop, the branch of a condition). */
  inside?: Step[];
  /** The second stack of an `if else`. */
  otherwise?: Step[];
  /** The block has a boolean test (an `operator_equals` is built for it). */
  test?: boolean;
  /** The name of a custom block (a call of it). */
  name?: string;
};

export const ifBlock = (inside: Step[] = []): Step => ({
  opcode: "control_if",
  test: true,
  inside,
});

export const ifElseBlock = (
  inside: Step[] = [],
  otherwise: Step[] = [],
): Step => ({ opcode: "control_if_else", test: true, inside, otherwise });

export const repeatBlock = (inside: Step[] = []): Step => ({
  opcode: "control_repeat",
  inside,
});

export const repeatUntilBlock = (inside: Step[] = []): Step => ({
  opcode: "control_repeat_until",
  test: true,
  inside,
});

export const foreverBlock = (inside: Step[] = []): Step => ({
  opcode: "control_forever",
  inside,
});

export const waitUntilBlock = (): Step => ({
  opcode: "control_wait_until",
  test: true,
});

export const moveBlock = (): Step => ({ opcode: "motion_movesteps" });

export const callBlock = (name: string): Step => ({
  opcode: "procedures_call",
  name,
});

type Block = Record<string, unknown>;

const mutation = (name: string, prototype: boolean): Block => ({
  tagName: "mutation",
  children: [],
  proccode: name,
  argumentids: "[]",
  ...(prototype ? { argumentnames: "[]", argumentdefaults: "[]" } : {}),
  warp: "false",
});

/**
 * Writes a stack of steps into the blocks of a target: every block points to
 * the next one and to its parent, as the editor stores them. Returns the id of
 * the first block (null for an empty stack).
 */
const writeStack = (
  steps: Step[],
  parent: string,
  blocks: Record<string, Block>,
  next: () => string,
): string | null => {
  let first: string | null = null;
  let previous: string | null = null;
  for (const step of steps) {
    const id = next();
    first ??= id;
    if (previous !== null) {
      blocks[previous].next = id;
    }
    const block: Block = {
      opcode: step.opcode,
      next: null,
      parent: previous ?? parent,
      inputs: {},
      fields: {},
      shadow: false,
      topLevel: false,
    };
    const inputs = block.inputs as Record<string, unknown>;
    if (step.test) {
      const testId = next();
      blocks[testId] = {
        opcode: "operator_equals",
        next: null,
        parent: id,
        inputs: { OPERAND1: [1, [10, "1"]], OPERAND2: [1, [10, "1"]] },
        fields: {},
        shadow: false,
        topLevel: false,
      };
      inputs.CONDITION = [2, testId];
    }
    if (step.opcode === "control_repeat") {
      inputs.TIMES = [1, [6, "10"]];
    }
    if (step.opcode === "motion_movesteps") {
      inputs.STEPS = [1, [4, "10"]];
    }
    if (step.opcode === "procedures_call") {
      block.mutation = mutation(step.name!, false);
    }
    blocks[id] = block;
    if (step.inside !== undefined) {
      const inner = writeStack(step.inside, id, blocks, next);
      if (inner !== null) {
        inputs.SUBSTACK = [2, inner];
      }
    }
    if (step.otherwise !== undefined) {
      const inner = writeStack(step.otherwise, id, blocks, next);
      if (inner !== null) {
        inputs.SUBSTACK2 = [2, inner];
      }
    }
    previous = id;
  }

  return first;
};

/**
 * The incorrect solution of the task without a loop (a flag hat and a move)
 * with more scripts: each script of `scripts` hangs under a hat of its own
 * ("when the flag is clicked"), each custom block of `procedures` gets a
 * definition with its body. The text is the project as the app submits it.
 */
export const scratchProject = async (options: {
  scripts?: Step[][];
  procedures?: { name: string; body: Step[] }[];
}): Promise<string> => {
  const project = JSON.parse(
    (await task.solutions.incorrect[0]()).toString("utf-8"),
  );
  const sprite = project.targets.find(
    (target: { isStage: boolean }) => !target.isStage,
  );
  const blocks = sprite.blocks as Record<string, Block>;
  let counter = 0;
  const next = (): string => `flow-${++counter}`;

  for (const script of options.scripts ?? []) {
    const hat = next();
    blocks[hat] = {
      opcode: "event_whenflagclicked",
      next: null,
      parent: null,
      inputs: {},
      fields: {},
      shadow: false,
      topLevel: true,
      x: 0,
      y: 400 * counter,
    };
    blocks[hat].next = writeStack(script, hat, blocks, next);
  }

  for (const procedure of options.procedures ?? []) {
    const definition = next();
    const prototype = next();
    blocks[definition] = {
      opcode: "procedures_definition",
      next: null,
      parent: null,
      inputs: { custom_block: [1, prototype] },
      fields: {},
      shadow: false,
      topLevel: true,
      x: 400,
      y: 400 * counter,
    };
    blocks[prototype] = {
      opcode: "procedures_prototype",
      next: null,
      parent: definition,
      inputs: {},
      fields: {},
      shadow: true,
      topLevel: false,
      mutation: mutation(procedure.name, true),
    };
    blocks[definition].next = writeStack(
      procedure.body,
      definition,
      blocks,
      next,
    );
  }

  return JSON.stringify(project);
};
