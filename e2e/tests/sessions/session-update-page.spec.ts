import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  breadcrumb,
  browserTitle,
  closeStudents,
  createStoredLesson,
  createUpdateSetup,
  detailRoute,
  heading,
  joinLessonAsStudent,
  lockedDescription,
  lockedTitle,
  openDetail,
  tab,
  UpdateSetup,
  viewOnlyTitle,
} from "./session-update-helpers";

test.describe("/class/{id}/session/{id}/detail page", () => {
  let setup: UpdateSetup;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await createUpdateSetup(request, apiURL, { isAnonymous: false });
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the stored lesson in the heading, the browser title and the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId: setup.classId,
      title: `${setup.className} lesson`,
      description: "A description of the lesson.",
      // not in the order of creation, to see that the stored order is kept
      taskIds: [setup.allTaskIds[2], setup.allTaskIds[0], setup.allTaskIds[1]],
      isAnonymous: false,
    });

    const form = await openDetail(page, baseURL!, lesson);

    await expect(heading(page, lesson.title)).toHaveCount(1);
    await expect(page).toHaveTitle(browserTitle(lesson.title));
    await expect(form.inputs.title).toHaveValue(lesson.title);
    await expect(form.inputs.description).toHaveValue(lesson.description);
    await expect(form.sharingTypeText).toHaveText("Private");
    await expect
      .poll(() => form.getSelectedTaskIds())
      .toEqual([setup.allTaskIds[2], setup.allTaskIds[0], setup.allTaskIds[1]]);
  });

  test("leads from home over the class and its lessons to the lesson in the breadcrumb", async ({
    page,
    baseURL,
  }) => {
    await openDetail(page, baseURL!, setup);
    const base = `/class/${setup.classId}`;

    await expect(breadcrumb(page).getByRole("listitem")).toHaveText([
      "Home",
      "Classes",
      setup.className,
      "Lessons",
      setup.title,
    ]);
    const links = breadcrumb(page).getByRole("link");
    await expect(links).toHaveCount(5);
    await expect(links.nth(0)).toHaveAttribute("href", "/");
    await expect(links.nth(1)).toHaveAttribute("href", "/class");
    await expect(links.nth(2)).toHaveAttribute("href", `${base}/detail`);
    await expect(links.nth(3)).toHaveAttribute("href", `${base}/session`);
    await expect(links.nth(4)).toHaveAttribute(
      "href",
      `${base}/session/${setup.sessionId}/progress`,
    );
  });

  test("offers the tabs Lesson Details, Tasks and Progress with Lesson Details selected", async ({
    page,
    baseURL,
  }) => {
    await openDetail(page, baseURL!, setup);
    const prefix = `/class/${setup.classId}/session/${setup.sessionId}`;

    await expect(page.getByRole("tab")).toHaveText([
      "Lesson Details",
      "Tasks",
      "Progress",
    ]);
    await expect(tab(page, "Lesson Details")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(tab(page, "Tasks")).toHaveAttribute("aria-selected", "false");
    await expect(tab(page, "Progress")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(
      page.getByTestId("session-lesson-details-tab"),
    ).toHaveAttribute("href", `${prefix}/detail`);
    await expect(page.getByTestId("session-tasks-tab")).toHaveAttribute(
      "href",
      `${prefix}/task`,
    );
    await expect(page.getByTestId("session-progress-tab")).toHaveAttribute(
      "href",
      `${prefix}/progress`,
    );
  });

  test("lets the admin edit a lesson without students in full: no notice, tasks removable, sharing type open", async ({
    page,
    baseURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);

    await expect(page.getByText(lockedTitle)).toHaveCount(0);
    await expect(page.getByText(viewOnlyTitle)).toHaveCount(0);
    await expect(form.submitButton).toBeVisible();
    await expect(form.inputs.title).toBeEnabled();
    await expect(form.sharingTypeTrigger).toBeEnabled();
    await expect(form.inputs.addTaskSelect).toBeVisible();
    for (const taskId of [setup.allTaskIds[0], setup.allTaskIds[1]]) {
      await expect(
        form.selectedItem(taskId).getByTestId("remove-task"),
      ).toBeVisible();
    }
  });

  test("locks the stored tasks and the sharing type of a lesson with students and says so", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId: setup.classId,
      title: `${setup.className} anonymous`,
      taskIds: [setup.allTaskIds[0], setup.allTaskIds[1]],
      isAnonymous: true,
    });
    await joinLessonAsStudent(browser, page, baseURL!, lesson);

    const form = await openDetail(page, baseURL!, lesson);

    await expect(page.getByText(lockedTitle)).toBeVisible();
    await expect(page.getByText(lockedDescription)).toBeVisible();
    await expect(page.getByText(viewOnlyTitle)).toHaveCount(0);
    await expect(form.sharingTypeTrigger).toBeDisabled();
    await expect(form.inputs.title).toBeEnabled();
    await expect(form.inputs.addTaskSelect).toBeVisible();
    for (const taskId of [setup.allTaskIds[0], setup.allTaskIds[1]]) {
      await expect(
        form.selectedItem(taskId).getByTestId("remove-task"),
      ).toHaveCount(0);
    }
  });

  test("shows a lesson of another teacher read-only with the notice", async ({
    context,
    page,
    baseURL,
  }) => {
    // the stored login is the admin's: it is changed in the page to a teacher
    // who is not the teacher of the class
    await context.addInitScript(() => {
      const raw = window.localStorage.getItem("authenticationState");
      if (raw) {
        const state = JSON.parse(raw);
        state.role = "TEACHER";
        state.userId = state.userId + 1000;
        window.localStorage.setItem(
          "authenticationState",
          JSON.stringify(state),
        );
      }
    });

    const form = await openDetail(page, baseURL!, setup);

    await expect(page.getByText(viewOnlyTitle)).toBeVisible();
    await expect(
      page.getByText(
        "You are viewing a lesson created by another user. Only the creator can edit this lesson.",
      ),
    ).toBeVisible();
    await expect(page.getByText(lockedTitle)).toHaveCount(0);
    await expect(form.inputs.title).toBeDisabled();
    await expect(form.submitButton).toHaveCount(0);
  });

  test("shows titles and descriptions with quotes, markup and non-Latin letters as plain text", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = `<b>x</b> "q" Ünï 日本 ${setup.className}`;
    const lesson = await createStoredLesson(request, apiURL, {
      classId: setup.classId,
      title,
      description: '<i>y</i> & "z" 日本',
      taskIds: [],
    });

    const form = await openDetail(page, baseURL!, lesson);

    await expect(heading(page, title)).toHaveCount(1);
    await expect(page).toHaveTitle(browserTitle(title));
    await expect(form.inputs.title).toHaveValue(title);
    await expect(form.inputs.description).toHaveValue('<i>y</i> & "z" 日本');
    await expect(page.locator("main b, main i")).toHaveCount(0);
    await expect(breadcrumb(page).getByRole("listitem").last()).toHaveText(
      title,
    );
  });

  test("offers the actions menu of the lesson next to the heading", async ({
    page,
    baseURL,
  }) => {
    await openDetail(page, baseURL!, setup);

    const button = page.getByTestId(
      `session-${setup.sessionId}-actions-dropdown-button`,
    );
    await expect(button).toBeVisible();
    await button.click();
    await expect(page.getByText("Copy Lesson Link")).toBeVisible();
    await expect(page.getByText("Delete Lesson")).toBeVisible();
    expect(page.url()).toContain(detailRoute(setup));
  });
});
