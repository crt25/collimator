import { scratchProject } from "./criteria-control-flow-scratch";

type Block = Record<string, unknown>;
type Target = { isStage: boolean; blocks: Record<string, Block> };

const mutation = (name: string, prototype: boolean): Block => ({
  tagName: "mutation",
  children: [],
  proccode: name,
  argumentids: "[]",
  ...(prototype ? { argumentnames: "[]", argumentdefaults: "[]" } : {}),
  warp: "false",
});

const plain = (opcode: string, rest: Partial<Block>): Block => ({
  opcode,
  next: null,
  parent: null,
  inputs: {},
  fields: {},
  shadow: false,
  topLevel: false,
  ...rest,
});

/**
 * A project like the one of `scratchProject` in which the stage also defines
 * the custom block `name` (an empty definition) and calls it once under a
 * flag hat of its own: the name is then declared in two components.
 */
export const projectWithStageBlock = async (
  options: Parameters<typeof scratchProject>[0],
  name: string,
): Promise<string> => {
  const project = JSON.parse(await scratchProject(options)) as {
    targets: Target[];
  };
  const stage = project.targets.find((target) => target.isStage)!;
  stage.blocks["stage-definition"] = plain("procedures_definition", {
    inputs: { custom_block: [1, "stage-prototype"] },
    topLevel: true,
    x: 0,
    y: 0,
  });
  stage.blocks["stage-prototype"] = plain("procedures_prototype", {
    parent: "stage-definition",
    shadow: true,
    mutation: mutation(name, true),
  });
  stage.blocks["stage-hat"] = plain("event_whenflagclicked", {
    next: "stage-call",
    topLevel: true,
    x: 0,
    y: 300,
  });
  stage.blocks["stage-call"] = plain("procedures_call", {
    parent: "stage-hat",
    mutation: mutation(name, false),
  });

  return JSON.stringify(project);
};
