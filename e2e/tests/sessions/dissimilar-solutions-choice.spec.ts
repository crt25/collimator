import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import {
  analysesBody,
  baseProgram,
  bodyOf,
  distinct,
  field,
  ids,
  minVersusSum,
  nearBase,
  openSolutions,
  panes,
  setNumber,
  shownIds,
  stranger,
  stranger2,
  studentOf,
  tooManyText,
  withLiteral,
} from "./dissimilar-solutions-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-solutions: the choice", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the most distant pair of three and not the first two", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), nearBase(), stranger()]),
    );

    // 1001 and 1002 are the closest pair, 1003 is far from both
    await expect.poll(() => shownIds(page, ids)).toEqual([1002, 1003]);
    await expect(panes(page)).toHaveCount(2);
  });

  test("shows as many solutions as the number says", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, distinct(5)),
    );
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);

    await setNumber(page, "solutions", 3);
    await expect.poll(() => shownIds(page, ids)).toHaveLength(3);
    await expect(panes(page)).toHaveCount(3);

    await setNumber(page, "solutions", 4);
    await expect.poll(() => shownIds(page, ids)).toHaveLength(4);
    await expect(panes(page)).toHaveCount(4);

    await setNumber(page, "solutions", 2);
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
    await expect(panes(page)).toHaveCount(2);
  });

  test("takes the set whose smallest distance is the largest and not the one with the largest sum", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, minVersusSum()),
    );

    await setNumber(page, "solutions", 3);

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002, 1004]);
  });

  test("keeps the whole part of a decimal number and raises a number whose text starts with 1 to 2", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, distinct(5)),
    );

    await field(page).fill("3.9");

    await expect.poll(() => shownIds(page, ids)).toHaveLength(3);
    await expect(field(page)).toHaveValue("3");

    // the text "1e1" is the number 10 for the field, but parseInt reads 1
    await field(page).fill("1e1");

    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
    await expect(field(page)).toHaveValue("2");
  });

  test("raises a negative number to 2", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, distinct(4)),
    );
    await setNumber(page, "solutions", 3);
    await expect.poll(() => shownIds(page, ids)).toHaveLength(3);

    await field(page).fill("-3");

    await expect(field(page)).toHaveValue("2");
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
  });

  test("turns the 1 of a number typed key by key into 2 before the next key (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, distinct(12)),
    );
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);

    // the control: the whole text set at once is read as it is
    await field(page).fill("10");
    await expect(field(page)).toHaveValue("10");
    await expect.poll(() => shownIds(page, ids)).toHaveLength(10);

    await field(page).press("Control+a");
    await field(page).pressSequentially("1");
    await expect(field(page)).toHaveValue("2");
    await field(page).pressSequentially("0");

    await expect(field(page)).toHaveValue("20");
    await expect.poll(() => shownIds(page, ids)).toEqual([]);
    await expectKnownDefect(
      expect(field(page)).toHaveValue("10", { timeout: 1000 }),
    );
  });

  test("keeps the message after new data which still has too many combinations, and brings the form back with fewer solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { answered, lesson } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => bodyOf(current, distinct(20)),
    );
    await setNumber(page, "solutions", 10);
    await expect(tooManyText(page)).toBeVisible();

    answered.use(bodyOf(lesson, distinct(21)));
    await focusUntil(page, () => answered.urls.length > 1);

    await expect(tooManyText(page)).toBeVisible();
    await expect(field(page)).toHaveCount(0);

    answered.use(bodyOf(lesson, distinct(10)));
    await focusUntil(page, () => answered.urls.length > 2);

    // the number of the form was kept, so all ten solutions are shown
    await expect(tooManyText(page)).toBeHidden();
    await expect(field(page)).toHaveValue("10");
    await expect.poll(() => shownIds(page, ids)).toHaveLength(10);
  });

  test("shows a new solution only after the analyses are asked for again, and lets it change the choice", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { answered, lesson } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => bodyOf(current, [baseProgram(), nearBase(), stranger()]),
    );
    await expect.poll(() => shownIds(page, ids)).toEqual([1002, 1003]);

    answered.use(
      bodyOf(lesson, [baseProgram(), nearBase(), stranger(), stranger2()]),
    );
    // nothing asks for the analyses again by itself
    await expect(field(page)).toHaveValue("2");
    expect(answered.urls).toHaveLength(1);
    expect(await shownIds(page, ids)).toEqual([1002, 1003]);

    await focusUntil(page, () => answered.urls.length > 1);

    // the two strangers are the most distant pair now
    await expect.poll(() => shownIds(page, ids)).toEqual([1003, 1004]);
  });

  test("shows solutions which are analysed after the page was opened once the analyses are asked for again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { answered, lesson } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      () => analysesBody([]),
    );
    await expect(field(page)).toHaveValue("2");
    expect(await shownIds(page, ids)).toEqual([]);

    answered.use(
      bodyOf(lesson, [baseProgram(), withLiteral("20"), stranger()]),
    );
    await focusUntil(page, () => answered.urls.length > 1);

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1003]);
    await expect(panes(page)).toHaveCount(2);
  });

  test("lets the same student fill two places with an older solution (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody([
        studentOf(lesson, { id: 1001, ast: baseProgram(), solutionId: 1 }),
        studentOf(lesson, {
          id: 1001,
          ast: stranger(),
          solutionId: 2,
          latest: false,
        }),
        studentOf(lesson, { id: 1002, ast: baseProgram(), solutionId: 3 }),
      ]),
    );

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1001]);
    await expect(panes(page)).toHaveCount(2);
  });
});
