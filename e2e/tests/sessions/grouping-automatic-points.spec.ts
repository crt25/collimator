import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseOption,
  family,
  expectContents,
  hover,
  nameOf,
  openGroups,
  passed,
  placesAfter,
  readBox,
  switchOn,
  titleOf,
} from "./grouping-automatic-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the chart points of the automatic groups", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts the point of a group at the mean of the x values and the mean of the y values of its analyses", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { program: family("aa", 2), tests: passed(0) },
        { program: family("aa", 4), tests: passed(1) },
        { program: family("bb", 4), tests: passed(1) },
      ],
      [
        { program: family("aa", 6), tests: passed(2) },
        { program: family("bb", 3), tests: passed(2) },
      ],
    );

    await switchOn(page);

    // from left to right: the group B at 3.5 and 1.5, the group A at 4 and 1
    const places = await placesAfter(page, 2);
    await hover(page, places[0]);
    const [second] = (await readBox(page)).points;
    expect([second.x, second.y]).toEqual([
      ["Statement", "3.5"],
      ["Passed Tests", "1.5"],
    ]);
    expect(second.groups.map((group) => group.name)).toEqual(["B"]);
    await hover(page, places[1]);
    const [first] = (await readBox(page)).points;
    expect([first.x, first.y]).toEqual([
      ["Statement", "4"],
      ["Passed Tests", "1"],
    ]);
    expect(first.groups.map((group) => group.name)).toEqual(["A"]);
  });

  test("counts the reference solution of a group into the mean", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [{ program: family("aa", 4), tests: passed(0) }],
      [{ program: family("aa", 2), tests: passed(2) }],
    );

    await switchOn(page);

    const [place] = await placesAfter(page, 1);
    await hover(page, place);
    const [point] = (await readBox(page)).points;
    expect([point.x[1], point.y[1]]).toEqual(["3", "1"]);
  });

  test("keeps the members of the groups and moves the points to the means of the new axes", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { program: family("aa", 2), tests: passed(0) },
        { program: family("aa", 4), tests: passed(1) },
      ],
      [{ program: family("aa", 6), tests: passed(2) }],
    );
    await switchOn(page);
    const contents = {
      A: {
        students: [nameOf(0), nameOf(1)],
        references: [titleOf(0)],
      },
    };
    await expectContents(page, contents);

    await chooseOption(page, "analysis-x-axis", "loop");
    await chooseOption(page, "analysis-y-axis", "statement");

    await expectContents(page, contents);
    const [place] = await placesAfter(page, 1);
    await hover(page, place);
    const [point] = (await readBox(page)).points;
    expect([point.x, point.y]).toEqual([
      ["Loop", "0"],
      ["Statement", "4"],
    ]);
  });

  test("draws one point for each group and names the group, the number of students and reference solutions and their names in its tooltip", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { program: family("aa", 5), tests: passed(1) },
        { program: family("bb", 3), tests: passed(1) },
        { program: family("bb", 5), tests: passed(1) },
      ],
      [
        { program: family("aa", 4), tests: passed(1) },
        { program: family("bb", 4), tests: passed(1) },
      ],
    );

    await switchOn(page);

    // A at 4.5 and B at 4: B is the left point
    const places = await placesAfter(page, 2);
    await hover(page, places[0]);
    const [left] = (await readBox(page)).points;
    expect(left.groups).toHaveLength(1);
    const [block] = left.groups;
    expect(block.name).toBe("B");
    expect(block.references?.count).toBe("1");
    expect(block.references?.titles).toEqual([titleOf(1)]);
    expect(block.students?.count).toBe("2");
    expect([...(block.students?.titles ?? [])].sort()).toEqual(
      [nameOf(1), nameOf(2)].sort(),
    );
  });

  test("draws two groups with the same mean coordinates as one point whose tooltip lists both groups", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { program: family("aa", 4), tests: passed(1) },
        { program: family("bb", 4), tests: passed(1) },
      ],
      [
        { program: family("aa", 4), tests: passed(1) },
        { program: family("bb", 4), tests: passed(1) },
      ],
    );

    await switchOn(page);

    const [place] = await placesAfter(page, 1);
    await hover(page, place);
    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    expect(points[0].groups.map((group) => group.name).sort()).toEqual([
      "A",
      "B",
    ]);
  });

  test("gives a single analysis a group of its own with its own values as the point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(page, baseURL!, request, apiURL, [
      { program: family("aa", 5), tests: passed(2) },
    ]);

    await switchOn(page);

    await expectContents(page, { A: { students: [nameOf(0)] } });
    const [place] = await placesAfter(page, 1);
    await hover(page, place);
    const [point] = (await readBox(page)).points;
    expect([point.x[1], point.y[1]]).toEqual(["5", "2"]);
  });
});
