import { Buffer } from "buffer";
import JSZip from "jszip";
import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { AssertionTaskPage } from "./page-objects/assertion-task";
import { RpcPage } from "./page-objects/rpc-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import {
  countPosted,
  postedBlobBytes,
  sendRpc,
  sendSubmission,
  sendTask,
  submittedProject,
} from "./rpc-helpers";
import tasks from "./tasks";
import {
  createNoCostumesOrSoundsTask,
  createNoTargetsTask,
} from "./tasks/invalid-tasks";
import { changedTask, costumeFileNames } from "./tasks/task-builders";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/solve task cases", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);

    await page.addInitScript(() => {
      window.postedMessages = [];

      // @ts-expect-error - we mock the parent window
      window.parent = {
        postMessage: (message, options) => {
          window.postedMessages.push({ message, options });
        },
      };
    });

    await page.goto(`${baseURL!}/solve`);

    await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);

    // Hide nextjs portal elements that interfere with visual tests that are shown in development mode
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
  });

  test("loads a task without a config file and offers students no block to add", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, { removeFiles: ["crt.json"] });

    const response = await sendTask(pwPage, task.file);
    const page = RpcPage.attach(pwPage);

    expect(response.error).toBeUndefined();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
    // nothing is listed as allowed, so students get no block to add
    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(0);
  });

  test("replaces the first task and its limits with the second one", async ({
    page: pwPage,
  }) => {
    const page = RpcPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file, { id: 1 });
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");

    const noConfig = changedTask(tasks.assertionTask, {
      removeFiles: ["crt.json"],
    });
    const response = await sendTask(pwPage, noConfig.file, { id: 2 });

    expect(response.error).toBeUndefined();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      tasks.assertionTask.blocksOfMainTarget,
    );
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveCount(0);
  });

  test("loads a task whatever the time limit in its config is", async ({
    page: pwPage,
  }) => {
    let id = 1;

    for (const limit of [0, -1, 1e10, "5", null]) {
      const task = changedTask(tasks.assertionTask, {
        crt: (crt) => {
          (crt as unknown as Record<string, unknown>).maximumExecutionTimeInMs =
            limit;
        },
      });

      const response = await sendTask(pwPage, task.file, { id });
      id += 1;

      expect(
        response.error,
        `time limit ${JSON.stringify(limit)}`,
      ).toBeUndefined();
    }
  });

  test("saves the project only, as it was when the task was opened, in the submission", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);

    // solve the task, so the sprite moves when it runs
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }
    await page.pressGreenFlag();
    await expect(page.assertionState.passed).toHaveText("1");

    const response = await sendRpc(pwPage, { id: 31, method: "getSubmission" });
    expect(response.error).toBeUndefined();

    // the file is the project as json text, not a zip with a config: the helper parses it as such
    const project = await submittedProject(pwPage, 31);
    const sprite = project.targets.find((target) => target.name === "Sprite1")!;

    // the sprite is where it started, not where the run left it
    expect(sprite.x).toBe(0);
    // the five blocks the student added are in it
    expect(
      Object.values(sprite.blocks).filter(
        (block) => block.opcode === "motion_movesteps",
      ),
    ).toHaveLength(5);
  });

  // A submission that is the task plus one block the student added to the stack that is open to them.
  const taskWithStudentBlock = async (): Promise<string> => {
    const zip = await JSZip.loadAsync(await tasks.assertionTask.file);
    const project = JSON.parse(await zip.file("project.json")!.async("string"));

    const sprite = project.targets.find(
      (target: { name: string }) => target.name === "Sprite1",
    );
    const flagHat = "HN(hP9y9,$[q0=u7VklJ";
    sprite.blocks[flagHat].next = "student-block";
    sprite.blocks["student-block"] = {
      opcode: "motion_movesteps",
      next: null,
      parent: flagHat,
      inputs: { STEPS: [1, [4, "10"]] },
      fields: {},
      shadow: false,
      topLevel: false,
    };

    return JSON.stringify(project);
  };

  test("shows a submission on top of its task and reports the start of the task", async ({
    page: pwPage,
  }) => {
    const response = await sendSubmission(
      pwPage,
      tasks.assertionTask.file,
      await taskWithStudentBlock(),
      { id: 40 },
    );

    expect(response.error).toBeUndefined();
    await expect(RpcPage.attach(pwPage).blocksOfCurrentTarget).toHaveCount(
      tasks.assertionTask.blocksOfMainTarget + 1,
    );
    // opening a submission is the start of a task for the platform too
    expect(await countPosted(pwPage, "postTaskStarted")).toBe(1);
  });

  // Known bug (same cause as the one for the toolbox refresh): the whole stack that is open to
  // students gets its marking, the block the student added included, so it cannot be dragged or deleted
  // after the submission is opened again. The expectation is the correct behavior, so the test is
  // expected to fail until this is fixed.
  test("lets the student delete a block of a reopened submission", async ({
    page: pwPage,
  }) => {
    test.fail();

    await sendSubmission(
      pwPage,
      tasks.assertionTask.file,
      await taskWithStudentBlock(),
      { id: 40 },
    );
    const shown = RpcPage.attach(pwPage);
    await expect(shown.blocksOfCurrentTarget).toHaveCount(
      tasks.assertionTask.blocksOfMainTarget + 1,
    );

    await shown.removeBlock(pwPage.locator("[data-id='student-block']"));

    await expect(shown.blocksOfCurrentTarget).toHaveCount(
      tasks.assertionTask.blocksOfMainTarget,
    );
  });

  // Known quirk: a submission saved by the editor refers to its costumes by new ids, because the
  // editor rewrites the svg files when it saves. The task zip still holds the original files, so the
  // submission cannot be shown on top of it. Tasks that were saved by the editor have the rewritten
  // files already, so this may only affect hand-made task files (to confirm).
  test("cannot show a submission whose costume files were rewritten by the editor on top of the original task", async ({
    page: pwPage,
  }) => {
    const { page, task } = await AssertionTaskPage.load(pwPage);

    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }
    await page.pressGreenFlag();
    await expect(page.assertionState.passed).toHaveText("1");

    await sendRpc(pwPage, { id: 32, method: "getSubmission" });
    const submission = (
      await postedBlobBytes(pwPage, 32, "getSubmission")
    ).toString("utf-8");

    const response = await sendSubmission(pwPage, task.file, submission, {
      id: 40,
    });

    expect(response.result).toBeUndefined();
    expect(response.error).toContain(
      "The project is missing the following assets",
    );
  });

  test("selects the sprite of a submission that is named in the request", async ({
    page: pwPage,
  }) => {
    const zip = await JSZip.loadAsync(await tasks.testTask.file);
    const projectText = await zip.file("project.json")!.async("string");

    // Sprite2 has no blocks: when it is the sprite being edited, the workspace is empty
    const named = await sendSubmission(
      pwPage,
      tasks.testTask.file,
      projectText,
      {
        id: 41,
        subTaskId: "Sprite2",
      },
    );
    expect(named.error).toBeUndefined();
    await expect(RpcPage.attach(pwPage).blocksOfCurrentTarget).toHaveCount(0);

    // an unknown name leaves the first sprite selected
    const unknown = await sendSubmission(
      pwPage,
      tasks.testTask.file,
      projectText,
      {
        id: 42,
        subTaskId: "No such sprite",
      },
    );
    expect(unknown.error).toBeUndefined();
    await expect(RpcPage.attach(pwPage).blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
  });

  test("rejects a submission that is not a project and a task that has no project file", async ({
    page: pwPage,
  }) => {
    const notAProject = await sendSubmission(
      pwPage,
      tasks.testTask.file,
      "this is not json",
      { id: 43 },
    );
    expect(notAProject.result).toBeUndefined();
    expect(notAProject.error).toEqual(expect.any(String));

    const noProjectFile = changedTask(tasks.testTask, {
      removeFiles: ["project.json"],
    });
    const response = await sendSubmission(pwPage, noProjectFile.file, "{}", {
      id: 44,
    });
    expect(response.result).toBeUndefined();
    expect(response.error).toEqual(expect.any(String));
  });

  test("rejects an empty file and a text file with the same error as a broken zip", async ({
    page: pwPage,
  }) => {
    const empty = await sendTask(pwPage, Buffer.alloc(0), { id: 1 });
    const text = await sendTask(pwPage, Buffer.from("hello"), { id: 2 });

    for (const response of [empty, text]) {
      expect(response.result).toBeUndefined();
      expect(response.error).toBe(
        "The project file is not a valid ZIP archive.",
      );
    }
  });

  test("rejects a project file that is in a folder of the zip", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, {
      renameFiles: { "project.json": "folder/project.json" },
    });

    const response = await sendTask(pwPage, task.file);

    expect(response.result).toBeUndefined();
    expect(response.error).toBe("The project file is missing project.json.");
  });

  test("rejects a project file that is json but null or a list", async ({
    page: pwPage,
  }) => {
    for (const [id, content] of [
      [1, "null"],
      [2, "[]"],
    ] as const) {
      const task = changedTask(tasks.testTask, {
        rawFiles: { "project.json": content },
      });

      const response = await sendTask(pwPage, task.file, { id });

      expect(response.result, content).toBeUndefined();
      expect(response.error, content).toEqual(expect.any(String));
    }
  });

  test("names only the costume that is missing, or only the sound that is missing", async ({
    page: pwPage,
  }) => {
    const costumes = await costumeFileNames(tasks.testTask);

    const missingCostume = changedTask(tasks.testTask, {
      removeFiles: [costumes[0]],
    });
    const costumeResponse = await sendTask(pwPage, missingCostume.file, {
      id: 1,
    });
    expect(costumeResponse.error).toContain(costumes[0]);
    expect(costumeResponse.error).not.toContain("sound");

    const missingSound = changedTask(tasks.testTask, {
      project: (project) => {
        project.targets[1].sounds = [{ assetId: "sound1", dataFormat: "wav" }];
      },
    });
    const soundResponse = await sendTask(pwPage, missingSound.file, { id: 2 });
    expect(soundResponse.error).toContain("sound1.wav");
    expect(soundResponse.error).not.toContain(costumes[0]);
  });

  test("names an asset whose extension is in capitals or whose file is in a folder", async ({
    page: pwPage,
  }) => {
    const costumes = await costumeFileNames(tasks.testTask);
    // the first costume is the stage's, the second is the first costume of Sprite1
    const [assetId] = costumes[1].split(".");

    const capitals = changedTask(tasks.testTask, {
      project: (project) => {
        project.targets[1].costumes[0].dataFormat = "SVG";
      },
    });
    const capitalsResponse = await sendTask(pwPage, capitals.file, { id: 1 });
    expect(capitalsResponse.error).toContain(`${assetId}.SVG`);

    const inFolder = changedTask(tasks.testTask, {
      renameFiles: { [costumes[0]]: `assets/${costumes[0]}` },
    });
    const folderResponse = await sendTask(pwPage, inFolder.file, { id: 2 });
    expect(folderResponse.error).toContain(costumes[0]);
  });

  test("rejects a project without targets and one whose targets have no costumes with an error each", async ({
    page: pwPage,
  }) => {
    const noTargets = await sendTask(pwPage, createNoTargetsTask().file, {
      id: 1,
    });
    const noCostumes = await sendTask(
      pwPage,
      createNoCostumesOrSoundsTask().file,
      { id: 2 },
    );

    for (const response of [noTargets, noCostumes]) {
      expect(response.result).toBeUndefined();
      expect(response.error).toBe("The Scratch VM failed to load the project.");
    }
  });

  test("rejects a config file that is not json and keeps the task that was shown", async ({
    page: pwPage,
  }) => {
    const page = RpcPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file, { id: 1 });
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");

    const broken = changedTask(tasks.testTask, {
      rawFiles: { "crt.json": "{not json" },
    });
    const response = await sendTask(pwPage, broken.file, { id: 2 });

    expect(response.result).toBeUndefined();
    expect(response.error).toBe("The crt.json file is not valid JSON.");
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");
  });
});
