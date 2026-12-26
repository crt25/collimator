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
  lettersDrawn,
  openGrid,
  removeSplit,
  type Student,
} from "./grouping-manual-helpers";
import { lettersOf, splitsOf } from "./chart-rendering-helpers";

const alphabet = Array.from({ length: 26 }, (_, index) =>
  String.fromCharCode(65 + index),
);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the names of manual groups", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("gives the letters in the order in which the students come in the response, not from left to right (known quirk: the group of the first student is A)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(6, 2), at(1, 1)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );

    await cutX(page, scale, 3);

    await expectGroups(page, names, { A: [names[0]], B: [names[1]] });
    const [left, right] = await lettersOf(page);
    expect([left.text, right.text]).toEqual(["B", "A"]);
  });

  test("names the 27th group BA and lists the headings sorted as text (known quirk: BA comes between B and C)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // six columns and five rows, one student in each place but the last three
    const students: Student[] = [];
    for (let x = 1; x <= 6; x++) {
      for (let y = 0; y <= 4; y++) {
        students.push(at(x, y));
      }
    }
    students.length = 27;
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );

    for (let x = 1; x <= 5; x++) {
      await cutX(page, scale, x + 0.5);
    }
    for (let y = 0; y <= 3; y++) {
      await cutY(page, scale, y + 0.5);
    }

    const labels = [...alphabet, "BA"];
    await expect(groupHeadings(page)).toHaveCount(27);
    await expect(groupHeadings(page)).toHaveText(
      [...alphabet.slice(0, 2), "BA", ...alphabet.slice(2)].map(
        (label) => `Group: ${label}`,
      ),
    );
    for (const [index, label] of labels.entries()) {
      await expect(
        comparisonTag(groupSection(page, label), names[index]),
      ).toBeVisible();
    }
    expect(await lettersDrawn(page)).toEqual([...labels].sort());
  });

  test("draws the letter of each group that holds a student into the chart and none for the empty quarter", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 1), at(5, 1), at(1, 3)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );

    await cutX(page, scale, 3);
    await cutY(page, scale, 2);

    await expectGroups(page, names, {
      A: [names[0]],
      B: [names[1]],
      C: [names[2]],
    });
    await expect.poll(async () => (await lettersOf(page)).length).toBe(3);
    const letters = await lettersOf(page);
    const byText = Object.fromEntries(
      letters.map((letter) => [letter.text, letter]),
    );
    const vertical = scale.px(3);
    const horizontal = scale.py(2);
    // A is the lower left quarter, B the lower right one, C the upper left one
    expect(byText.A.x).toBeLessThan(vertical);
    expect(byText.A.y).toBeGreaterThan(horizontal);
    expect(byText.B.x).toBeGreaterThan(vertical);
    expect(byText.B.y).toBeGreaterThan(horizontal);
    expect(byText.C.x).toBeLessThan(vertical);
    expect(byText.C.y).toBeLessThan(horizontal);
    // nothing is drawn into the empty upper right quarter
    expect(
      letters.filter((letter) => letter.x > vertical && letter.y < horizontal),
    ).toEqual([]);
  });

  test("merges the groups again when the delete label of a split line is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 1), at(3, 2), at(5, 1)];
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      students,
    );
    await cutX(page, scale, 2);
    await cutX(page, scale, 4);
    await expectGroups(page, names, {
      A: [names[0]],
      B: [names[1]],
      C: [names[2]],
    });

    await removeSplit(page, 0);

    await expectGroups(page, names, {
      A: [names[0], names[1]],
      B: [names[2]],
    });
    await expectSplits(page, 1);

    await removeSplit(page, 0);

    await expectGroups(page, names, { A: names });
    await expectSplits(page, 0);
    expect(await splitsOf(page)).toEqual([]);
    expect(await lettersDrawn(page)).toEqual(["A"]);
  });
});
