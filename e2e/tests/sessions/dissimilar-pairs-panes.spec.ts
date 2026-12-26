import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  expandButton,
  loadErrorText,
  modal,
} from "../task/student-solution-view-helpers";
import { rewriteTask } from "../task/task-view-helpers";
import { taskFileOf } from "./code-comparison-helpers";
import {
  baseProgram,
  bodyOf,
  fileOf,
  hashOf,
  ids,
  nicknameFor,
  openPairs,
  paneFiles,
  paneLoads,
  pair,
  shownPairs,
  withLiteral,
} from "./dissimilar-pairs-helpers";

const twoPrograms =
  () =>
  (lesson: Parameters<typeof bodyOf>[0]): ReturnType<typeof bodyOf> =>
    bodyOf(lesson, [baseProgram(), withLiteral("20")]);

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs: the panes", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the file of the task and the file of the solution of its own side in each pane", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, lesson, sent } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      twoPrograms(),
    );

    await expect
      .poll(async () => (await paneFiles(page, app)).filter(Boolean).length)
      .toBe(2);
    expect(await paneFiles(page, app)).toEqual([
      fileOf(hashOf(sent, 1001)),
      fileOf(hashOf(sent, 1002)),
    ]);
    for (const load of await paneLoads(page, app)) {
      expect(load?.task).toBe(taskFileOf(lesson.taskIds[0]));
    }
  });

  test("shows the error in the pane whose solution cannot be downloaded and keeps the other pane and the names", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, sent } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      twoPrograms(),
      {
        prepare: ({ files, sent: answer }) => files.fail(hashOf(answer, 1001)),
      },
    );

    await expect(page.getByText(loadErrorText)).toHaveCount(1);
    await expect(page.locator("iframe")).toHaveCount(1);
    await expect
      .poll(() => paneFiles(page, app))
      .toEqual([fileOf(hashOf(sent, 1002))]);
    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);
  });

  test("shows the error in every pane when the file of the task cannot be downloaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      twoPrograms(),
      {
        prepare: ({ files }) => files.failTask(),
      },
    );

    await expect(page.getByText(loadErrorText)).toHaveCount(2);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);
  });

  test("opens the solution of a pane in a dialog with the same file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, sent } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      twoPrograms(),
    );
    await expect
      .poll(async () => (await paneFiles(page, app)).filter(Boolean).length)
      .toBe(2);

    await expandButton(page).nth(1).click();

    await expect(modal(page).dialog).toBeVisible();
    await expect(modal(page).title).toHaveText("View solution");
    await expect(modal(page).frame).toHaveCount(1);
    await expect.poll(() => app.documents().length).toBeGreaterThanOrEqual(3);
    const inDialog = app.requests("loadSubmission").at(-1);
    expect(inDialog?.submission).toBe(fileOf(hashOf(sent, 1002)));
  });

  test("shows the unsupported application text in every pane for a task type without an app", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, twoPrograms(), {
      prepare: ({ lesson }) =>
        rewriteTask(page, lesson.taskIds[0], (body) => {
          body.type = "OTHER";
        }).then(() => undefined),
    });

    await expect(
      page.getByText(
        /The unsupported application type OTHER was selected \(Task id \d+\)/,
      ),
    ).toHaveCount(2);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(
      page.getByText(nicknameFor(1001), { exact: true }),
    ).toHaveCount(1);
  });
});
