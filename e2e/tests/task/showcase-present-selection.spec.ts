import { Locator, Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { watchConsole } from "../robustness/data-loading-helpers";
import { analysesPathOf } from "../sessions/starred-solutions-helpers";
import { expectKnownDefect } from "./task-form-fields-helpers";
import {
  createPresentLesson,
  createShowcaseLesson,
  invalidSelectionLog,
  openAddress,
  openPresent,
  presentBase,
  presentPath,
  routeShowApp,
} from "./showcase-present-helpers";

/** What the page logs on its first render, when the route has no parameters yet. */
const firstRenderLog = `${invalidSelectionLog} undefined`;

/** The messages of the invalid-selection log, in the order they were written. */
const invalidLogs = (watched: ReturnType<typeof watchConsole>): string[] =>
  watched.lines
    .filter((line) => line.text.startsWith(invalidSelectionLog))
    .map((line) => line.text);

/** Opens the address without waiting for the page to show anything. */
const gotoAddress = async (
  page: Page,
  baseURL: string,
  address: string,
): Promise<void> => {
  await useAdminUser(page.context());
  await page.goto(`${baseURL}${address}`);
};

const applicationError = (page: Page): Locator =>
  page.getByText("Application error: a client-side exception has occurred");

test.describe("/class/{id}/session/{id}/task/{id}/showcase/present: the selection in the address", () => {
  test("shows the no-selection text when the address has no selection", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const watched = watchConsole(page);

    const present = await openAddress(page, baseURL!, presentBase(lesson));

    await expect(present.heading).toBeVisible();
    await expect(present.noSelection).toBeVisible();
    await expect(present.previous).toHaveCount(0);
    await expect(present.next).toHaveCount(0);
    await expect(present.slides).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(invalidLogs(watched)).toEqual([firstRenderLog]);
  });

  test("shows the no-selection text for an empty list and logs nothing about it", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const watched = watchConsole(page);

    const present = await openAddress(page, baseURL!, presentPath(lesson, []));

    await expect(present.noSelection).toBeVisible();
    await expect(present.previous).toHaveCount(0);
    await expect(present.slides).toHaveCount(0);
    expect(invalidLogs(watched)).toEqual([firstRenderLog]);
  });

  test("shows the no-selection text and logs the text when the selection is not valid JSON", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const watched = watchConsole(page);

    const present = await openAddress(
      page,
      baseURL!,
      `${presentBase(lesson)}?selected=${encodeURIComponent("not json")}`,
    );

    await expect(present.noSelection).toBeVisible();
    await expect(present.previous).toHaveCount(0);
    expect(invalidLogs(watched)).toEqual([
      firstRenderLog,
      `${invalidSelectionLog} not json`,
    ]);
  });

  for (const [label, value] of [
    ["an object", '{"a":1}'],
    ["a number", "5"],
    ["a string", '"x"'],
    ["null", "null"],
  ]) {
    test(`shows the no-selection text without a log when the selection is ${label}`, async ({
      baseURL,
      apiURL,
      request,
      page,
    }) => {
      const lesson = await createShowcaseLesson(request, apiURL);
      const watched = watchConsole(page);

      const present = await openAddress(
        page,
        baseURL!,
        `${presentBase(lesson)}?selected=${encodeURIComponent(value)}`,
      );

      await expect(present.noSelection).toBeVisible();
      await expect(present.previous).toHaveCount(0);
      expect(invalidLogs(watched)).toEqual([firstRenderLog]);
    });
  }

  test("logs an invalid selection on the first render even when the selection is valid (known quirk?)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 1);
    await routeShowApp(page);
    const watched = watchConsole(page);

    const present = await openPresent(page, baseURL!, lesson, [students[0].id]);

    await present.expectCurrent(`1.${students[0].nickname}`);
    // the route has no parameters yet on the first render, so the page reads
    // "undefined" as a selection and complains about it
    expect(invalidLogs(watched)).toEqual([firstRenderLog]);
  });

  test("takes the page down when no selected id matches a solution (known defect)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 1);
    await routeShowApp(page);
    const present = await openPresent(page, baseURL!, lesson, [students[0].id]);
    await present.expectCurrent(`1.${students[0].nickname}`);

    const analyses = page.waitForResponse(
      (response) => new URL(response.url()).pathname === analysesPathOf(lesson),
    );
    await gotoAddress(page, baseURL!, presentPath(lesson, ["STUDENT:999999"]));
    await analyses;

    await expectKnownDefect(
      expect(present.heading).toBeVisible({ timeout: 1000 }),
    );
    await expect(applicationError(page)).toBeVisible();
  });

  test("takes the page down when the selected ids are not strings (known defect)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 1);
    await routeShowApp(page);
    const present = await openPresent(page, baseURL!, lesson, [students[0].id]);
    await present.expectCurrent(`1.${students[0].nickname}`);

    const analyses = page.waitForResponse(
      (response) => new URL(response.url()).pathname === analysesPathOf(lesson),
    );
    await gotoAddress(
      page,
      baseURL!,
      `${presentBase(lesson)}?selected=${encodeURIComponent("[1,2]")}`,
    );
    await analyses;

    await expectKnownDefect(
      expect(present.heading).toBeVisible({ timeout: 1000 }),
    );
    await expect(applicationError(page)).toBeVisible();
  });

  test("takes the page down when the selection has a broken percent encoding (known defect)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    // the control: text which is not JSON is caught and answered with the text
    const control = await openAddress(
      page,
      baseURL!,
      `${presentBase(lesson)}?selected=${encodeURIComponent("not json")}`,
    );
    await expect(control.noSelection).toBeVisible();

    await gotoAddress(
      page,
      baseURL!,
      `${presentBase(lesson)}?selected=%E0%A4%A`,
    );

    await expectKnownDefect(
      expect(control.noSelection).toBeVisible({ timeout: 1000 }),
    );
    await expect(applicationError(page)).toBeVisible();
  });
});
