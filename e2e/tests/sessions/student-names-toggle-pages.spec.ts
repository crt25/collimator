import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  anonymizeSwitch,
  expect,
  lessonPath,
  makeLesson,
  openProgress,
} from "./student-names-helpers";

const pages = [
  { name: "the progress page", path: "progress", task: false },
  { name: "the analysis page", path: "analysis", task: true },
  {
    name: "the page of dissimilar pairs",
    path: "dissimilar-pairs",
    task: true,
  },
  {
    name: "the page of dissimilar solutions",
    path: "dissimilar-solutions",
    task: true,
  },
  { name: "the showcase page", path: "showcase", task: true },
  { name: "the list of the students of a task", path: "student", task: true },
];

test.describe("where the switch of the names is offered", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const entry of pages) {
    test(`offers it on ${entry.name} of a lesson which is not anonymous`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
      const address = entry.task
        ? `${lessonPath(lesson)}/${entry.path}`
        : `/class/${lesson.classId}/session/${lesson.sessionId}/${entry.path}`;

      await page.goto(`${baseURL}${address}`);

      await expect(anonymizeSwitch(page)).toHaveCount(1);
      await expect(anonymizeSwitch(page)).toBeChecked();
    });

    test(`does not offer it on ${entry.name} of an anonymous lesson`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
      const address = entry.task
        ? `${lessonPath(lesson)}/${entry.path}`
        : `/class/${lesson.classId}/session/${lesson.sessionId}/${entry.path}`;

      await page.goto(`${baseURL}${address}`);

      // the breadcrumb names the lesson once the page has loaded it
      await expect(page.getByText(lesson.title).first()).toBeVisible();
      await expect(anonymizeSwitch(page)).toHaveCount(0);
    });
  }

  test("offers it on the page of the students of a class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });

    await page.goto(`${baseURL}/class/${lesson.classId}/students`);

    await expect(anonymizeSwitch(page)).toHaveCount(1);
    await expect(anonymizeSwitch(page)).toBeChecked();
  });

  test("offers it on the page of the students of a class after a page of an anonymous lesson which has none", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    await openProgress(page, baseURL!, lesson);
    await expect(page.getByText(lesson.title).first()).toBeVisible();
    await expect(anonymizeSwitch(page)).toHaveCount(0);

    await page.goto(`${baseURL}/class/${lesson.classId}/students`);

    await expect(anonymizeSwitch(page)).toHaveCount(1);
  });
});
