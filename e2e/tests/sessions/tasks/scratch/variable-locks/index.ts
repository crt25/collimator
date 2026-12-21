import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { TaskTemplateWithSolutions } from "../../task-template-with-solutions";
import { TaskType } from "@/api/collimator/generated/models";

const baseTaskPath = path.join(
  import.meta.dirname,
  "..",
  "check-x-position-with-assertion",
  "task.sb3",
);

export const variableIds = {
  hidden: "var-hidden",
  shared: "var-shared",
  free: "var-free",
};

/** The variables this task adds to the stage, as in project.json: id -> [name, value]. */
const variables = {
  [variableIds.hidden]: ["secret score", 42],
  [variableIds.shared]: ["shared total", 7],
  [variableIds.free]: ["free note", 0],
};

/** What students may do with each of them, as in crt.json (lockStateByVariableId). */
export const lockStates = {
  [variableIds.hidden]: "hidden",
  [variableIds.shared]: "shared",
  [variableIds.free]: "free",
};

/**
 * The "check x position with assertion" task with three more variables on the stage,
 * one per lock state. The lock states are part of the task file, so the file is built here.
 */
const buildTaskFile = async (): Promise<Buffer> => {
  const zip = await JSZip.loadAsync(await readFile(baseTaskPath));
  const project = JSON.parse(await zip.file("project.json")!.async("string"));
  const crtConfig = JSON.parse(await zip.file("crt.json")!.async("string"));
  const stage = project.targets.find(
    (target: { isStage: boolean }) => target.isStage,
  );

  stage.variables = { ...stage.variables, ...variables };

  zip.file("project.json", JSON.stringify(project));
  zip.file(
    "crt.json",
    JSON.stringify({
      ...crtConfig,
      // students only get the Variables category when the task allows variables
      allowedBlocks: { ...crtConfig.allowedBlocks, variables: true },
      lockStateByVariableId: lockStates,
    }),
  );

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
};

const variableLocks: TaskTemplateWithSolutions = {
  type: TaskType.SCRATCH,
  mimeType: {
    template: "application/x.scratch.sb3",
    solution: "application/json",
  },
  template: buildTaskFile,
  solutions: {
    correct: [],
    incorrect: [],
    unknown: [],
  },
};

export default variableLocks;
