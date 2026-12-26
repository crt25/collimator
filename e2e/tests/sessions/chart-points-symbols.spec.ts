import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  moveOnChart,
  openChart,
  readPicture,
  referenceAnalysis,
} from "./chart-points-helpers";

const chart = (page: Page): Locator => page.getByTestId("analysis-chart");

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the reference and the starred points", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws a reference solution as the reference symbol and not as a circle", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [], (lesson) => [
      referenceAnalysis(lesson, { parts: [{ statements: 2 }], title: "Model" }),
    ]);

    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    const picture = await readPicture(page);
    expect(picture.circles).toEqual([]);
    // one analysis: 8 plus the border width 5
    expect(picture.symbols[0].width).toBe(13);
    expect(picture.symbols[0].height).toBe(13);
    expect(picture.symbols[0].fill).toBe("green");
    expect(picture.legend.map((entry) => entry.text)).toEqual([
      "All tests pass",
    ]);
  });

  test("shows the title of a reference solution and its number in the tooltip", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [], (lesson) => [
      referenceAnalysis(lesson, { parts: [{ statements: 2 }], title: "Model" }),
    ]);
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    await moveOnChart(page, (await readPicture(page)).symbols[0]);

    await expect(chart(page)).toContainText(
      /Number of Reference Solutions\s*1/,
    );
    await expect(chart(page)).toContainText("Model");
  });

  test("shows the initial task solution under its own name in the tooltip", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [], (lesson) => [
      referenceAnalysis(lesson, {
        parts: [{ statements: 2 }],
        title: "Model",
        initial: true,
      }),
    ]);
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    await moveOnChart(page, (await readPicture(page)).symbols[0]);

    await expect(chart(page)).toContainText("Initial Task Solution");
    await expect(chart(page)).not.toContainText("Model");
  });

  test("draws a starred student as a star three times the size of a circle", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [false], starred: true },
    ]);

    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    const picture = await readPicture(page);
    expect(picture.circles).toEqual([]);
    expect(picture.symbols[0].width).toBe(39);
    expect(picture.symbols[0].fill).toBe("red");
    expect(picture.legend.map((entry) => entry.text)).toEqual([
      "No test passes",
    ]);
  });

  test("draws a star for the whole point when a starred student shares it with another", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true], starred: true },
      { statements: 2, tests: [true] },
    ]);

    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    const picture = await readPicture(page);
    expect(picture.circles).toEqual([]);
    // two analyses: 16 plus the border width 5, three times
    expect(picture.symbols[0].width).toBe(63);
  });

  test("draws the reference symbol when a reference solution and a starred student share a point", async ({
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
      [{ statements: 2, tests: [true], starred: true }],
      (lesson) => [referenceAnalysis(lesson, { parts: [{ statements: 2 }] })],
    );

    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    const picture = await readPicture(page);
    expect(picture.circles).toEqual([]);
    // two analyses: 16 plus the border width 5, once
    expect(picture.symbols[0].width).toBe(21);
  });

  test("counts a reference solution as one analysis of its point", async ({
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
      (lesson) => [referenceAnalysis(lesson, { parts: [{ statements: 2 }] })],
    );

    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    // three analyses: 24 plus the border width 5
    expect((await readPicture(page)).symbols[0].width).toBe(29);
    expect((await readPicture(page)).circles).toEqual([]);
  });
});
