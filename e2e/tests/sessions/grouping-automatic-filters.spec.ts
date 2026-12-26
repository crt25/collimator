import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  chooseSubtask,
  computingNote,
  criteria,
  expectContents,
  family,
  groupHeadings,
  nameOf,
  openGroups,
  passed,
  press,
  readOut,
  switchOn,
  thumbs,
  titleOf,
  twoParts,
} from "./grouping-automatic-helpers";

/** Adds the filter on the passed tests and raises its lower end by `steps`. */
const filterPassed = async (page: Page, steps: number): Promise<Locator> => {
  const form = await addFilter(page, criteria.test);
  await press(page, thumbs(form).nth(0), "ArrowRight", steps);

  return form;
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the automatic groups and the filters", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("leaves a student who does not match the filter in no group and lists the student again when the filter is gone", async ({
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
        { program: family("bb", 5), tests: passed(2) },
      ],
      [
        { program: family("aa", 4), tests: passed(2) },
        { program: family("bb", 4), tests: passed(2) },
      ],
    );
    await switchOn(page);
    await expectContents(page, {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { students: [nameOf(1)], references: [titleOf(1)] },
    });

    const form = await filterPassed(page, 1);

    await expect(readOut(form)).toHaveText("2 - 2");
    await expectContents(page, {
      A: { references: [titleOf(0)] },
      B: { students: [nameOf(1)], references: [titleOf(1)] },
    });

    await page
      .locator("h4")
      .filter({ hasText: "Passed Tests" })
      .locator("svg")
      .click();

    await expectContents(page, {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { students: [nameOf(1)], references: [titleOf(1)] },
    });
  });

  test("leaves a reference solution which does not match the filter and its group out, so that its students go to the remaining reference", async ({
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
        { program: family("aa", 5), tests: passed(2) },
        { program: family("bb", 3), tests: passed(2) },
        { program: family("bb", 5), tests: passed(2) },
      ],
      [
        { program: family("aa", 4), tests: [] },
        { program: family("bb", 4), tests: passed(2) },
      ],
    );
    await switchOn(page);
    await expectContents(page, {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { students: [nameOf(1), nameOf(2)], references: [titleOf(1)] },
    });

    await filterPassed(page, 1);

    await expectContents(page, {
      A: {
        students: [nameOf(0), nameOf(1), nameOf(2)],
        references: [titleOf(1)],
      },
    });
  });

  test("makes the single group A of the students when the filter leaves no reference solution", async ({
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
        { program: family("aa", 5), tests: passed(2) },
        { program: family("bb", 5), tests: passed(2) },
        { program: family("aa", 6), tests: [] },
      ],
      [
        { program: family("aa", 4), tests: [] },
        { program: family("bb", 4), tests: [] },
      ],
    );
    await switchOn(page);
    await expectContents(page, {
      A: { students: [nameOf(0), nameOf(2)], references: [titleOf(0)] },
      B: { students: [nameOf(1)], references: [titleOf(1)] },
    });

    await filterPassed(page, 1);

    await expectContents(page, {
      A: { students: [nameOf(0), nameOf(1)] },
    });
  });

  test("shows no group, no note and no error when the filter leaves no analysis", async ({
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
      [
        { program: family("aa", 5), tests: passed(0, 1) },
        { program: family("bb", 5), tests: passed(2) },
      ],
      [{ program: family("aa", 4), tests: passed(2) }],
    );
    await switchOn(page);
    await expect(groupHeadings(page)).toHaveCount(1);

    const form = await filterPassed(page, 1);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 1);

    await expect(readOut(form)).toHaveText("1 - 1");
    await expect(groupHeadings(page)).toHaveCount(0);
    await expect(computingNote(page)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Student solutions" }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("measures the distances on the nodes of the chosen sub-task only", async ({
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
      [{ program: twoParts(["aa", 8], ["cc", 2]) }],
      [
        { program: twoParts(["aa", 8], ["yy", 2]) },
        { program: twoParts(["bb", 8], ["cc", 2]) },
      ],
    );
    await switchOn(page);
    await expectContents(page, {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { references: [titleOf(1)] },
    });

    await chooseSubtask(page, "two");

    await expectContents(page, {
      A: { references: [titleOf(0)] },
      B: { students: [nameOf(0)], references: [titleOf(1)] },
    });
  });
});
