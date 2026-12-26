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
  comparisonTag,
  expectGroups,
  groupHeadings,
  looksOf,
  namesOf,
  openChart,
  readPicture,
} from "./grouping-manual-helpers";
import { groupsOf } from "./chart-axes-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the category of the solutions of manual groups", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws solutions of different categories at one place as one mixed point and keeps them together in one group", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(2, 1), at(2, 1, 1)];
    await openChart(page, baseURL!, request, apiURL, students);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["black pattern"]);
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect
      .poll(() => groupsOf(page, namesOf(students)))
      .toEqual({ A: namesOf(students) });
  });

  test("draws the solutions a filter does not match faded and still counts them in their groups", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const students = [at(1, 3), at(2, 2, 1), at(3, 1, 2), at(4, 0, 3)];
    const names = namesOf(students);
    await openChart(page, baseURL!, request, apiURL, students);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "orange pattern", "orange pattern", "red pattern"]);

    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight", 3);

    await expect(readOut(form)).toHaveText("3 - 3");
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual([
        "green",
        "orange pattern faded",
        "orange pattern faded",
        "red pattern faded",
      ]);
    await expectGroups(page, names, { A: names });
    for (const name of names) {
      await expect(comparisonTag(page, name)).toBeVisible();
    }
  });
});
