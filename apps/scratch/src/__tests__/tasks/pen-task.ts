import { changedTask } from "../pen-helpers";
import type { TestTask } from "./index";

const block = (
  opcode: string,
  parent: string | null,
  next: string | null,
  inputs: Record<string, unknown> = {},
): Record<string, unknown> => ({
  opcode,
  parent,
  next,
  inputs,
  fields: {},
  shadow: false,
  topLevel: parent === null,
  ...(parent === null ? { x: 100, y: 100 } : {}),
});

/**
 * A copy of a task whose first sprite has one script: when the flag is clicked, set the pen size to
 * 20, put the pen down and move 100 steps. The sprites are hidden, so only the pen draws.
 */
export const penTask = (
  base: TestTask,
  allowedBlocks: Record<string, number | boolean> = {},
  extensions: string[] = ["pen"],
): TestTask =>
  changedTask(base, {
    project: (project) => {
      project.extensions = extensions;

      for (const target of project.targets.filter((t) => !t.isStage)) {
        target.visible = false;
        target.blocks = {};
      }

      project.targets.find((t) => !t.isStage)!.blocks = {
        penHat: block("event_whenflagclicked", null, "penSize"),
        penSize: block("pen_setPenSizeTo", "penHat", "penDown", {
          SIZE: [1, [4, "20"]],
        }),
        penDown: block("pen_penDown", "penSize", "penMove"),
        penMove: block("motion_movesteps", "penDown", null, {
          STEPS: [1, [4, "100"]],
        }),
      };
    },
    crt: (crt) => {
      crt.allowedBlocks = allowedBlocks;
      crt.freezeStateByBlockId = {};
    },
  });
