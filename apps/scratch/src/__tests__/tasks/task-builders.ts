import JSZip from "jszip";
import { ScratchCrtConfig } from "../../types/scratch-vm-custom";
import type { TestTask } from "./index";

export type Project = {
  targets: {
    name: string;
    costumes: { assetId: string; dataFormat: string; md5ext?: string }[];
    sounds?: { assetId: string; dataFormat: string }[];
    [key: string]: unknown;
  }[];
  extensions?: string[];
  [key: string]: unknown;
};

/**
 * A copy of an existing task with its files changed.
 * - `project` and `crt` change the parsed `project.json` and `crt.json`.
 * - `rawFiles` writes a file with the given text (to build a file that is not json).
 * - `removeFiles` deletes files, `renameFiles` moves them (old name to new name).
 */
export const changedTask = (
  base: TestTask,
  changes: {
    project?: (project: Project) => void;
    crt?: (crt: ScratchCrtConfig) => void;
    rawFiles?: Record<string, string>;
    removeFiles?: string[];
    renameFiles?: Record<string, string>;
  },
): TestTask => ({
  ...base,
  file: (async (): Promise<Buffer> => {
    const zip = await JSZip.loadAsync(await base.file);

    if (changes.project) {
      const project = JSON.parse(
        await zip.file("project.json")!.async("string"),
      ) as Project;
      changes.project(project);
      zip.file("project.json", JSON.stringify(project));
    }

    if (changes.crt) {
      const crt = JSON.parse(
        await zip.file("crt.json")!.async("string"),
      ) as ScratchCrtConfig;
      changes.crt(crt);
      zip.file("crt.json", JSON.stringify(crt));
    }

    for (const [name, content] of Object.entries(changes.rawFiles ?? {})) {
      zip.file(name, content);
    }

    for (const [from, to] of Object.entries(changes.renameFiles ?? {})) {
      const content = await zip.file(from)!.async("nodebuffer");
      zip.remove(from);
      zip.file(to, content);
    }

    for (const name of changes.removeFiles ?? []) {
      zip.remove(name);
    }

    return zip.generateAsync({ type: "nodebuffer" });
  })(),
});

/** The file names of the costumes of every target of a task, in the form `<assetId>.<dataFormat>`. */
export const costumeFileNames = async (task: TestTask): Promise<string[]> => {
  const zip = await JSZip.loadAsync(await task.file);
  const project = JSON.parse(
    await zip.file("project.json")!.async("string"),
  ) as Project;

  return project.targets.flatMap((target) =>
    target.costumes.map(
      (costume) => `${costume.assetId}.${costume.dataFormat}`,
    ),
  );
};
