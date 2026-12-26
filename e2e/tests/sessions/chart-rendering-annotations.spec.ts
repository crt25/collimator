import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  clickAxisStrip,
  groupHeadings,
  chooseOption,
  selectValue,
} from "./analysis-filter-state-helpers";
import { toggleGrouping, groupingCheckbox } from "./analysis-page-helpers";
import {
  chartBox,
  clickCross,
  clickYStrip,
  crossesOf,
  lettersOf,
  openWithLines,
  plotOf,
  pointAt,
  readLines,
  readPicture,
  splitsOf,
  type Student,
} from "./chart-rendering-helpers";

/** Three points: left, middle and right, at 1, 3 and 5 statements. */
const three: Student[] = [
  { statements: 1, tests: [true] },
  { statements: 3, tests: [true] },
  { statements: 5, tests: [false] },
];

/** One student in each corner of the plot: 1 or 5 statements, 2 or 0 passed tests. */
const corners: Student[] = [
  { statements: 1, tests: [true, true] },
  { statements: 5, tests: [true, true] },
  { statements: 1, tests: [] },
  { statements: 5, tests: [] },
];

const baseColour = "rgba(255, 99, 132, 0.5)";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the split lines and the group letters of the chart", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws a vertical split line across the whole plot with a delete label under it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    const plot = plotOf((await readLines(page)).lines);
    expect(await splitsOf(page)).toEqual([]);

    await clickAxisStrip(page, 300);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    const [line] = await splitsOf(page);
    expect(line.x1).toBe(300);
    expect(line.x2).toBe(300);
    expect(Math.abs(line.y1 - plot.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(line.y2 - plot.bottom)).toBeLessThanOrEqual(1);
    const [cross] = await crossesOf(page);
    expect(Math.round(cross.x)).toBe(300);
    // the label hangs below the lower end of the line, in the strip of the x axis
    expect(cross.y).toBeGreaterThan(plot.bottom);
    expect(cross.size).toBe(25);
  });

  test("draws a horizontal split line across the whole plot with a delete label left of it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    const plot = plotOf((await readLines(page)).lines);

    await clickYStrip(page, 200);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    const [line] = await splitsOf(page);
    expect(line.y1).toBe(200);
    expect(line.y2).toBe(200);
    expect(Math.abs(line.x1 - plot.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(line.x2 - plot.right)).toBeLessThanOrEqual(1);
    const [cross] = await crossesOf(page);
    expect(Math.round(cross.y)).toBe(200);
    // the label sits at the left end of the line, over the numbers of the y axis
    expect(cross.x).toBeLessThan(plot.left);
  });

  test("removes the split line, its label and the group it made with a click on the label", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    await clickAxisStrip(page, 300);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    const [cross] = await crossesOf(page);

    await clickCross(page, cross);

    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(0);
    expect(await crossesOf(page)).toEqual([]);
    expect((await lettersOf(page)).map((letter) => letter.text)).toEqual(["A"]);
  });

  test("removes only the split of the clicked label and does not add a split under the click", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    await clickAxisStrip(page, 200);
    await clickAxisStrip(page, 500);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(2);
    await expect.poll(async () => (await crossesOf(page)).length).toBe(2);
    const [left] = await crossesOf(page);

    // the label lies in the strip below the plot, where a click adds a split
    await clickCross(page, left);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    expect((await splitsOf(page))[0].x1).toBe(500);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    expect(await crossesOf(page)).toHaveLength(1);
  });

  test("keeps the split line when a drag ends on its label", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    await clickAxisStrip(page, 300);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    const [cross] = await crossesOf(page);
    const box = await chartBox(page);

    await page.mouse.move(box.x + 150, box.y + cross.y);
    await page.mouse.down();
    await page.mouse.move(box.x + cross.x, box.y + cross.y, { steps: 6 });
    await page.mouse.up();

    // the line which was there is still there, and the drag drew its own
    await expect
      .poll(async () => (await splitsOf(page)).length)
      .toBeGreaterThan(1);
    expect(
      (await splitsOf(page)).filter((line) => line.x1 === 300),
    ).not.toHaveLength(0);
    expect(
      (await crossesOf(page)).filter((label) => Math.round(label.x) === 300),
    ).not.toHaveLength(0);
  });

  test("turns the delete label to the colour of the hover while the mouse is on it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    await clickAxisStrip(page, 300);
    await expect.poll(async () => (await crossesOf(page)).length).toBe(1);
    expect((await crossesOf(page))[0].colour).toBe(baseColour);
    const [cross] = await crossesOf(page);

    await pointAt(page, cross);

    await expect
      .poll(async () => (await crossesOf(page))[0].colour)
      .not.toBe(baseColour);
    const hovered = (await crossesOf(page))[0].colour;

    await pointAt(page, { x: 450, y: 100 });

    await expect
      .poll(async () => (await crossesOf(page))[0].colour)
      .toBe(baseColour);
    expect(hovered).not.toBe(baseColour);
  });

  test("draws no split line and no label while automatic grouping is on, and does not add a split", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    await clickAxisStrip(page, 300);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).toBeChecked();
    await expect.poll(async () => (await splitsOf(page)).length).toBe(0);
    expect(await crossesOf(page)).toEqual([]);
    // the click in the strip adds nothing while splitting is off
    await clickAxisStrip(page, 500);
    await toggleGrouping(page);
    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    expect((await splitsOf(page))[0].x1).toBe(300);
  });

  test("draws the splits of before again when automatic grouping is switched off", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    await clickYStrip(page, 200);
    await clickAxisStrip(page, 300);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(2);
    const before = await splitsOf(page);
    await toggleGrouping(page);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(0);

    await toggleGrouping(page);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(2);
    expect(await splitsOf(page)).toEqual(before);
    expect(await crossesOf(page)).toHaveLength(2);
  });

  test("puts a group letter in the middle of the visible part of each group", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    const plot = plotOf((await readLines(page)).lines);
    await expect
      .poll(async () => (await lettersOf(page)).map((letter) => letter.text))
      .toEqual(["A"]);

    await clickAxisStrip(page, 300);

    await expect
      .poll(async () => (await lettersOf(page)).map((letter) => letter.text))
      .toEqual(["A", "B"]);
    const [first, second] = await lettersOf(page);
    expect(first.size).toBe(25);
    expect(first.x).toBeCloseTo((plot.left + 300) / 2, 0);
    expect(second.x).toBeCloseTo((300 + plot.right) / 2, 0);
    expect(first.y).toBeCloseTo((plot.top + plot.bottom) / 2, 0);
    expect(second.y).toBeCloseTo((plot.top + plot.bottom) / 2, 0);
  });

  test("keeps the letters of groups which are open to infinity inside the plot", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, corners);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(4);
    const plot = plotOf((await readLines(page)).lines);
    await clickAxisStrip(page, 380);
    await clickYStrip(page, 214);

    await expect
      .poll(async () =>
        (await lettersOf(page)).map((letter) => letter.text).sort(),
      )
      .toEqual(["A", "B", "C", "D"]);

    const letters = await lettersOf(page);
    for (const letter of letters) {
      expect(letter.x).toBeGreaterThan(plot.left);
      expect(letter.x).toBeLessThan(plot.right);
      expect(letter.y).toBeGreaterThan(plot.top);
      expect(letter.y).toBeLessThan(plot.bottom);
    }
    // the quarters are cut at the split lines: the four centres
    const xs = [...new Set(letters.map((letter) => Math.round(letter.x)))];
    const ys = [...new Set(letters.map((letter) => Math.round(letter.y)))];
    expect(xs).toHaveLength(2);
    expect(ys).toHaveLength(2);
    expect(Math.min(...xs)).toBe(Math.round((plot.left + 380) / 2));
    expect(Math.max(...xs)).toBe(Math.round((380 + plot.right) / 2));
    expect(Math.min(...ys)).toBe(Math.round((plot.top + 214) / 2));
    expect(Math.max(...ys)).toBe(Math.round((214 + plot.bottom) / 2));
  });

  test("turns a vertical split into a horizontal one when the x axis is set to the axis of the y", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    await clickAxisStrip(page, 300);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    expect((await splitsOf(page))[0].y2).toBeGreaterThan(
      (await splitsOf(page))[0].y1 + 100,
    );

    await chooseOption(page, "analysis-x-axis", "test");

    await expect(selectValue(page, "analysis-x-axis")).toHaveText(
      "Passed Tests",
    );
    await expect
      .poll(async () => {
        const [line] = await splitsOf(page);

        return line ? line.x2 - line.x1 : 0;
      })
      .toBeGreaterThan(300);
    const [line] = await splitsOf(page);
    expect(line.y1).toBe(line.y2);
    expect(await splitsOf(page)).toHaveLength(1);
    const [cross] = await crossesOf(page);
    expect(Math.round(cross.y)).toBe(line.y1);
  });

  test("adds one split line for a drag along the x axis (known defect: the click which ends the drag adds a second one)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    // control: a click in the strip adds exactly one split
    await clickAxisStrip(page, 200);
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    await expect(groupHeadings(page)).toHaveCount(2);
    const box = await chartBox(page);
    const y = box.y + box.height - 8;

    await page.mouse.move(box.x + 300, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 400, y, { steps: 5 });
    await page.mouse.up();

    // the split of the drag is there ...
    await expect
      .poll(
        async () => (await splitsOf(page)).filter((s) => s.x1 === 400).length,
      )
      .toBeGreaterThan(0);
    // ... but twice, so the label of one of them leaves the line standing
    await expectKnownDefect(
      expect
        .poll(
          async () =>
            (await splitsOf(page)).filter((split) => split.x1 === 400).length,
          { timeout: 500 },
        )
        .toBe(1),
    );
    expect(
      (await splitsOf(page)).filter((split) => split.x1 === 400),
    ).toHaveLength(2);
    expect(await crossesOf(page)).toHaveLength(3);
  });
});
