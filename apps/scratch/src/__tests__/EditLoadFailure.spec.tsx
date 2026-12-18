import { test, expect } from "playwright-test-coverage";
import { defineCustomMessageEvent } from "./mock-message-event";
import {
  buildTask,
  getSavedCrtConfig,
  loadSubmissionFile,
  loadTaskFile,
  openRoute,
} from "./lock-state-helpers";
import { EditTaskPage } from "./page-objects/edit-task";
import type { Page } from "playwright/test";

class EditPage extends EditTaskPage {
  constructor(page: Page) {
    super(page);
  }
}

const locks = { orig: "hidden" } as const;

const openTask = async (page: Page): Promise<Buffer> => {
  const task = await buildTask({
    variables: { Sprite1: { orig: ["secret", 1] } },
    crt: { lockStateByVariableId: locks },
  });

  await loadTaskFile(page, task);

  return task;
};

test.describe("/edit when a load fails", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);
    await openRoute(page, baseURL!, "edit");
  });

  test("keeps the blocks and lock states of the open task when loading a task fails", async ({
    page,
  }) => {
    const editor = new EditPage(page);

    await openTask(page);
    await expect(editor.blocksOfCurrentTarget.first()).toBeVisible();
    const before = await editor.blocksOfCurrentTarget.count();

    const answer = await loadTaskFile(
      page,
      await buildTask({ crt: "{not json" }),
    );

    expect(answer.error).toEqual(expect.any(String));

    // saving goes through the VM, so a project that is cleared a moment after the answer shows
    expect((await getSavedCrtConfig(page)).lockStateByVariableId.orig).toBe(
      "hidden",
    );
    await expect(editor.blocksOfCurrentTarget).toHaveCount(before);
  });

  test("answers with an error when loading a submission fails", async ({
    page,
  }) => {
    const task = await openTask(page);

    const answer = await loadSubmissionFile(page, task, "{not json");

    expect(answer.error).toEqual(expect.any(String));
  });

  test("keeps the open task, its blocks and its lock states when loading a submission fails", async ({
    page,
  }) => {
    const editor = new EditPage(page);
    const task = await openTask(page);
    await expect(editor.blocksOfCurrentTarget.first()).toBeVisible();
    const before = await editor.blocksOfCurrentTarget.count();

    await loadSubmissionFile(page, task, "{not json");

    await expect(editor.blocksOfCurrentTarget).toHaveCount(before);
    expect((await getSavedCrtConfig(page)).lockStateByVariableId.orig).toBe(
      "hidden",
    );
  });
});
