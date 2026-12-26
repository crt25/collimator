import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  criteria,
  press,
  readOut,
  thumbs,
} from "../form/form-checkbox-and-ranges-helpers";
import {
  at,
  chooseOption,
  chooseSubtask,
  computingNote,
  cutX,
  expectGroups,
  expectSplits,
  groupHeadings,
  groupingCheckbox,
  looksOf,
  openGrid,
  readPicture,
  splitsOf,
  subtaskClear,
  toggleGrouping,
  type Student,
} from "./grouping-manual-helpers";

/** Four students on a diagonal: 1 to 4 statements and 3 to 0 passed tests. */
const diagonal: Student[] = [at(1, 3), at(2, 2, 1), at(3, 1, 2), at(4, 0, 3)];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: manual groups when the page around the chart changes", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("falls back to one group and no split line when an axis gets a third criterion", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      diagonal,
    );
    await cutX(page, scale, 2.5);
    await expectGroups(page, names, {
      A: [names[0], names[1]],
      B: [names[2], names[3]],
    });

    await chooseOption(page, "analysis-x-axis", "loop");

    await expectGroups(page, names, { A: names });
    await expectSplits(page, 0);
  });

  test("regroups by the swapped values and keeps the split line as a horizontal one when an axis gets the criterion of the other axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      diagonal,
    );
    await cutX(page, scale, 2.5);
    await expectGroups(page, names, {
      A: [names[0], names[1]],
      B: [names[2], names[3]],
    });

    await chooseOption(page, "analysis-y-axis", "statement");

    // the statements are on the y axis now, so the line runs across the plot
    await expectSplits(page, 1);
    await expect
      .poll(async () => {
        const [line] = await splitsOf(page);

        return line.y1 === line.y2 && line.x1 !== line.x2;
      })
      .toBe(true);
    await expectGroups(page, names, {
      A: [names[0], names[1]],
      B: [names[2], names[3]],
    });
  });

  test("keeps the groups of the students when a filter excludes some of them", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      diagonal,
    );
    await cutX(page, scale, 2.5);
    const halves = {
      A: [names[0], names[1]],
      B: [names[2], names[3]],
    };
    await expectGroups(page, names, halves);

    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight", 3);

    await expect(readOut(form)).toHaveText("3 - 3");
    await expect
      .poll(async () =>
        looksOf(await readPicture(page)).filter((look) =>
          look.includes("faded"),
        ),
      )
      .toHaveLength(3);
    await expectGroups(page, names, halves);
    await expectSplits(page, 1);
  });

  test("regroups the students by their values in a sub-task and keeps the split line at its value", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the first sprite has 1 to 4 statements, the second one 5
    const sprites: Student[] = diagonal.map((student, index) => ({
      ...student,
      statements: index + 6,
      parts: [
        { component: "Sprite1", statements: index + 1 },
        { component: "Sprite2", statements: 5 },
      ],
    }));
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      sprites,
    );
    await cutX(page, scale, 7.5);
    const halves = {
      A: [names[0], names[1]],
      B: [names[2], names[3]],
    };
    await expectGroups(page, names, halves);

    await chooseSubtask(page, "Sprite1");

    await expectGroups(page, names, { A: names });

    await subtaskClear(page).click();

    await expectGroups(page, names, halves);
    await expectSplits(page, 1);
  });

  test("removes the manual groups while automatic grouping is on and brings the same groups back when it is switched off", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { scale, names } = await openGrid(
      page,
      baseURL!,
      request,
      apiURL,
      diagonal,
    );
    await cutX(page, scale, 2.5);
    const halves = {
      A: [names[0], names[1]],
      B: [names[2], names[3]],
    };
    await expectGroups(page, names, halves);

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).toBeChecked();
    await expect(computingNote(page)).toHaveCount(0);
    await expectSplits(page, 0);

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expectSplits(page, 1);
    await expectGroups(page, names, halves);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
  });
});
