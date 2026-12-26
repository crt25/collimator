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
import { expectRanges } from "./ast-walk-helpers";
import { subtaskSelect } from "./analysis-page-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the walk through real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("counts the nodes of a submitted Scratch solution", async ({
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
    await expectRanges(page, {
      statement: "1 - 1",
      expression: "1 - 1",
      condition: "0 - 0",
      loop: "0 - 0",
      functionDeclaration: "0 - 0",
    });
  });
});
