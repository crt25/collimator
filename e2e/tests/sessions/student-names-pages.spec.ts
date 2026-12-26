import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  analysisWithTree,
  expect,
  lessonPath,
  makeLesson,
  mockWork,
  referenceWithTree,
  showNames,
  startWithChoice,
  tree,
} from "./student-names-helpers";
import type { Page } from "@playwright/test";
import type { Lesson } from "../task/solve-submit-helpers";

// the ids give these nicknames (see the tests of the nicknames)
const first = { id: 7001, nickname: "frog-61" };
const second = { id: 7002, nickname: "galliform-62" };

const lessonWithTwoStudents = async (
  page: Page,
  request: Parameters<typeof makeLesson>[0],
  apiURL: string,
  options: { isAnonymous: boolean; starred?: "second" },
): Promise<Lesson> => {
  const lesson = await makeLesson(request, apiURL, options);
  await mockWork(page, lesson, {
    analyses: [
      analysisWithTree({
        lesson,
        studentId: first.id,
        tree: tree("break", 3),
        solutionId: 1,
      }),
      analysisWithTree({
        lesson,
        studentId: second.id,
        tree: tree("continue", 1),
        solutionId: 2,
        starred: options.starred === "second",
      }),
    ],
    references: [referenceWithTree(lesson)],
  });

  return lesson;
};

test.describe("the names on the pages of the analysis", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("names both students of a pair on the page of dissimilar pairs by their nicknames", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await lessonWithTwoStudents(page, request, apiURL, {
      isAnonymous: true,
    });

    await page.goto(`${baseURL}${lessonPath(lesson)}/dissimilar-pairs`);

    await expect(page.getByText(first.nickname, { exact: true })).toHaveCount(
      1,
    );
    await expect(page.getByText(second.nickname, { exact: true })).toHaveCount(
      1,
    );
  });

  test("names the students on the page of dissimilar solutions by their nicknames", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await lessonWithTwoStudents(page, request, apiURL, {
      isAnonymous: true,
    });

    await page.goto(`${baseURL}${lessonPath(lesson)}/dissimilar-solutions`);

    await expect(page.getByText(first.nickname, { exact: true })).toHaveCount(
      1,
    );
    await expect(page.getByText(second.nickname, { exact: true })).toHaveCount(
      1,
    );
  });

  test("lists the students of a group on the analysis page by their nicknames", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await lessonWithTwoStudents(page, request, apiURL, {
      isAnonymous: true,
    });

    await page.goto(`${baseURL}${lessonPath(lesson)}/analysis`);

    await expect(page.getByText(first.nickname, { exact: true })).toHaveCount(
      1,
    );
    await expect(page.getByText(second.nickname, { exact: true })).toHaveCount(
      1,
    );
  });

  test("names the starred student in the list of the showcase page by the nickname", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await lessonWithTwoStudents(page, request, apiURL, {
      isAnonymous: true,
      starred: "second",
    });

    await page.goto(`${baseURL}${lessonPath(lesson)}/showcase`);

    await expect(page.getByText(second.nickname, { exact: true })).toHaveCount(
      1,
    );
    await expect(page.getByText(first.nickname)).toHaveCount(0);
  });

  test("marks the starred student on the showcase page of a lesson which is not anonymous when the names are shown, as nothing can be decrypted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await lessonWithTwoStudents(page, request, apiURL, {
      isAnonymous: false,
      starred: "second",
    });
    await startWithChoice(page, showNames);

    await page.goto(`${baseURL}${lessonPath(lesson)}/showcase`);

    // nothing is encrypted in the answer, so the real name is not available
    await expect(
      page.getByText(`${second.nickname} Unable to decrypt identity`),
    ).toHaveCount(1);
  });
});
