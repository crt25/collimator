import { Browser, Page } from "@playwright/test";
import JSZip from "jszip";
import { expect, test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { adminUser } from "../../setup/seeding/user";
import { createClass } from "../classes/class-management";
import { JoinAnonymousSessionPageModel } from "../sessions/join-anonymous-session-page-model";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import { createSession } from "../sessions/session-management";
import { SolveTaskPageModel } from "../sessions/solve-task-page-model";
import variableLocks, {
  lockStates,
  variableIds,
} from "../sessions/tasks/scratch/variable-locks";
import { ScratchEditorFramePageModel } from "./scratch-editor-frame-page-model";
import { createTask } from "./task-management";
import { TaskFormPageModel } from "./task-form-page-model";
import { getTasksControllerDownloadOneV0Url } from "@/api/collimator/generated/endpoints/tasks/tasks";

/*
 * Task variables that are hidden from students or locked (CRT-490). The lock state of every
 * variable is kept in the crt.json of the task file. These are the journeys that went wrong
 * before: what a teacher and a student see after saving, reloading and saving again.
 *
 * Serial: the task, the class and the session are made once and every journey uses them.
 */

const hiddenSymbol = "🔒";
const sharedSymbol = "🔓";
const freeSymbol = "✍️";

let taskId = -1;
let sessionLink = "";

/** A task file is a zip archive, the config is one of its files. */
const readCrtConfig = async (
  taskFile: Buffer,
): Promise<{
  lockStateByVariableId: { [variableId: string]: string };
}> => {
  const zip = await JSZip.loadAsync(taskFile);

  return JSON.parse(await zip.file("crt.json")!.async("string"));
};

/**
 * Opens the detail page of the task and its edit modal. Returns the task file that the
 * backend sent: the response is awaited from before the navigation, the page may ask for
 * the file as soon as it loads.
 */
const openEditModal = async (
  page: Page,
  baseURL: string,
): Promise<{ form: TaskFormPageModel; taskFile: Buffer }> => {
  const downloadPath = getTasksControllerDownloadOneV0Url(taskId);
  const responsePromise = page.waitForResponse(
    (r) => r.url().includes(downloadPath) && r.request().method() === "GET",
  );

  await page.goto(`${baseURL}/task/${taskId}/detail`);

  const form = await TaskFormPageModel.create(page);

  await form.openEditTaskModal();

  const response = await responsePromise;

  // the body of the page's own request cannot be read, so the stored file is asked for again
  // with the same credentials
  const authorization = await response.request().headerValue("authorization");
  const stored = await page.request.get(response.url(), {
    headers: authorization ? { authorization } : {},
  });
  const taskFile = await stored.body();

  expect(
    taskFile.subarray(0, 2).toString("latin1"),
    `the stored task is not a zip, status ${stored.status()}`,
  ).toBe("PK");

  return { form, taskFile };
};

/**
 * A free variable has rename and delete in its menu. This shows that a menu can be read at all,
 * so that the empty menu of a shared variable is a result and not a menu that is slow to open.
 */
const expectMenuWithRenameAndDelete = async (
  editor: ScratchEditorFramePageModel,
  variableId: string,
): Promise<void> => {
  const entries = await editor.contextMenuOf(editor.reporterById(variableId));

  expect(entries.some((entry) => /rename/i.test(entry))).toBe(true);
  expect(entries.some((entry) => /delete/i.test(entry))).toBe(true);
};

const openStudentSolvePage = async (
  browser: Browser,
  link: string,
): Promise<{ page: Page; close: () => Promise<void> }> => {
  const context = await browser.newContext({});
  const page = await context.newPage();

  await page.goto(link);

  const join = await JoinAnonymousSessionPageModel.create(page);

  await join.joinSession();
  await page.waitForURL(/\/class\/\d+\/session\/\d+\/task\/\d+\/solve/);

  return { page, close: () => context.close() };
};

test.describe.serial("task variable locks", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("preparation: a teacher saves a task with a hidden, a shared and a free variable", async ({
    page,
    baseURL,
  }) => {
    taskId = await createTask(baseURL!, page, {
      title: "Variable locks",
      description: "A task with locked variables.",
      template: variableLocks,
    }).then((r) => r.id);

    const classId = await createClass(baseURL!, page, {
      name: "variable locks class",
      teacherId: adminUser.id,
    }).then((r) => r.id);

    const { id: sessionId } = await createSession(baseURL!, page, {
      classId,
      name: "variable locks session",
      description: "A description.",
      taskIds: [taskId],
      isAnonymous: true,
    });

    await page.goto(`${baseURL}/class/${classId}/session`);

    const sessionList = await SessionListPageModel.create(page);
    sessionLink = await sessionList.getSessionLink(sessionId);
  });

  test.describe("/task/[taskId]/detail as a teacher", () => {
    // A
    test("shows a teacher all variables with their lock buttons and lets them edit, as after the first save", async ({
      page,
      baseURL,
    }) => {
      await openEditModal(page, baseURL!);

      const editor = await ScratchEditorFramePageModel.create(page);

      await editor.openVariablesCategory();

      // a teacher is not blocked like a student: the hidden variable is there too
      await expect(editor.reporterById(variableIds.hidden)).toHaveCount(1);
      await expect(editor.reporterById(variableIds.shared)).toHaveCount(1);
      await expect(editor.reporterById(variableIds.free)).toHaveCount(1);

      await expect(editor.lockButton(variableIds.hidden)).toHaveText(
        hiddenSymbol,
      );
      await expect(editor.lockButton(variableIds.shared)).toHaveText(
        sharedSymbol,
      );
      await expect(editor.lockButton(variableIds.free)).toHaveText(freeSymbol);

      // and can rename and delete all of them
      for (const id of Object.values(variableIds)) {
        const entries = await editor.contextMenuOf(editor.reporterById(id));

        expect(entries.some((entry) => /rename/i.test(entry))).toBe(true);
        expect(entries.some((entry) => /delete/i.test(entry))).toBe(true);
      }
    });

    // B
    test("saves the same lock states when the teacher saves the reloaded task again", async ({
      page,
      baseURL,
    }) => {
      const first = await openEditModal(page, baseURL!);
      const before = await readCrtConfig(first.taskFile);

      // what the teacher saved first
      expect(before.lockStateByVariableId).toMatchObject(lockStates);

      await ScratchEditorFramePageModel.create(page);
      await first.form.saveTask();

      // the stored task is only the second one when the save request went through
      const saved = page.waitForResponse(
        (r) =>
          r.request().method() !== "GET" &&
          r.url().includes(`/tasks/${taskId}`),
      );

      await first.form.submitButton.click();
      expect((await saved).ok()).toBe(true);
      await expect(first.form.submitButton).toBeDisabled();

      const second = await openEditModal(page, baseURL!);
      const after = await readCrtConfig(second.taskFile);

      expect(after).toEqual(before);
    });
  });

  test.describe("/class/[classId]/session/[sessionId]/task/[taskId]/solve as a student", () => {
    // C
    test("blocks the variables for a student as configured", async ({
      browser,
    }) => {
      const { page, close } = await openStudentSolvePage(browser, sessionLink);

      try {
        const editor = await ScratchEditorFramePageModel.create(page);

        await editor.openVariablesCategory();

        await expect(editor.reporterById(variableIds.free)).toHaveCount(1);
        await expect(editor.reporterById(variableIds.shared)).toHaveCount(1);
        // hidden: neither in the palette nor with a lock button
        await expect(editor.reporterById(variableIds.hidden)).toHaveCount(0);
        await expect(
          editor.frame.locator("g.variable-lock-button"),
        ).toHaveCount(0);

        // free can be renamed and deleted, shared cannot
        await expectMenuWithRenameAndDelete(editor, variableIds.free);
        expect(
          await editor.contextMenuOf(editor.reporterById(variableIds.shared)),
        ).toEqual([]);
      } finally {
        await close();
      }
    });

    // D
    test("keeps the variables blocked for a student who saved and reloads", async ({
      browser,
    }) => {
      const { page, close } = await openStudentSolvePage(browser, sessionLink);

      try {
        const solve = SolveTaskPageModel.create(page);
        const editor = await ScratchEditorFramePageModel.create(page);

        await editor.openVariablesCategory();
        await editor.makeVariable("mine");
        await expect(editor.reporterByName("mine")).toHaveCount(1);

        await solve.submit();
        await page.reload();

        const reloaded = await ScratchEditorFramePageModel.create(page);

        await reloaded.openVariablesCategory();

        // the progress is back ...
        await expect(reloaded.reporterByName("mine")).toHaveCount(1);
        // ... and the locks of the task still hold
        await expect(reloaded.reporterById(variableIds.free)).toHaveCount(1);
        await expect(reloaded.reporterById(variableIds.shared)).toHaveCount(1);
        await expect(reloaded.reporterById(variableIds.hidden)).toHaveCount(0);
        await expect(
          reloaded.frame.locator("g.variable-lock-button"),
        ).toHaveCount(0);
        await expectMenuWithRenameAndDelete(reloaded, variableIds.free);
        expect(
          await reloaded.contextMenuOf(
            reloaded.reporterById(variableIds.shared),
          ),
        ).toEqual([]);
      } finally {
        await close();
      }
    });
  });
});
