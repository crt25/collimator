import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { waitForAnalysis } from "../task/submission-list-helpers";
import {
  analysisPath,
  closeStudents,
  freshLesson,
  openAnalysed,
  realStudent,
  versions,
} from "./starred-solutions-helpers";
import {
  legendOf,
  looksOf,
  readPicture,
  recordPicture,
} from "./chart-points-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the points of real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("draws a green point for a student whose tests all pass and a red one for a student whose test fails", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const passing = await realStudent(browser, lesson, await versions.first());
    const failing = await realStudent(browser, lesson, await versions.second());
    await recordPicture(page);
    await openAnalysed(page, baseURL!, lesson, passing);
    await waitForAnalysis(page, lesson, failing.studentId, failing.hash);

    await page.goto(`${baseURL}${analysisPath(lesson)}`);

    // both programs have the same size: the points stand one above the other
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["red pattern", "green"]);
    const picture = await readPicture(page);
    expect(picture.circles.map((circle) => circle.r)).toEqual([8, 8]);
    expect(picture.circles[0].x).toBe(picture.circles[1].x);
    expect(legendOf(picture)).toEqual(["All tests pass", "No test passes"]);
  });
});
