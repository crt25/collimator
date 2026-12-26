import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { waitForAnalysis } from "../task/submission-list-helpers";
import {
  closeStudents,
  freshLesson,
  openAnalysed,
  analysisPath,
  realStudent,
  versions,
} from "./starred-solutions-helpers";
import { placesAfter, recordPicture } from "./chart-tooltip-helpers";
import { groupHeadings, groupsOf } from "./chart-axes-helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";
import { clickYStrip } from "./chart-rendering-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: split lines through real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("puts two real solutions in two groups with a horizontal split line between their passed tests and keeps them together with a vertical line beside them", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const passing = await realStudent(browser, lesson, await versions.first());
    const failing = await realStudent(browser, lesson, await versions.second());
    const both = [passing.nickname, failing.nickname];
    await recordPicture(page);
    await openAnalysed(page, baseURL!, lesson, passing);
    await waitForAnalysis(page, lesson, failing.studentId, failing.hash);
    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    // the two solutions have the same number of statements: one above the other
    const [lower, upper] = await placesAfter(page, 2);
    await expect(groupHeadings(page)).toHaveCount(1);
    await expect
      .poll(async () => (await groupsOf(page, both))["A"])
      .toHaveLength(2);

    await clickAxisStrip(page, Math.round(lower.x + 60));

    // both lie left of the line: still one group
    await expect(groupHeadings(page)).toHaveCount(1);

    await clickYStrip(page, Math.round((lower.y + upper.y) / 2));

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect
      .poll(async () =>
        Object.values(await groupsOf(page, both)).map((group) => group.length),
      )
      .toEqual([1, 1]);
  });
});
