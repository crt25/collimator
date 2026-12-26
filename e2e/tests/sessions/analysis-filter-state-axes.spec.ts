import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseOption,
  clickAxisStrip,
  clickSplitCross,
  groupHeadings,
  openStudents,
  readDrawn,
  selectValue,
  type Student,
} from "./analysis-filter-state-helpers";

/** Four students: 1 to 4 statements and 3 to 0 passed tests, one point each. */
const four: Student[] = [
  { statements: 1, tests: [true, true, true] },
  { statements: 2, tests: [true, true, false] },
  { statements: 3, tests: [true, false, false] },
  { statements: 4, tests: [false, false, false] },
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the axes and the groups", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts with the statements on the x axis, the passed tests on the y axis and one group", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);

    await expect(selectValue(page, "analysis-x-axis")).toHaveText("Statement");
    await expect(selectValue(page, "analysis-y-axis")).toHaveText(
      "Passed Tests",
    );
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
  });

  test("adds a split line with a click below the plot and removes it with the cross under the line", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const points = await readDrawn(page);
    const between = (points[1].x + points[2].x) / 2;

    await clickAxisStrip(page, between);

    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);

    await clickSplitCross(page, between);

    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
  });

  test("changes only the axis chosen, and clears the splits, when it is not the axis of the other dimension", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const points = await readDrawn(page);
    await clickAxisStrip(page, (points[1].x + points[2].x) / 2);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);

    await chooseOption(page, "analysis-x-axis", "loop");

    await expect(selectValue(page, "analysis-x-axis")).toHaveText("Loop");
    await expect(selectValue(page, "analysis-y-axis")).toHaveText(
      "Passed Tests",
    );
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
  });

  test("swaps the two axes, and keeps the splits, when the axis of the other dimension is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const points = await readDrawn(page);
    await clickAxisStrip(page, (points[1].x + points[2].x) / 2);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);

    await chooseOption(page, "analysis-x-axis", "test");

    await expect(selectValue(page, "analysis-x-axis")).toHaveText(
      "Passed Tests",
    );
    await expect(selectValue(page, "analysis-y-axis")).toHaveText("Statement");
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
  });
});
