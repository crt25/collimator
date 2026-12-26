/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { loadErrorText } from "../task/student-solution-view-helpers";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  analysesBody,
  cardOf,
  chooseFrench,
  chooseOption,
  chooseSubtask,
  comparisonTag,
  fileOf,
  groupHeadings,
  loadsOf,
  modal,
  nicknameFor,
  openComparison,
  referenceAnalysis,
  students,
  taskFileOf,
  toggleGrouping,
  waitForDownloads,
  waitForShown,
} from "./code-comparison-helpers";

/** The button over the app of a card which opens the viewer. */
const expandOf = (page: Page, name: string) =>
  cardOf(page, name).locator("iframe").locator("xpath=../../button");

const footerOf = async (page: Page, name: string) => {
  await expandOf(page, name).click();
  await expect(modal(page).dialog).toBeVisible();

  return modal(page).dialog;
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the app and the viewer of a card", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the axes of the chart and the values of the solution in the footer of the viewer", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(
          students(lesson, [
            { statements: 3, tests: [true, true, false] },
            { statements: 7, tests: [true, false, false] },
          ]),
        ),
    );
    await comparisonTag(page, nicknameFor(1002)).click();
    await waitForShown(app, 1);

    const dialog = await footerOf(page, nicknameFor(1002));

    await expect(dialog).toContainText("Statement: 7");
    await expect(dialog).toContainText("Passed Tests: 1");
  });

  test("follows the chosen axes in the labels and the values of the footer", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(
          students(lesson, [
            { statements: 3, tests: [true, true, false] },
            { statements: 7, tests: [true, false, false] },
          ]),
        ),
    );
    await comparisonTag(page, nicknameFor(1002)).click();
    await waitForShown(app, 1);
    await chooseOption(page, "analysis-x-axis", "test");
    await chooseOption(page, "analysis-y-axis", "statement");

    const dialog = await footerOf(page, nicknameFor(1002));

    await expect(dialog).toContainText("Passed Tests: 1");
    await expect(dialog).toContainText("Statement: 7");
    const text = (await dialog.innerText()).replace(/\s+/g, " ");
    expect(text.indexOf("Passed Tests: 1")).toBeLessThan(
      text.indexOf("Statement: 7"),
    );
  });

  test("shows the values of the point of the group, not of the solution, in the footer when the groups are automatic (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(
          students(lesson, [
            { statements: 1, tests: [true, true, true], starred: true },
            { statements: 2, tests: [true, true, false] },
            { statements: 29, tests: [true, false, false], starred: true },
            { statements: 30, tests: [false, false, false] },
          ]),
        ),
    );
    await toggleGrouping(page);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    await comparisonTag(page, nicknameFor(1002)).click();
    await waitForShown(app, 1);

    const dialog = await footerOf(page, nicknameFor(1002));

    await expect(dialog).toContainText("Statement: 1.5");
    await expect(dialog).toContainText("Passed Tests: 2.5");
  });

  test("hands the app the whole solution although a sub-task is chosen (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(
          students(lesson, [
            {
              statements: 0,
              parts: [
                { component: "Stage", statements: 2 },
                { component: "Sprite1", statements: 3 },
              ],
            },
          ]),
        ),
    );
    await chooseSubtask(page, "Sprite1");
    await expect(
      page.getByTestId("select-subtask").locator("[data-part='value-text']"),
    ).toHaveText("Sprite1");

    await comparisonTag(page, nicknameFor(1001)).click();

    await waitForShown(app, 1);
    expect(loadsOf(app)).toHaveLength(1);
    expect(loadsOf(app)[0].subTaskId).toBeUndefined();
  });

  test("labels the headings in French and tells the apps the language again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, sent } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(students(lesson, [{ statements: 1 }]), [
          referenceAnalysis(lesson, {
            parts: [{ statements: 1 }],
            initial: true,
          }),
        ]),
    );
    await comparisonTag(page, nicknameFor(1001)).click();
    await waitForShown(app, 1);
    expect(loadsOf(app)[0].language).toBe("en");

    await chooseFrench(page);

    await expect(
      page.getByRole("heading", { name: "Comparaison", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /^Groupe : ?A$/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Solutions des élèves", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Solutions de référence",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toHaveText("Ajouter à la vitrine");
    await expect.poll(() => loadsOf(app).length).toBe(2);
    expect(loadsOf(app)[1].language).toBe("fr");
    expect(loadsOf(app)[1].submission).toBe(
      fileOf(sent.studentAnalyses[0].solutionHash),
    );
    expect(loadsOf(app)[1].task).toBe(loadsOf(app)[0].task);
  });

  test("shows the error in the card whose solution file cannot be downloaded and leaves the other cards alone", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, files, sent } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(students(lesson, [{ statements: 1 }, { statements: 2 }])),
    );
    files.fail(sent.studentAnalyses[0].solutionHash);

    await comparisonTag(page, nicknameFor(1001)).click();
    await comparisonTag(page, nicknameFor(1002)).click();

    const broken = cardOf(page, nicknameFor(1001));
    const sound = cardOf(page, nicknameFor(1002));
    await expect(broken.getByText(loadErrorText)).toBeVisible();
    await expect(broken.locator("iframe")).toHaveCount(0);
    await expect(sound.locator("iframe")).toHaveCount(1);
    await expect(sound.getByText(loadErrorText)).toHaveCount(0);
    await waitForShown(app, 1);
    expect(loadsOf(app)).toHaveLength(1);
    expect(loadsOf(app)[0].submission).toBe(
      fileOf(sent.studentAnalyses[1].solutionHash),
    );
    await expect(
      broken.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toBeVisible();
  });

  test("shows the error in every card when the file of the task cannot be downloaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, files } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(students(lesson, [{ statements: 1 }, { statements: 2 }])),
    );
    files.failTask();

    await comparisonTag(page, nicknameFor(1001)).click();
    await comparisonTag(page, nicknameFor(1002)).click();

    await expect(page.getByText(loadErrorText)).toHaveCount(2);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("shows a spinner in the card while the file of the solution loads, and the app when it has arrived", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, files, sent, lesson } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => analysesBody(students(current, [{ statements: 1 }])),
    );
    const release = files.hold(sent.studentAnalyses[0].solutionHash);

    await comparisonTag(page, nicknameFor(1001)).click();

    const card = cardOf(page, nicknameFor(1001));
    await waitForDownloads(files, 1);
    await expect(card.locator(".p-progress-spinner")).toBeVisible();
    await expect(card.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);

    release();

    await expect(card.locator("iframe")).toHaveCount(1);
    await expect(card.locator(".p-progress-spinner")).toHaveCount(0);
    await waitForShown(app, 1);
    expect(loadsOf(app)[0].task).toBe(taskFileOf(lesson.taskIds[0]));
    expect(loadsOf(app)[0].submission).toBe(
      fileOf(sent.studentAnalyses[0].solutionHash),
    );
  });
});
