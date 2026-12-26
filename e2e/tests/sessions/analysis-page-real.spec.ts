import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  analysisPath,
  closeStudents,
  freshLesson,
  openAnalysed,
  realStudent,
  versions,
} from "./starred-solutions-helpers";
import {
  chooseSubtask,
  recordChartCircles,
  statementCounts,
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
  subtaskValue,
} from "./analysis-page-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("offers the stage and the sprites of a submitted Scratch solution and narrows the chart to one of them", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await recordChartCircles(page);
    await openAnalysed(page, baseURL!, lesson, student);

    await page.goto(`${baseURL}${analysisPath(lesson)}`);

    await expect(subtaskSelect(page)).toBeVisible();
    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveText(["Stage", "Sprite1"]);
    await page.keyboard.press("Escape");
    await expect.poll(() => statementCounts(page)).toEqual([1]);

    await chooseSubtask(page, "Stage");

    await expect(subtaskValue(page)).toHaveText("Stage");
    await expect.poll(() => statementCounts(page)).toEqual([0]);

    await chooseSubtask(page, "Sprite1");

    await expect(subtaskValue(page)).toHaveText("Sprite1");
    await expect.poll(() => statementCounts(page)).toEqual([1]);
  });
});
