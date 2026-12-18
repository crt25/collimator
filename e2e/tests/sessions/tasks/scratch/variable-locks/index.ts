import { readFile } from "fs/promises";
import path from "path";
import { TaskTemplateWithSolutions } from "../../task-template-with-solutions";
import { TaskType } from "@/api/collimator/generated/models";

const currentDirectory = import.meta.dirname;

/**
 * A scratch task with three variables of the stage, one per lock state.
 * task.sb3 is built by make-task.mjs.
 */
export const variableIds = {
  hidden: "var-hidden",
  shared: "var-shared",
  free: "var-free",
};

export const lockStates = {
  [variableIds.hidden]: "hidden",
  [variableIds.shared]: "shared",
  [variableIds.free]: "free",
};

const variableLocks: TaskTemplateWithSolutions = {
  type: TaskType.SCRATCH,
  mimeType: {
    template: "application/x.scratch.sb3",
    solution: "application/json",
  },
  template: () => readFile(path.join(currentDirectory, "task.sb3")),
  solutions: {
    correct: [],
    incorrect: [],
    unknown: [],
  },
};

export default variableLocks;
