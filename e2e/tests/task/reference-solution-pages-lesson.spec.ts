/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  breadcrumb,
  closeStudents,
  createStoredTaskWithSolutions,
  entryOf,
  failRequests,
  formLocator,
  formOf,
  holdRequests,
  joinLesson,
  lessonNotice,
  lessonRoute,
  loadFailedText,
  paragraph,
  RsLesson,
  sessionPath,
  classPath,
  sharedLesson,
  solutionsPath,
  downloadPath,
  spinner,
  tab,
  taskRoute,
  editButtonText,
  isResponse,
} from "./reference-solution-pages-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/reference-solutions page", () => {
  let free: RsLesson;
  let used: RsLesson;

  test.beforeEach(
    async ({ context, browser, baseURL, request, apiURL }, testInfo) => {
      await useAdminUser(context);
      free = await sharedLesson(
        "free",
        browser,
        baseURL!,
        request,
        apiURL,
        testInfo,
      );
    },
  );

  test.afterEach(async () => {
    await closeStudents();
  });

  const sharedUsed = (
    browser: Parameters<typeof sharedLesson>[1],
    baseURL: string,
    request: Parameters<typeof sharedLesson>[3],
    apiURL: string,
    testInfo: Parameters<typeof sharedLesson>[5],
  ) => sharedLesson("used", browser, baseURL, request, apiURL, testInfo);

  test("shows the title of the task as the heading, without the description and the task actions", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${lessonRoute(free)}`);
    await formOf(page);

    await expect(paragraph(page, free.title)).toHaveCount(1);
    await expect(paragraph(page, free.description)).toHaveCount(0);
    await expect(
      page.getByTestId(`task-${free.taskId}-actions-dropdown-button`),
    ).toHaveCount(0);
    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - Edit Task - ${free.title}$`),
    );
  });

  test("tells where the solutions can be edited, with and without students in the lesson", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    used = await sharedUsed(browser, baseURL!, request, apiURL, testInfo);

    for (const lesson of [free, used]) {
      await page.goto(`${baseURL}${lessonRoute(lesson)}`);
      await formOf(page);

      await expect(page.getByText(lessonNotice)).toBeVisible();
      await expect(
        page.getByText("reference solutions detail", { exact: true }),
      ).toHaveCSS("text-decoration-line", "underline");
    }
  });

  test("opens the editable page of the task from the link of the notice", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${lessonRoute(free)}`);
    await formOf(page);

    await page.getByText("reference solutions detail", { exact: true }).click();

    await page.waitForURL(`${baseURL}${taskRoute(free.taskId)}`);
    const model = await formOf(page);
    await expect(model.addReferenceSolutionButton).toBeVisible();
    await expect(model.getTitleInput(free.entries[0].id)).toBeEnabled();
  });

  test("lists the solutions read-only whether or not students joined, with no way to add, edit, remove or save", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    used = await sharedUsed(browser, baseURL!, request, apiURL, testInfo);
    const patches: string[] = [];
    page.on("request", (sent) => {
      if (sent.method() === "PATCH") {
        patches.push(sent.url());
      }
    });

    for (const lesson of [free, used]) {
      await page.goto(`${baseURL}${lessonRoute(lesson)}`);
      const model = await formOf(page);

      await expect(page.getByTestId(/^solution-/)).toHaveCount(
        lesson.entries.length,
      );
      for (const entry of lesson.entries) {
        await expect(model.getTitleInput(entry.id)).toHaveValue(entry.title);
        await expect(model.getTitleInput(entry.id)).toBeDisabled();
        await expect(model.getDescriptionTextarea(entry.id)).toHaveValue(
          entry.description,
        );
        await expect(model.getDescriptionTextarea(entry.id)).toBeDisabled();
        await expect(entryOf(page, entry.id)).toBeVisible();
        await expect(model.getEditSolutionButton(entry.id)).toHaveCount(0);
        await expect(page.getByTestId(`remove-task-${entry.id}`)).toHaveCount(
          0,
        );
      }
      await expect(model.addReferenceSolutionButton).toHaveCount(0);
      await expect(model.submitButton).toHaveCount(0);
      await expect(page.getByText(editButtonText)).toHaveCount(0);
    }
    expect(patches).toEqual([]);
  });

  test("selects the Reference Solutions tab and names the class and the lesson in the breadcrumb", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${lessonRoute(free)}`);
    await formOf(page);
    const base = `/class/${free.classId}`;

    await expect(tab(page, "Reference Solutions")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(tab(page, "Task Details")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(page.getByRole("tab")).toHaveCount(7);
    await expect(breadcrumb(page).getByRole("listitem")).toHaveText([
      "Home",
      "Classes",
      free.className,
      "Lessons",
      free.sessionName,
      "Tasks",
    ]);
    const links = breadcrumb(page).getByRole("link");
    await expect(links.nth(2)).toHaveAttribute("href", `${base}/detail`);
    await expect(links.nth(3)).toHaveAttribute("href", `${base}/session`);
    await expect(links.nth(4)).toHaveAttribute(
      "href",
      `${base}/session/${free.sessionId}/progress`,
    );
  });

  test("shows the message and no form or heading when the class cannot be loaded or does not exist", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", classPath(free.classId), { status: 500 });

    await page.goto(`${baseURL}${lessonRoute(free)}`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);

    await page.goto(
      `${baseURL}/class/99999999/session/${free.sessionId}/task/${free.taskId}/reference-solutions`,
    );

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);
  });

  test("shows the message and no form when the lesson cannot be loaded, does not exist or belongs to another class", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    used = await sharedUsed(browser, baseURL!, request, apiURL, testInfo);
    await failRequests(page, "GET", sessionPath(free.classId, free.sessionId), {
      status: 500,
    });

    await page.goto(`${baseURL}${lessonRoute(free)}`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);

    await page.goto(
      `${baseURL}/class/${free.classId}/session/99999999/task/${free.taskId}/reference-solutions`,
    );

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);

    // the lesson of another class
    await page.goto(
      `${baseURL}/class/${free.classId}/session/${used.sessionId}/task/${free.taskId}/reference-solutions`,
    );

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
  });

  test("shows the message and no form when the solutions cannot be loaded", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", solutionsPath(free.taskId), {
      status: 500,
    });

    await page.goto(`${baseURL}${lessonRoute(free)}`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);
  });

  test("shows the message and no form when only the task file cannot be loaded", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", downloadPath(free.taskId), {
      status: 500,
    });
    const loaded = page.waitForResponse(
      isResponse("GET", solutionsPath(free.taskId)),
    );

    await page.goto(`${baseURL}${lessonRoute(free)}`);

    // the solutions arrived
    expect((await loaded).status()).toBe(200);
    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);
  });

  test("shows nothing until the lesson has answered, then the form", async ({
    page,
    baseURL,
  }) => {
    const held = await holdRequests(
      page,
      "GET",
      sessionPath(free.classId, free.sessionId),
    );

    await page.goto(`${baseURL}${lessonRoute(free)}`);

    await expect(spinner(page)).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, free.title)).toHaveCount(0);
    await expect(page.getByText(loadFailedText)).toHaveCount(0);

    held.release();

    await formOf(page);
    await expect(paragraph(page, free.title)).toHaveCount(1);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("opens for a task which is not part of the lesson and shows its solutions (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const other = await createStoredTaskWithSolutions(request, apiURL, 2);

    await page.goto(`${baseURL}${lessonRoute(free, other.taskId)}`);
    const model = await formOf(page);

    await expect(paragraph(page, other.title)).toHaveCount(1);
    await expect(page.getByTestId(/^solution-/)).toHaveCount(2);
    for (const entry of other.entries) {
      await expect(model.getTitleInput(entry.id)).toHaveValue(entry.title);
      await expect(model.getTitleInput(entry.id)).toBeDisabled();
    }
    await expect(breadcrumb(page).getByText(free.className)).toBeVisible();
    await expect(page.getByText(loadFailedText)).toHaveCount(0);
  });

  test("sends an anonymous student who opens the page of their lesson to the teacher login and shows no solutions", async ({
    browser,
    baseURL,
  }) => {
    const student = await joinLesson(browser, free);

    await student.goto(`${baseURL}${lessonRoute(free)}`);

    await expect(
      student.getByRole("heading", { name: "Teacher Login" }),
    ).toBeVisible();
    await expect(student).toHaveURL(
      `${baseURL}/login?redirectUri=${lessonRoute(free)}`,
    );
    await expect(formLocator(student)).toHaveCount(0);
    await expect(student.getByText(free.entries[0].title)).toHaveCount(0);
    await expect(student.locator("input[value^='entry']")).toHaveCount(0);
  });
});
