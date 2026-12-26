import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  boxOf,
  analysesBody,
  hover,
  moveOnChart,
  nicknameFor,
  openBody,
  openChart,
  placesAfter,
  readBox,
  referenceAnalysis,
  studentAnalysis,
  wrapper,
} from "./chart-tooltip-helpers";
import { chooseOption } from "./analysis-page-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the content of the tooltip of a point", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("holds no data and is invisible before the chart is touched", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
    ]);
    await placesAfter(page, 1);

    await expect(boxOf(page)).toHaveCSS("opacity", "0");
    expect(await readBox(page)).toMatchObject({
      opacity: "0",
      left: null,
      top: null,
      points: [],
    });
    await expect(wrapper(page)).not.toContainText("Group");
    await expect(wrapper(page)).not.toContainText("Statement");
  });

  test("shows the x and the y label of the default axes with the values of the hovered point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 5, tests: [true, true, false] },
      { statements: 1, tests: [false, false, false] },
    ]);
    const [, right] = await placesAfter(page, 2);

    await hover(page, right);

    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    expect(points[0].x).toEqual(["Statement", "5"]);
    expect(points[0].y).toEqual(["Passed Tests", "2"]);
  });

  test("names the criteria of the chosen axes and shows the values of the point for them", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 5, tests: [true, true, false] },
      { statements: 1, tests: [false, false, false] },
    ]);
    await placesAfter(page, 2);
    await chooseOption(page, "analysis-x-axis", "test");
    // the two axes are swapped: Passed Tests across, Statement up. The chart
    // is drawn again after the choice, so the pointer goes back onto the
    // point until the box names the new axes.
    await expect
      .poll(async () => {
        const [upper] = (await placesAfter(page, 2)).sort((a, b) => a.y - b.y);
        await moveOnChart(page, upper);

        return (await readBox(page)).points[0]?.x;
      })
      .toEqual(["Passed Tests", "2"]);

    expect((await readBox(page)).points[0].y).toEqual(["Statement", "5"]);

    await chooseOption(page, "analysis-y-axis", "loop");
    await expect
      .poll(async () => {
        const [again] = (await placesAfter(page, 2)).sort((a, b) => b.x - a.x);
        await moveOnChart(page, again);

        return (await readBox(page)).points[0]?.y;
      })
      .toEqual(["Loop", "0"]);

    expect((await readBox(page)).points[0].x[0]).toBe("Passed Tests");
  });

  test("names the group of the point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
    ]);
    const [point] = await placesAfter(page, 1);

    await hover(page, point);

    expect((await readBox(page)).points[0].groups.map((g) => g.name)).toEqual([
      "A",
    ]);
  });

  test("lists one student with the count 1 and no section of reference solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
    ]);
    const [point] = await placesAfter(page, 1);

    await hover(page, point);

    const [group] = (await readBox(page)).points[0].groups;
    expect(group.students).toEqual({
      count: "1",
      titles: [nicknameFor(1001)],
    });
    expect(group.references).toBeNull();
    await expect(wrapper(page)).not.toContainText("Number of Reference");
  });

  test("counts the students of one point and lists every name in the order of the analyses", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
      { statements: 2, tests: [true] },
      { statements: 2, tests: [true] },
    ]);
    const [point] = await placesAfter(page, 1);

    await hover(page, point);

    const [group] = (await readBox(page)).points[0].groups;
    expect(group.students).toEqual({
      count: "3",
      titles: [nicknameFor(1001), nicknameFor(1002), nicknameFor(1003)],
    });
  });

  test("lists a reference solution by its title with the count and no section of students", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [], (lesson) => [
      referenceAnalysis(lesson, {
        parts: [{ statements: 3 }],
        title: "model answer",
      }),
    ]);
    const [point] = await placesAfter(page, 1);

    await hover(page, point);

    const [group] = (await readBox(page)).points[0].groups;
    expect(group.references).toEqual({ count: "1", titles: ["model answer"] });
    expect(group.students).toBeNull();
    await expect(wrapper(page)).not.toContainText("Number of Students");
  });

  test("lists the initial task solution by the fixed label and not by its title", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [], (lesson) => [
      referenceAnalysis(lesson, {
        parts: [{ statements: 3 }],
        title: "starting point",
        initial: true,
      }),
    ]);
    const [point] = await placesAfter(page, 1);

    await hover(page, point);

    const [group] = (await readBox(page)).points[0].groups;
    expect(group.references).toEqual({
      count: "1",
      titles: ["Initial Task Solution"],
    });
    await expect(wrapper(page)).not.toContainText("starting point");
  });

  test("shows the reference solutions before the students in one block of the group when a point holds both", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { statements: 2, tests: [true] },
        { statements: 2, tests: [true] },
      ],
      (lesson) => [
        referenceAnalysis(lesson, {
          parts: [{ statements: 2 }],
          title: "model answer",
        }),
      ],
    );
    const [point] = await placesAfter(page, 1);

    await hover(page, point);

    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    expect(points[0].groups).toHaveLength(1);
    expect(points[0].groups[0].references).toEqual({
      count: "1",
      titles: ["model answer"],
    });
    expect(points[0].groups[0].students).toEqual({
      count: "2",
      titles: [nicknameFor(1001), nicknameFor(1002)],
    });
    const text = await boxOf(page).innerText();
    expect(text.indexOf("Number of Reference Solutions")).toBeGreaterThan(-1);
    expect(text.indexOf("Number of Reference Solutions")).toBeLessThan(
      text.indexOf("Number of Students"),
    );
  });

  test("shows one coordinate for a hovered point and not the other point which lies close to it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 4, tests: [true, true, true, true] },
      { statements: 4, tests: [true, true, true, false] },
    ]);
    const places = await placesAfter(page, 2);
    // one column, two points: the lower one first
    const [lower] = places;

    await hover(page, lower);

    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    expect(points[0].y).toEqual(["Passed Tests", "3"]);
    expect(points[0].groups[0].students?.titles).toEqual([nicknameFor(1002)]);
  });

  test("shows the nickname of a student without a mark when the real names are not asked for", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
    ]);
    const [point] = await placesAfter(page, 1);

    await hover(page, point);

    await expect(boxOf(page).locator("li")).toHaveText(nicknameFor(1001));
    await expect(boxOf(page).locator("svg")).toHaveCount(0);
  });

  test("shows the nickname with the mark that the identity cannot be decrypted when the real names are asked for", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "anonymization",
        JSON.stringify({ showActualName: true }),
      );
    });
    await openBody(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody([
        {
          ...studentAnalysis(lesson, {
            studentId: 1001,
            solutionId: 9001,
            parts: [{ statements: 2 }],
          }),
          studentPseudonym: "not-a-name",
          studentKeyPairId: 4711,
        },
      ]),
    );
    const [point] = await placesAfter(page, 1);

    await hover(page, point);

    await expect(boxOf(page).locator("li")).toContainText(nicknameFor(1001));
    await expect(boxOf(page).locator("li svg")).toHaveCount(1);
    await expect(boxOf(page).locator("li svg title")).toHaveText(
      "Unable to decrypt identity",
    );
  });
});
