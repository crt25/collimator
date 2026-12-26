import { Browser, APIRequestContext, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { routeBridgeApp } from "../task/embedded-app-bridge-helpers";
import checkXPositionWithAssertion from "./tasks/scratch/check-x-position-with-assertion";
import {
  closeStudents,
  freshLesson,
  openAnalysed,
  realStudent,
  type Lesson,
  type Real,
} from "./starred-solutions-helpers";
import {
  numberField,
  pagePathOf,
  setNumber,
  shownIds,
  unordered,
  shownPairs,
  type Kind,
} from "./code-distance-helpers";

/** Two incorrect solutions of the task: one move, and a loop of moves. */
const single = (): Promise<Buffer> =>
  checkXPositionWithAssertion.solutions.incorrect[0]();
const repeated = (): Promise<Buffer> =>
  checkXPositionWithAssertion.solutions.incorrect[1]();

/** Real students who submitted the given solutions, with the lesson analysed. */
const prepare = async (
  page: Page,
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  solutions: (() => Promise<Buffer>)[],
): Promise<{ lesson: Lesson; students: Real[]; ids: number[] }> => {
  const lesson = await freshLesson(browser, baseURL, request, apiURL);
  const students: Real[] = [];
  for (const solution of solutions) {
    students.push(await realStudent(browser, lesson, await solution()));
  }
  for (const student of students) {
    await openAnalysed(page, baseURL, lesson, student);
  }

  return {
    lesson,
    students,
    ids: students.map((student) => student.studentId),
  };
};

const openPage = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  kind: Kind,
): Promise<void> => {
  await routeBridgeApp(page);
  await page.goto(`${baseURL}${pagePathOf(lesson, kind)}`);
  await numberField(page, kind).waitFor();
};

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs and dissimilar-solutions: real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows two real solutions which differ as one pair of the two students", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, ids } = await prepare(
      page,
      browser,
      baseURL!,
      request,
      apiURL,
      [single, repeated],
    );

    await openPage(page, baseURL!, lesson, "pairs");

    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(unordered([`${ids[0]}-${ids[1]}`]));
  });

  test("shows the same two real solutions on the solutions page when two are asked for", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, ids } = await prepare(
      page,
      browser,
      baseURL!,
      request,
      apiURL,
      [single, repeated],
    );

    await openPage(page, baseURL!, lesson, "solutions");

    await expect(numberField(page, "solutions")).toHaveValue("2");
    await expect
      .poll(async () => [...(await shownIds(page, ids))].sort((a, b) => a - b))
      .toEqual([...ids].sort((a, b) => a - b));
  });

  test("does not show two real solutions with the same content as a pair", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, ids } = await prepare(
      page,
      browser,
      baseURL!,
      request,
      apiURL,
      [single, single, repeated],
    );

    await openPage(page, baseURL!, lesson, "pairs");
    await setNumber(page, "pairs", 9);

    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(unordered([`${ids[0]}-${ids[2]}`, `${ids[1]}-${ids[2]}`]));
  });
});
