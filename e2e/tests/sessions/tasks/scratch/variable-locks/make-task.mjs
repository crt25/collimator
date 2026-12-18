// Builds task.sb3 from the "check x position with assertion" task: three variables
// of the stage, one per lock state. Run from apps/scratch (it has jszip):
//   cd apps/scratch && node ../../e2e/tests/sessions/tasks/scratch/variable-locks/make-task.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// jszip is resolved from the working directory (apps/scratch)
const JSZip = createRequire(path.join(process.cwd(), "package.json"))("jszip");

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(
  here,
  "..",
  "check-x-position-with-assertion",
  "task.sb3",
);

const variables = {
  "var-hidden": ["secret score", 42],
  "var-shared": ["shared total", 7],
  "var-free": ["free note", 0],
};

const lockStateByVariableId = {
  "var-hidden": "hidden",
  "var-shared": "shared",
  "var-free": "free",
};

const zip = await JSZip.loadAsync(readFileSync(source));
const project = JSON.parse(await zip.file("project.json").async("string"));
const stage = project.targets.find((target) => target.isStage);

stage.variables = { ...stage.variables, ...variables };
zip.file("project.json", JSON.stringify(project));

const crt = zip.file("crt.json")
  ? JSON.parse(await zip.file("crt.json").async("string"))
  : {};
zip.file(
  "crt.json",
  JSON.stringify({
    ...crt,
    // students only get the Variables category when the task allows variables
    allowedBlocks: { ...crt.allowedBlocks, variables: true },
    lockStateByVariableId,
  }),
);

writeFileSync(
  path.join(here, "task.sb3"),
  await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
);
