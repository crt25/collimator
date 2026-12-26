import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  at,
  comparisonTag,
  cutX,
  cutY,
  expectGroups,
  expectSplits,
  groupHeadings,
  groupSection,
  hover,
  lettersDrawn,
  namesOf,
  openGrid,
  placesAfter,
  readBox,
  referenceAnalysis,
  openChart,
} from "./grouping-manual-helpers";
import {
  chartBox,
  middle,
  moveTo,
  openSplitChart,
  press,
  release,
  splitsOf,
  xStrip,
} from "./chart-split-lines-helpers";
import { openWithLines } from "./chart-rendering-helpers";
import { heading } from "./analysis-page-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: manual groups made by split lines", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts all students and all reference solutions in one group A when there is no split line", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(2, 1), at(4, 2), at(8, 3)];
    const names = namesOf(students);
    await openChart(page, baseURL!, request, apiURL, students, (lesson) => [
      referenceAnalysis(lesson, { parts: [{ statements: 5 }], title: "model" }),
    ]);

    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect
      .poll(async () => {
        const section = groupSection(page, "A");

        return [
          ...(await Promise.all(
            [...names, "model"].map((name) =>
              comparisonTag(section, name).count(),
            ),
          )),
        ];
      })
      .toEqual([1, 1, 1, 1]);
  });

  test("shows no group and raises no error when there are no analyses at all", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await openWithLines(page, baseURL!, request, apiURL, []);

    await expect(heading(page, "Comparison")).toBeVisible();
    await expect(groupHeadings(page)).toHaveCount(0);
    await expect(page.getByText("Group: ")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("divides the students by their x value into a group left of a vertical split line and a group right of it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(2, 1), at(4, 2), at(8, 3)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );

    await cutX(page, scale, 6);

    await expectGroups(page, names, {
      A: [names[0], names[1]],
      B: [names[2]],
    });
  });

  test("divides the students by their y value into a group below a horizontal split line and a group above it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(2, 0), at(4, 1), at(8, 3)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );

    await cutY(page, scale, 2);

    await expectGroups(page, names, {
      A: [names[0], names[1]],
      B: [names[2]],
    });
  });

  test("makes the same groups of two horizontal lines drawn in any order", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 0), at(2, 2), at(3, 4)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );

    await cutY(page, scale, 3);
    await cutY(page, scale, 1);

    await expectGroups(page, names, {
      A: [names[0]],
      B: [names[1]],
      C: [names[2]],
    });
  });

  test("does not use up a letter for an empty strip: the groups are lettered one after the other", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 1), at(5, 2)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );

    await cutX(page, scale, 2);
    await cutX(page, scale, 4);

    await expectGroups(page, names, { A: [names[0]], B: [names[1]] });
    expect(await lettersDrawn(page)).toEqual(["A", "B"]);
    await expectSplits(page, 2);
  });

  test("puts a student whose x value is the value of a vertical line in the group right of the line", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 1), at(2, 2), at(3, 1), at(4, 3)];
    const geometry = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );
    const names = namesOf(students);
    const box = await chartBox(page);
    const from = middle(geometry.circles[1].x, geometry.circles[2].x);

    // released outside the chart, the line is put at the highest x value
    await press(page, xStrip(geometry, from));
    await moveTo(page, xStrip(geometry, from + 40));
    await moveTo(page, xStrip(geometry, box.width + 10), 4);
    await release(page);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    await expectGroups(page, names, {
      A: [names[0], names[1], names[2]],
      B: [names[3]],
    });
  });

  test("puts two students at the same place in the same group and lists them under one point and one group in the tooltip", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 1), at(4, 2), at(4, 2), at(6, 3)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );

    await cutX(page, scale, 5);

    await expectGroups(page, names, {
      A: [names[0], names[1], names[2]],
      B: [names[3]],
    });
    const places = await placesAfter(page, 3);
    await hover(page, places[1]);
    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    expect(points[0].groups.map((group) => group.name)).toEqual(["A"]);
    expect(points[0].groups[0].students?.count).toBe("2");
    expect(points[0].groups[0].students?.titles).toHaveLength(2);
  });

  test("groups a reference solution by its own place and lists it under the group it falls into", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 1), at(7, 2)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
      (lesson) => [
        referenceAnalysis(lesson, {
          parts: [{ statements: 5 }],
          title: "model",
        }),
      ],
    );

    await cutX(page, scale, 4);

    await expectGroups(page, [...names, "model"], {
      A: [names[0]],
      B: [names[1], "model"],
    });
    await expect(comparisonTag(groupSection(page, "A"), "model")).toHaveCount(
      0,
    );
  });
});
