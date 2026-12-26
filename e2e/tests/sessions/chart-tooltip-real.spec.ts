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
  cards,
  clickEntry,
  hover,
  placesAfter,
  readBox,
  recordPicture,
} from "./chart-tooltip-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the tooltip of real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the nickname, the group and the values of two real students and adds the clicked one to the comparison", async ({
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
    const [lower, upper] = await placesAfter(page, 2);

    await hover(page, upper);
    const top = (await readBox(page)).points[0];
    await hover(page, lower);
    await expect
      .poll(async () => (await readBox(page)).points[0].y[1])
      .not.toBe(top.y[1]);
    const bottom = (await readBox(page)).points[0];

    expect(top.x[0]).toBe("Statement");
    expect(top.y[0]).toBe("Passed Tests");
    expect(top.x[1]).toBe(bottom.x[1]);
    expect(Number(top.y[1])).toBeGreaterThan(Number(bottom.y[1]));
    expect(top.groups[0]).toEqual({
      name: "A",
      references: null,
      students: { count: "1", titles: [passing.nickname] },
    });
    expect(bottom.groups[0].students?.titles).toEqual([failing.nickname]);

    await clickEntry(page, upper, passing.nickname);

    await expect(cards(page)).toHaveCount(1);
    await expect(
      page.getByRole("heading", { name: passing.nickname }),
    ).toBeVisible();
  });
});
