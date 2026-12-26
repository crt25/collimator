/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseOption,
  groupHeadings,
  groupsOf,
  nicknameFor,
  axisText,
} from "./chart-axes-helpers";
import {
  clickYStrip,
  openWithLines,
  plotOf,
  readLines,
  readPicture,
  splitsOf,
  type Student,
} from "./chart-rendering-helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";

/** Four students: 1 to 4 statements and 3 to 0 passed tests, one point each. */
const four: Student[] = [
  { statements: 1, tests: [true, true, true] },
  { statements: 2, tests: [true, true, false] },
  { statements: 3, tests: [true, false, false] },
  { statements: 4, tests: [false, false, false] },
];
const names = four.map((_, index) => nicknameFor(1001 + index));

type Page = Parameters<typeof clickYStrip>[0];

/** The circles of the picture from the left to the right, once all are drawn. */
const circles = async (page: Page) => {
  await expect
    .poll(async () => (await readPicture(page)).circles.length)
    .toBe(four.length);

  return [...(await readPicture(page)).circles].sort((a, b) => a.x - b.x);
};

/** How the only split line runs: up and down, across, or there is not exactly one. */
const orientation = async (
  page: Page,
): Promise<"vertical" | "horizontal" | "other"> => {
  const lines = await splitsOf(page);
  if (lines.length !== 1) {
    return "other";
  }
  const [line] = lines;
  const plot = plotOf((await readLines(page)).lines);
  const width = line.x2 - line.x1;
  const height = line.y2 - line.y1;
  if (width === 0 && Math.abs(height - (plot.bottom - plot.top)) <= 2) {
    return "vertical";
  }
  if (height === 0 && Math.abs(width - (plot.right - plot.left)) <= 2) {
    return "horizontal";
  }

  return "other";
};

const expectOrientation = (
  page: Page,
  want: "vertical" | "horizontal",
): Promise<void> => expect.poll(() => orientation(page)).toBe(want);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the split lines when the axes change", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("turns a horizontal split line into a vertical one, with the same students in the same groups, when the axes swap", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, four);
    const [, second, third] = await circles(page);
    await clickYStrip(page, (second.y + third.y) / 2);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    await expectOrientation(page, "horizontal");
    const before = await groupsOf(page, names);
    expect(Object.values(before).map((group) => group.length)).toEqual([2, 2]);

    await chooseOption(page, "analysis-x-axis", "test");

    await expect(axisText(page, "x")).toHaveText("Passed Tests");
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    expect(await groupsOf(page, names)).toEqual(before);
    await expectOrientation(page, "vertical");
  });

  test("turns a vertical split line into a horizontal one, with the same students in the same groups, when the axes swap", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, four);
    const [, second, third] = await circles(page);
    await clickAxisStrip(page, (second.x + third.x) / 2);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    await expectOrientation(page, "vertical");
    const before = await groupsOf(page, names);
    expect(Object.values(before).map((group) => group.length)).toEqual([2, 2]);

    await chooseOption(page, "analysis-y-axis", "statement");

    await expect(axisText(page, "y")).toHaveText("Statement");
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    expect(await groupsOf(page, names)).toEqual(before);
    await expectOrientation(page, "horizontal");
  });

  test("keeps the split line where it was after two swaps", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, four);
    const [, second, third] = await circles(page);
    await clickAxisStrip(page, (second.x + third.x) / 2);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    await expectOrientation(page, "vertical");
    const [line] = await splitsOf(page);
    const before = await groupsOf(page, names);

    await chooseOption(page, "analysis-x-axis", "test");
    await expect(axisText(page, "x")).toHaveText("Passed Tests");
    await expectOrientation(page, "horizontal");
    await chooseOption(page, "analysis-x-axis", "statement");

    await expect(axisText(page, "x")).toHaveText("Statement");
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    expect(await groupsOf(page, names)).toEqual(before);
    await expectOrientation(page, "vertical");
    const [again] = await splitsOf(page);
    expect(Math.abs(again.x1 - line.x1)).toBeLessThanOrEqual(1);
  });

  test("drops the split lines when a criterion is chosen that the other axis does not show (known quirk: the lines are lost without a word)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, four);
    const [, second, third] = await circles(page);
    await clickAxisStrip(page, (second.x + third.x) / 2);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);

    await chooseOption(page, "analysis-x-axis", "loop");

    await expect(axisText(page, "x")).toHaveText("Loop");
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(0);
    expect(await groupsOf(page, names)).toEqual({ A: names });
  });

  test("keeps the split line when the criterion already chosen is chosen again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, four);
    const [, second, third] = await circles(page);
    await clickAxisStrip(page, (second.x + third.x) / 2);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);

    await chooseOption(page, "analysis-x-axis", "statement");

    await expect(axisText(page, "x")).toHaveText("Statement");
    await expect(axisText(page, "y")).toHaveText("Passed Tests");
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
  });
});
