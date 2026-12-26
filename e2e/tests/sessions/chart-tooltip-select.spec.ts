import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { comparisonTag } from "./analysis-page-helpers";
import {
  boxOf,
  cards,
  clickEntry,
  nicknameFor,
  openChart,
  passing,
  placesAfter,
  readBox,
  referenceAnalysis,
} from "./chart-tooltip-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: choosing a solution with a name in the tooltip", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("adds the solution of the student whose name is clicked to the comparison", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [, second] = await placesAfter(page, 2);
    await expect(cards(page)).toHaveCount(0);

    await clickEntry(page, second, nicknameFor(1002));

    await expect(cards(page)).toHaveCount(1);
    await expect(
      page.getByTestId("star-analysis-STUDENT:9002-button"),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: nicknameFor(1002) }),
    ).toBeVisible();
  });

  test("adds the solution of the clicked name only, when a point holds several students", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 2, tests: passing(1, 2) },
      { statements: 2, tests: passing(1, 2) },
      { statements: 6, tests: passing(2, 2) },
    ]);
    const [point] = await placesAfter(page, 2);

    await clickEntry(page, point, nicknameFor(1002));

    await expect(cards(page)).toHaveCount(1);
    await expect(
      page.getByTestId("star-analysis-STUDENT:9002-button"),
    ).toBeVisible();
  });

  test("adds the reference solution whose title is clicked to the comparison", async ({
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
      [{ statements: 5, tests: passing(1, 1) }],
      (lesson) => [
        referenceAnalysis(lesson, {
          parts: [{ statements: 2 }],
          title: "model answer",
        }),
      ],
    );
    const [reference] = await placesAfter(page, 2);
    const tag = comparisonTag(page, "model answer");
    const unselected = await tag.evaluate((element) => element.className);
    const title = page.getByRole("heading", {
      name: "model answer",
      exact: true,
    });
    await expect(title).toHaveCount(0);

    await clickEntry(page, reference, "model answer");

    // a reference solution has no star button: the card is its heading
    await expect(title).toHaveCount(1);
    expect(await tag.evaluate((element) => element.className)).not.toBe(
      unselected,
    );
    await expect(cards(page)).toHaveCount(0);
  });

  test("adds a second name from another point and keeps the first", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [first, second] = await placesAfter(page, 2);

    await clickEntry(page, first, nicknameFor(1001));
    await expect(cards(page)).toHaveCount(1);
    await clickEntry(page, second, nicknameFor(1002));

    await expect(cards(page)).toHaveCount(2);
    await expect(
      page.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toBeVisible();
    await expect(
      page.getByTestId("star-analysis-STUDENT:9002-button"),
    ).toBeVisible();
  });

  test("keeps the box with its content while the pointer stays on it after a click", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [first] = await placesAfter(page, 2);

    await clickEntry(page, first, nicknameFor(1001));

    await expect(cards(page)).toHaveCount(1);
    await expect(boxOf(page)).toHaveCSS("opacity", "1");
    expect((await readBox(page)).points[0].groups[0].students?.titles).toEqual([
      nicknameFor(1001),
    ]);
  });

  test("adds the same name once when it is clicked twice", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [first] = await placesAfter(page, 2);

    await clickEntry(page, first, nicknameFor(1001));
    await expect(cards(page)).toHaveCount(1);
    await clickEntry(page, first, nicknameFor(1001));

    await expect(cards(page)).toHaveCount(1);
    await expect(
      page.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toBeVisible();
  });
});
