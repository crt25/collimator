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
  hover,
  placesAfter,
  readBox,
  recordPicture,
} from "./chart-tooltip-helpers";
import { axisText, chooseOption } from "./chart-axes-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the axes of real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("puts two real solutions at their statements and passed tests, and swaps the numbers with the axes", async ({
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
    await expect(axisText(page, "x")).toHaveText("Statement");
    await expect(axisText(page, "y")).toHaveText("Passed Tests");
    const [lower, upper] = await placesAfter(page, 2);
    await hover(page, upper);
    const top = (await readBox(page)).points[0];
    await hover(page, lower);
    await expect
      .poll(async () => (await readBox(page)).points[0].y[1])
      .not.toBe(top.y[1]);
    const bottom = (await readBox(page)).points[0];
    expect([top.x[0], top.y[0]]).toEqual(["Statement", "Passed Tests"]);
    expect(Number(top.x[1])).toBeGreaterThan(0);
    expect(top.x[1]).toBe(bottom.x[1]);
    expect(Number(top.y[1])).toBeGreaterThan(Number(bottom.y[1]));

    await chooseOption(page, "analysis-x-axis", "test");

    await expect(axisText(page, "x")).toHaveText("Passed Tests");
    await expect(axisText(page, "y")).toHaveText("Statement");
    const places = await placesAfter(page, 2);
    const seen = [];
    for (const place of places) {
      await page.mouse.move(1, 1);
      await hover(page, place);
      seen.push((await readBox(page)).points[0]);
    }
    expect(seen.map((point) => [point.x[0], point.y[0]])).toEqual([
      ["Passed Tests", "Statement"],
      ["Passed Tests", "Statement"],
    ]);
    expect(seen.map((point) => [point.x[1], point.y[1]]).sort()).toEqual(
      [
        [top.y[1], top.x[1]],
        [bottom.y[1], bottom.x[1]],
      ].sort(),
    );
  });
});
