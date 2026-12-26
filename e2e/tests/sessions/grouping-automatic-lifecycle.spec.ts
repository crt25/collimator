import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import {
  analysesBody,
  chooseOption,
  computingNote,
  contentsOf,
  expectContents,
  groupingCheckbox,
  family,
  groupHeadings,
  hover,
  labelsOf,
  nameOf,
  openGroups,
  passed,
  placesAfter,
  readBox,
  referenceDtos,
  studentDtos,
  switchOn,
  titleOf,
  toggleGrouping,
  watchText,
} from "./grouping-automatic-helpers";

const note = "Computing groups, please be patient.";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the automatic groups over time", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("regroups when a new answer brings another student, without touching the box", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const references = [
      { program: family("aa", 4) },
      { program: family("bb", 4) },
    ];
    const { lesson, answered } = await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [{ program: family("aa", 5) }, { program: family("bb", 5) }],
      references,
    );
    await switchOn(page);
    await expectContents(page, {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { students: [nameOf(1)], references: [titleOf(1)] },
    });

    answered.use(
      analysesBody(
        studentDtos(lesson, [
          { program: family("aa", 5) },
          { program: family("bb", 5) },
          { program: family("bb", 6) },
        ]),
        referenceDtos(lesson, references),
      ),
    );
    const asked = answered.urls.length;
    await focusUntil(page, () => answered.urls.length > asked);

    await expectContents(page, {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { students: [nameOf(1), nameOf(2)], references: [titleOf(1)] },
    });
  });

  test("shows the note while the groups are computed and takes it away when they are shown", async ({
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
      [{ program: family("aa", 5) }, { program: family("bb", 5) }],
      [{ program: family("aa", 4) }, { program: family("bb", 4) }],
    );
    await expect(computingNote(page)).toHaveCount(0);
    const seen = await watchText(page, note);

    await toggleGrouping(page);

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect(computingNote(page)).toHaveCount(0);
    expect(await seen()).toBe(true);
  });

  test("ends with the single manual group when the box is switched on and off again at once", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // big enough programs for the computation to keep the page busy
    const names = ["aa", "bb", "cc", "dd", "ee", "ff"];
    const references = names.map((name) => ({ program: family(name, 90) }));
    const students = Array.from({ length: 12 }, (_, index) => ({
      program: family(names[index % names.length], 80 + index),
    }));
    await openGroups(page, baseURL!, request, apiURL, students, references);
    await expect(groupHeadings(page)).toHaveCount(1);

    await toggleGrouping(page);
    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expect(computingNote(page)).toHaveCount(0);
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    const { A } = await contentsOf(page);
    expect(A.students).toHaveLength(students.length);
    expect(A.references).toHaveLength(references.length);
  });

  test("ends with the groups and the point of the latest axes when an axis is changed right after the box is switched on", async ({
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
        { program: family("bb", 5), tests: passed(1) },
      ],
      [
        { program: family("aa", 4), tests: passed(1) },
        { program: family("bb", 4), tests: passed(1) },
      ],
    );

    await toggleGrouping(page);
    await chooseOption(page, "analysis-x-axis", "loop");

    await expectContents(page, {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { students: [nameOf(1)], references: [titleOf(1)] },
    });
    await expect(computingNote(page)).toHaveCount(0);
    expect(await labelsOf(page)).toEqual(["A", "B"]);
    const [place] = await placesAfter(page, 1);
    await hover(page, place);
    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    expect(points[0].x).toEqual(["Loop", "0"]);
  });

  test("lets a starred student solution take the place of a reference solution", async ({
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
        { program: family("aa", 4), starred: true },
        { program: family("aa", 5) },
        { program: family("bb", 5) },
      ],
      [{ program: family("bb", 4) }],
    );

    await switchOn(page);

    await expectContents(page, {
      A: { students: [nameOf(0), nameOf(1)] },
      B: { students: [nameOf(2)], references: [titleOf(0)] },
    });
  });

  test("assigns a student with an empty program like any other and raises no error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [{ program: "[]" }, { program: family("aa", 5) }],
      [{ program: family("aa", 4) }],
    );

    await switchOn(page);

    await expectContents(page, {
      A: { students: [nameOf(0), nameOf(1)], references: [titleOf(0)] },
    });
    expect(errors).toEqual([]);
  });

  test("makes the same groups when the box is switched off and on again", async ({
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
      [{ program: family("aa", 5) }, { program: family("bb", 5) }],
      [{ program: family("aa", 4) }, { program: family("bb", 4) }],
    );
    const groups = {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { students: [nameOf(1)], references: [titleOf(1)] },
    };
    await switchOn(page);
    await expectContents(page, groups);

    await toggleGrouping(page);
    await expectContents(page, {
      A: {
        students: [nameOf(0), nameOf(1)],
        references: [titleOf(0), titleOf(1)],
      },
    });
    await switchOn(page);

    await expectContents(page, groups);
  });
});
