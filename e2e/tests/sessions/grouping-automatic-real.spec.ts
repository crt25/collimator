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
  expectContents,
  groupHeadings,
  switchOn,
} from "./grouping-automatic-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the automatic groups of real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("puts two submitted solutions into the single group A when the backend sends no reference solution", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const first = await realStudent(browser, lesson, await versions.first());
    const second = await realStudent(browser, lesson, await versions.second());
    await openAnalysed(page, baseURL!, lesson, first);
    await openAnalysed(page, baseURL!, lesson, second);
    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    await expect(groupHeadings(page)).toHaveCount(1);

    await switchOn(page);

    await expectContents(page, {
      A: { students: [first.nickname, second.nickname] },
    });
  });
});
