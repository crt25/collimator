import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import {
  analysesBody,
  boxOf,
  boxRect,
  chartBox,
  emptyPlace,
  hover,
  moveOnChart,
  nicknameFor,
  openBody,
  openChart,
  passing,
  placesAfter,
  readBox,
  readPicture,
  studentAnalysis,
  studentsOf,
  walkTo,
} from "./chart-tooltip-helpers";
import { comparisonTag } from "./analysis-page-helpers";

/** The two students of the page and a third who stands at the first point. */
const grown = [
  { statements: 2, tests: passing(1, 1) },
  { statements: 5, tests: passing(1, 1) },
  { statements: 2, tests: passing(1, 1) },
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the tooltip of stars and of changed data", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the same content for the star of a starred student as for a circle", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2), starred: true },
      { statements: 5, tests: passing(2, 2) },
    ]);
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);
    const [star] = (await readPicture(page)).symbols;

    await hover(page, star);

    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    expect(points[0].x).toEqual(["Statement", "2"]);
    expect(points[0].y).toEqual(["Passed Tests", "1"]);
    expect(points[0].groups[0].students).toEqual({
      count: "1",
      titles: [nicknameFor(1001)],
    });
  });

  test("shows nothing at the tip of a star: the point is found within its radius, not within the shape of the star", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2), starred: true },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [star, other] = await placesAfter(page, 2);
    const { symbols } = await readPicture(page);
    const canvas = await chartBox(page);
    // control: the other point shows its box, so that the hide is seen
    await hover(page, other);

    await page.mouse.move(
      canvas.x + star.x,
      canvas.y + star.y - symbols[0].height / 2 + 1,
    );

    await expect(boxOf(page)).toHaveCSS("opacity", "0");
    await hover(page, star);
  });

  test("lists the new student at once when the data changes while the pointer rests on the point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, answered } = await openChart(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { statements: 2, tests: passing(1, 1) },
        { statements: 5, tests: passing(1, 1) },
      ],
    );
    const [first] = await placesAfter(page, 2);
    await hover(page, first);
    expect((await readBox(page)).points[0].groups[0].students?.count).toBe("1");

    answered.use(analysesBody(studentsOf(lesson, grown)));
    const asked = answered.urls.length;
    await focusUntil(page, () => answered.urls.length > asked);

    await expect(comparisonTag(page, nicknameFor(1003))).toBeVisible();
    await expect
      .poll(async () => (await readBox(page)).points[0].groups[0].students)
      .toEqual({
        count: "2",
        titles: [nicknameFor(1001), nicknameFor(1003)],
      });
  });

  test("keeps the names it showed when the data changes while the pointer rests on the box, and lists the new student after the pointer has left and come back", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, answered } = await openChart(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { statements: 2, tests: passing(1, 1) },
        { statements: 5, tests: passing(1, 1) },
      ],
    );
    const [first] = await placesAfter(page, 2);
    await hover(page, first);
    const rect = await boxRect(page);
    await walkTo(
      page,
      first,
      { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      1,
    );

    answered.use(analysesBody(studentsOf(lesson, grown)));
    const asked = answered.urls.length;
    await focusUntil(page, () => answered.urls.length > asked);

    await expect(comparisonTag(page, nicknameFor(1003))).toBeVisible();
    expect((await readBox(page)).points[0].groups[0].students).toEqual({
      count: "1",
      titles: [nicknameFor(1001)],
    });
    await moveOnChart(page, await emptyPlace(page, [first]));
    await hover(page, first);
    expect((await readBox(page)).points[0].groups[0].students).toEqual({
      count: "2",
      titles: [nicknameFor(1001), nicknameFor(1003)],
    });
  });

  test("lists two analyses of one stored solution as two entries with one name (known quirk: the entries share a key)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openBody(page, baseURL!, request, apiURL, (lesson) => {
      const plain = studentAnalysis(lesson, {
        studentId: 1001,
        solutionId: 9001,
        parts: [{ statements: 2 }],
      });

      return analysesBody([
        plain,
        { ...plain, isReferenceSolution: true, solutionHash: "starred-copy" },
        studentAnalysis(lesson, {
          studentId: 1002,
          solutionId: 9002,
          parts: [{ statements: 6 }],
        }),
      ]);
    });
    const [point] = await placesAfter(page, 2);

    await hover(page, point);

    expect((await readBox(page)).points[0].groups[0].students).toEqual({
      count: "2",
      titles: [nicknameFor(1001), nicknameFor(1001)],
    });
  });
});
