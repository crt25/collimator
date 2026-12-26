import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { cannotDecryptText } from "../classes/class-students-helpers";
import {
  expandButton,
  loadErrorText,
  modal,
  waitForLoads,
} from "../task/student-solution-view-helpers";
import { rewriteTask } from "../task/task-view-helpers";
import { showNames, startWithChoice } from "./student-names-helpers";
import {
  analysesBody,
  baseProgram,
  bodyOf,
  chooseFrench,
  chooseSubtask,
  components,
  fileOf,
  hashOf,
  ids,
  nearBase,
  nicknameFor,
  openSolutions,
  paneFiles,
  paneLoads,
  panes,
  shownIds,
  stranger,
  studentOf,
  taskFileOf,
  withLiteral,
} from "./dissimilar-solutions-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-solutions: the cards", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("names each card after an anonymous student with a nickname and no note", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), stranger()]),
    );

    for (const id of [1001, 1002]) {
      const name = page.getByText(nicknameFor(id), { exact: true });
      await expect(name).toHaveCount(1);
      await expect(name.locator("svg")).toHaveCount(0);
    }
    expect(nicknameFor(1001)).not.toBe(nicknameFor(1002));
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);
  });

  test("adds the note that the identity cannot be read to the nickname when the real names are switched on", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await startWithChoice(page, showNames);
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), stranger()]),
    );

    for (const id of [1001, 1002]) {
      const name = page.getByText(nicknameFor(id));
      await expect(name).toHaveCount(1);
      await expect(name.locator("svg title")).toHaveText(cannotDecryptText);
    }
  });

  test("shows the same name on both cards of one student and another name for another student", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody([
        studentOf(lesson, { id: 1001, ast: baseProgram(), solutionId: 1 }),
        studentOf(lesson, {
          id: 1001,
          ast: stranger(),
          solutionId: 2,
          latest: false,
        }),
        studentOf(lesson, { id: 1002, ast: baseProgram(), solutionId: 3 }),
      ]),
    );

    await expect(
      page.getByText(nicknameFor(1001), { exact: true }),
    ).toHaveCount(2);
    await expect(
      page.getByText(nicknameFor(1002), { exact: true }),
    ).toHaveCount(0);
  });

  test("shows the nickname of the language of the page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), stranger()]),
    );
    await expect(
      page.getByText(nicknameFor(1001), { exact: true }),
    ).toHaveCount(1);
    expect(nicknameFor(1001, "fr")).not.toBe(nicknameFor(1001));

    await chooseFrench(page);

    for (const id of [1001, 1002]) {
      await expect(
        page.getByText(nicknameFor(id, "fr"), { exact: true }),
      ).toHaveCount(1);
    }
    await expect(
      page.getByText(nicknameFor(1001), { exact: true }),
    ).toHaveCount(0);
  });

  test("shows the nickname and not the pseudonym of a student whose identity is stored, with or without the real names switched on", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const pseudonym = "bm90IGFuIGlkZW50aXR5";
    const body = (
      lesson: Parameters<typeof bodyOf>[0],
    ): ReturnType<typeof bodyOf> =>
      analysesBody([
        {
          ...studentOf(lesson, { id: 1001, ast: baseProgram() }),
          studentPseudonym: pseudonym,
          studentKeyPairId: 7,
        },
        studentOf(lesson, { id: 1002, ast: stranger() }),
      ]);
    await openSolutions(page, baseURL!, request, apiURL, body);

    const name = page.getByText(nicknameFor(1001), { exact: true });
    await expect(name).toHaveCount(1);
    await expect(name.locator("svg")).toHaveCount(0);
    await expect(page.getByText(pseudonym)).toHaveCount(0);
    const noted = page.getByText(nicknameFor(1001));

    await page.evaluate((stored) => {
      localStorage.setItem("anonymization", stored);
    }, showNames);
    await page.reload();

    await expect(noted.locator("svg title")).toHaveText(cannotDecryptText);
    await expect(page.getByText(pseudonym)).toHaveCount(0);
  });

  test("shows the file of the task and the file of the solution of its own card in each app, in English", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, lesson, sent } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => bodyOf(current, [baseProgram(), stranger()]),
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
      expect(load?.language).toBe("en");
    }
    expect(app.served.every((url) => /\/scratch\/show/.test(url))).toBe(true);
  });

  test("downloads the file of each shown solution once, the file of the task once, and no other file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, files, sent } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => bodyOf(lesson, [baseProgram(), nearBase(), stranger()]),
    );
    await expect
      .poll(async () => (await paneFiles(page, app)).filter(Boolean).length)
      .toBe(2);

    expect([...files.downloads].sort()).toEqual(
      [hashOf(sent, 1002), hashOf(sent, 1003)].sort(),
    );
    expect(files.taskDownloads()).toBe(1);
  });

  test("shows the error in the card whose solution cannot be downloaded and keeps the other card", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, sent } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => bodyOf(lesson, [baseProgram(), stranger()]),
      {
        prepare: ({ files, sent: answer }) => files.fail(hashOf(answer, 1001)),
      },
    );

    await expect(page.getByText(loadErrorText)).toHaveCount(1);
    await expect(panes(page)).toHaveCount(1);
    await expect
      .poll(() => paneFiles(page, app))
      .toEqual([fileOf(hashOf(sent, 1002))]);
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);
  });

  test("shows the error in every card when the file of the task cannot be downloaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => bodyOf(lesson, [baseProgram(), stranger()]),
      { prepare: ({ files }) => files.failTask() },
    );

    await expect(page.getByText(loadErrorText)).toHaveCount(2);
    await expect(panes(page)).toHaveCount(0);
    expect(app.served).toEqual([]);
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);
  });

  test("shows the unsupported application text in every card for a task type without an app", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => bodyOf(lesson, [baseProgram(), stranger()]),
      {
        prepare: ({ lesson }) =>
          rewriteTask(page, lesson.taskIds[0], (body) => {
            body.type = "OTHER";
          }).then(() => undefined),
      },
    );

    await expect(
      page.getByText(
        /The unsupported application type OTHER was selected \(Task id \d+\)\. Please report this issue\./,
      ),
    ).toHaveCount(2);
    await expect(panes(page)).toHaveCount(0);
    await expect(
      page.getByText(nicknameFor(1001), { exact: true }),
    ).toHaveCount(1);
  });

  test("opens the solution of a card in a dialog with the app in which it can be edited", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, sent } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => bodyOf(lesson, [baseProgram(), stranger()]),
    );
    await expect
      .poll(async () => (await paneFiles(page, app)).filter(Boolean).length)
      .toBe(2);

    await expandButton(page).nth(1).click();

    await expect(modal(page).dialog).toBeVisible();
    await expect(modal(page).title).toHaveText("View solution");
    await expect(modal(page).frame).toHaveCount(1);
    await waitForLoads(app, 2, 1);
    expect(app.requests("loadSubmission", 2).at(-1)?.submission).toBe(
      fileOf(hashOf(sent, 1002)),
    );
    expect(app.served.at(-1)).toMatch(/\/scratch\/solve/);
  });

  test("does not tell the dialog the chosen sub-task (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        bodyOf(lesson, [
          components("move", "say"),
          components("hide", "think"),
          components("stamp", "wait"),
        ]),
    );
    await chooseSubtask(page, "c1");
    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.subTaskId),
      )
      .toEqual(["c1", "c1"]);

    await expandButton(page).first().click();

    await expect(modal(page).dialog).toBeVisible();
    await waitForLoads(app, 2, 1);
    const inDialog = app.requests("loadSubmission", 2);
    expect(inDialog.at(-1)?.subTaskId).toBeUndefined();
  });

  test("closes the dialog and leaves the cards as they were", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => bodyOf(lesson, [baseProgram(), stranger()]),
    );
    await expect
      .poll(async () => (await paneFiles(page, app)).filter(Boolean).length)
      .toBe(2);
    await expandButton(page).first().click();
    await expect(modal(page).dialog).toBeVisible();

    await modal(page).cancel.click();

    await expect(modal(page).dialog).toBeHidden();
    await expect(panes(page)).toHaveCount(2);
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);
  });

  test("loads the solutions into the apps again in the new language", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => bodyOf(lesson, [baseProgram(), withLiteral("20")]),
    );
    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.language),
      )
      .toEqual(["en", "en"]);

    await chooseFrench(page);

    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.language),
      )
      .toEqual(["fr", "fr"]);
  });
});
