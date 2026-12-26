import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { routeBridgeApp } from "../task/embedded-app-bridge-helpers";
import { storedText, taskText } from "../task/student-solution-view-helpers";
import {
  analysisPath,
  closeStudents,
  freshLesson,
  openAnalysed,
  realStudent,
  versions,
} from "./starred-solutions-helpers";
import {
  cardNames,
  cardOf,
  comparisonTag,
  loadsOf,
  waitForShown,
} from "./code-comparison-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the comparison of real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("loads the task and the stored file of a student who submitted into the card, and stars the solution through the server", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await openAnalysed(page, baseURL!, lesson, student);
    const app = await routeBridgeApp(page);

    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    await comparisonTag(page, student.nickname).click();

    await expect.poll(() => cardNames(page)).toEqual([student.nickname]);
    await waitForShown(app, 1);
    const [load] = loadsOf(app);
    expect(load.submission).toBe(
      await storedText(request, apiURL, lesson, student.hash),
    );
    expect(load.task).toBe(await taskText(request, apiURL, lesson.taskIds[0]));
    expect(loadsOf(app)).toHaveLength(1);
    const star = cardOf(page, student.nickname).locator(
      "[data-testid^='star-analysis-']",
    );
    await expect(star).toHaveText("Add to showcase");

    await star.click();

    await expect(star).toHaveText("Remove from showcase");
    await expect(
      comparisonTag(page, student.nickname).locator("svg"),
    ).toHaveCount(1);
    await page.reload();
    await comparisonTag(page, student.nickname).click();
    await expect(
      cardOf(page, student.nickname).locator("[data-testid^='star-analysis-']"),
    ).toHaveText("Remove from showcase");
  });
});
