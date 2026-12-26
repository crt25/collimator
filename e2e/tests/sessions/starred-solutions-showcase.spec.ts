/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { test } from "../../helpers";
import { failRequests } from "../task/solve-submit-helpers";
import {
  analysesPathOf,
  closeOf,
  closeStudents,
  countRequestsTo,
  expect,
  freshLesson,
  openList,
  realStudent,
  referencePath,
  showcasePath,
  showcaseRow,
  star,
  storedOf,
  toasts,
  versions,
  waitForAnalysis,
  watchPageErrors,
} from "./starred-solutions-helpers";
import { referenceWithTree } from "./student-names-helpers";
import type { Page } from "@playwright/test";

const help = "Click on a student name to view their solution.";

/** Two starred students; the teacher's page is on the showcase of the task. */
const starredStudents = async (
  browser: Parameters<typeof freshLesson>[0],
  baseURL: string,
  request: Parameters<typeof freshLesson>[2],
  apiURL: string,
  page: Page,
) => {
  const lesson = await freshLesson(browser, baseURL, request, apiURL);
  const first = await realStudent(browser, lesson, await versions.first());
  const second = await realStudent(browser, lesson, await versions.second());
  await openList(page, baseURL, lesson);
  await waitForAnalysis(page, lesson, first.studentId, first.hash);
  await waitForAnalysis(page, lesson, second.studentId, second.hash);
  await star(request, apiURL, lesson, first.studentId, [first.hash]);
  await star(request, apiURL, lesson, second.studentId, [second.hash]);
  await page.goto(`${baseURL}${showcasePath(lesson)}`);
  await expect(page.getByRole("option")).toHaveCount(2);

  return { lesson, first, second };
};

test.describe("/class/{id}/session/{id}/task/{id}/showcase: removing a solution", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("lists the starred students first and the reference solution of the task last, which cannot be removed here", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const first = await realStudent(browser, lesson, await versions.first());
    const second = await realStudent(browser, lesson, await versions.second());
    const third = await realStudent(browser, lesson, await versions.third());
    await openList(page, baseURL!, lesson);
    for (const student of [first, second, third]) {
      await waitForAnalysis(page, lesson, student.studentId, student.hash);
    }
    await star(request, apiURL, lesson, first.studentId, [first.hash]);
    await star(request, apiURL, lesson, second.studentId, [second.hash]);
    await page.route(
      (url) => url.pathname === analysesPathOf(lesson),
      async (route) => {
        if (route.request().method() !== "GET") {
          return route.fallback();
        }
        const real = await route.fetch();
        const body = await real.json();
        body.referenceAnalyses = [
          { ...referenceWithTree(lesson), title: "model answer" },
        ];

        return route.fulfill({ response: real, json: body });
      },
    );

    await page.goto(`${baseURL}${showcasePath(lesson)}`);

    const rows = page.getByRole("option");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(2)).toContainText("3. model answer");
    await expect(closeOf(rows.nth(2))).toBeDisabled();
    await expect(closeOf(rows.nth(2))).toHaveText("𝓡");
    for (const index of [0, 1]) {
      await expect(rows.nth(index)).toContainText(`${index + 1}. `);
      await expect(closeOf(rows.nth(index))).toBeEnabled();
    }
    const named = await rows.allInnerTexts();
    expect(named.slice(0, 2).join(" ")).toContain(first.nickname);
    expect(named.slice(0, 2).join(" ")).toContain(second.nickname);
    expect(named.join(" ")).not.toContain(third.nickname);
  });

  test("unstars the solution of a row with its close button and leaves the other rows", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first, second } = await starredStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, first.studentId),
    );
    const others = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, second.studentId),
    );

    await closeOf(showcaseRow(page, first.nickname)).click();

    await expect(showcaseRow(page, first.nickname)).toHaveCount(0);
    await expect(showcaseRow(page, second.nickname)).toHaveCount(1);
    await expect(page.getByRole("option")).toHaveCount(1);
    expect(patches.bodies).toEqual([
      { isReference: false, solutionHashes: [first.hash] },
    ]);
    expect(others.count).toBe(0);
    expect(await storedOf(page, lesson, first.studentId)).toEqual([
      { hash: first.hash, isLatest: true, starred: false },
    ]);
    expect(await storedOf(page, lesson, second.studentId)).toEqual([
      { hash: second.hash, isLatest: true, starred: true },
    ]);
  });

  test("keeps the row and shows nothing when the request is refused, and the page raises an error (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first } = await starredStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    const errors = watchPageErrors(page);
    const refused = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" && response.status() === 500,
    );
    await failRequests(page, referencePath(lesson, first.studentId), 500);

    await closeOf(showcaseRow(page, first.nickname)).click();

    await refused;
    await expect.poll(() => errors.length).toBeGreaterThan(0);
    await expect(showcaseRow(page, first.nickname)).toHaveCount(1);
    await expect(page.getByRole("option")).toHaveCount(2);
    await expect(toasts(page)).toHaveCount(0);
    expect(await storedOf(page, lesson, first.studentId)).toEqual([
      { hash: first.hash, isLatest: true, starred: true },
    ]);
  });

  test("does not select the row when its close button is clicked", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first } = await starredStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    await expect(page.getByText(help)).toBeVisible();
    const refused = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" && response.status() === 500,
    );
    // the row stays, so the page can be seen after the click
    await failRequests(page, referencePath(lesson, first.studentId), 500);

    await closeOf(showcaseRow(page, first.nickname)).click();

    await refused;
    await expect(page.getByText(help)).toBeVisible();
    await expect(showcaseRow(page, first.nickname)).toHaveAttribute(
      "aria-selected",
      "false",
    );
    // a click on the name does select it
    await page.getByText(first.nickname, { exact: true }).click();
    await expect(page.getByText(help)).toHaveCount(0);
    await expect(showcaseRow(page, first.nickname)).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
