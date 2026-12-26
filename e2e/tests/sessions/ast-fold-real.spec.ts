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
import { chooseSubtask, expectRanges } from "./ast-walk-helpers";
import {
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
} from "./analysis-page-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the sub-tasks of a real solution", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("leaves nothing for the stage and everything for the sprite of a submitted Scratch solution", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await openAnalysed(page, baseURL!, lesson, student);
    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    await expect(subtaskSelect(page)).toBeVisible();
    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveText(["Stage", "Sprite1"]);
    await subtaskOptions(page).first().click();
    await expectRanges(page, { statement: "0 - 0", expression: "0 - 0" });

    await chooseSubtask(page, "Sprite1");

    await expectRanges(page, { statement: "1 - 1", expression: "1 - 1" });
  });
});
