import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  breadcrumb,
  createLessonOf,
  createStoredJupyterTask,
  createStoredTask,
  createTableSetup,
  deleteTaskThroughApi,
  emptyText,
  expectTitles,
  leaveAndComeBack,
  openTasks,
  patchLesson,
  renameTaskThroughApi,
  rowOf,
  rows,
  table,
  tab,
  tasksPagePath,
  unique,
  createStoredClass,
  createStoredLesson,
} from "./session-task-table-helpers";

test.describe("/class/{id}/session/{id}/task rows", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a row with the id, the name and the task type of each task of the lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("row task one"),
      unique("row task two"),
    ]);

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expect(rows(page)).toHaveCount(2);
    for (const [index, taskId] of setup.taskIds.entries()) {
      await expect(page.getByTestId(`task-${taskId}-id`)).toHaveText(
        String(taskId),
      );
      await expect(page.getByTestId(`task-${taskId}-title`)).toHaveText(
        setup.taskTitles[index],
      );
      await expect(page.getByTestId(`task-${taskId}-taskType`)).toHaveText(
        "Scratch",
      );
    }
    await expect(
      table(page).getByRole("columnheader", { name: "ID", exact: true }),
    ).toBeVisible();
    await expect(
      table(page).getByRole("columnheader", { name: "Name", exact: true }),
    ).toBeVisible();
    await expect(
      table(page).getByRole("columnheader", { name: "Task Type", exact: true }),
    ).toBeVisible();
  });

  test("writes the task type with a capital first letter and the rest in lower case", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("type class"),
    );
    const scratchId = await createStoredTask(request, apiURL, {
      title: unique("type scratch"),
      description: "A stored description.",
    });
    const jupyterId = await createStoredJupyterTask(
      request,
      apiURL,
      unique("type jupyter"),
    );
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("type lesson"),
      taskIds: [scratchId, jupyterId],
    });

    await openTasks(page, baseURL!, classId, lesson.sessionId);

    await expect(page.getByTestId(`task-${scratchId}-taskType`)).toHaveText(
      "Scratch",
    );
    await expect(page.getByTestId(`task-${jupyterId}-taskType`)).toHaveText(
      "Jupyter",
    );
  });

  test("does not list the public and private tasks of the task bank which are not in the lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("mixed in lesson"),
    ]);
    const publicId = await createStoredTask(request, apiURL, {
      title: unique("mixed public"),
      description: "A stored description.",
      isPublic: true,
    });
    const privateId = await createStoredTask(request, apiURL, {
      title: unique("mixed private"),
      description: "A stored description.",
    });

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expectTitles(page, setup.taskTitles);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByTestId(`task-${publicId}-title`)).toHaveCount(0);
    await expect(page.getByTestId(`task-${privateId}-title`)).toHaveCount(0);
  });

  test("lists in each of two lessons of one class only the tasks of that lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createTableSetup(request, apiURL, [
      unique("two lessons a"),
      unique("two lessons b"),
    ]);
    const other = await createStoredTask(request, apiURL, {
      title: unique("two lessons c"),
      description: "A stored description.",
    });
    const secondSessionId = await createLessonOf(
      request,
      apiURL,
      first.classId,
      [other, first.taskIds[0]],
    );

    await openTasks(page, baseURL!, first.classId, first.sessionId);
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByTestId(`task-${other}-title`)).toHaveCount(0);

    await openTasks(page, baseURL!, first.classId, secondSessionId);
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByTestId(`task-${other}-title`)).toHaveCount(1);
    await expect(
      page.getByTestId(`task-${first.taskIds[0]}-title`),
    ).toHaveCount(1);
    await expect(
      page.getByTestId(`task-${first.taskIds[1]}-title`),
    ).toHaveCount(0);
  });

  test("lists the tasks of the other lesson, not a remembered list, after a move between two lessons without a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createTableSetup(request, apiURL, [
      unique("moved a"),
      unique("moved b"),
    ]);
    const other = await createStoredTask(request, apiURL, {
      title: unique("moved c"),
      description: "A stored description.",
    });
    const secondSessionId = await createLessonOf(
      request,
      apiURL,
      first.classId,
      [other],
    );
    await openTasks(page, baseURL!, first.classId, first.sessionId);
    await expect(rows(page)).toHaveCount(2);

    await page.evaluate(
      (path) =>
        (
          window as unknown as {
            next: { router: { push: (p: string) => void } };
          }
        ).next.router.push(path),
      tasksPagePath(first.classId, secondSessionId),
    );

    await expect(page.getByTestId(`task-${other}-title`)).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    await expect(
      page.getByTestId(`task-${first.taskIds[0]}-title`),
    ).toHaveCount(0);
  });

  test("leaves a task out of the table after it was deleted from the task bank and keeps the others", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("deleted a"),
      unique("deleted b"),
      unique("deleted c"),
    ]);
    await deleteTaskThroughApi(request, apiURL, setup.taskIds[1]);

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expectTitles(page, [setup.taskTitles[0], setup.taskTitles[2]]);
    await expect(
      page.getByTestId(`task-${setup.taskIds[1]}-title`),
    ).toHaveCount(0);
  });

  test("shows the empty state and no table header for a lesson whose tasks were all deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("all deleted"),
    ]);
    await deleteTaskThroughApi(request, apiURL, setup.taskIds[0]);

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    await expect(rows(page)).toHaveCount(0);
    await expect(table(page).getByRole("columnheader")).toHaveCount(0);
  });

  test("lists the tasks in the order of the task bank, not in the order of the lesson (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = unique("order");
    const setup = await createTableSetup(
      request,
      apiURL,
      [`${prefix} first`, `${prefix} second`, `${prefix} third`],
      { lessonOrder: [2, 0, 1] },
    );

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expectTitles(page, [
      `${prefix} first`,
      `${prefix} second`,
      `${prefix} third`,
    ]);
  });

  test("shows the title of the lesson as the heading, the breadcrumbs and the lesson tabs with Tasks active", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("heading task"),
    ]);

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expect(
      page.getByRole("paragraph").filter({ hasText: setup.title }),
    ).toHaveCount(1);
    await expect(page.getByTestId("session-tasks-tab")).toBeVisible();
    await expect(tab(page, "Tasks")).toHaveAttribute("aria-selected", "true");
    await expect(tab(page, "Lesson Details")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(tab(page, "Progress")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(breadcrumb(page)).toContainText(setup.className);
    await expect(breadcrumb(page)).toContainText(setup.title);
  });

  test("shows no search field above the table although the name column could be filtered (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("search task"),
    ]);

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByTestId("table-search-input")).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
  });

  test("shows a title with markup as text", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = `<b>bold</b> & "q" ${Date.now()}`;
    const setup = await createTableSetup(request, apiURL, [title]);

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    const cell = page.getByTestId(`task-${setup.taskIds[0]}-title`);
    await expect(cell).toHaveText(title);
    await expect(cell.locator("b")).toHaveCount(0);
  });

  test("shows the new set of tasks after the lesson was edited", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("edited a"),
      unique("edited b"),
    ]);
    const added = await createStoredTask(request, apiURL, {
      title: unique("edited c"),
      description: "A stored description.",
    });
    await openTasks(page, baseURL!, setup.classId, setup.sessionId);
    await expect(rows(page)).toHaveCount(2);
    await patchLesson(
      request,
      apiURL,
      { classId: setup.classId, sessionId: setup.sessionId },
      {
        title: setup.title,
        description: "A stored lesson description.",
        taskIds: [setup.taskIds[1], added],
        isAnonymous: true,
      },
    );

    // the lesson is asked for again only after its answer is older than two seconds
    await expect(async () => {
      await leaveAndComeBack(page);
      await expect(page.getByTestId(`task-${added}-title`)).toBeVisible();
    }).toPass({ timeout: 20_000 });

    await expect(rows(page)).toHaveCount(2);
    await expect(
      page.getByTestId(`task-${setup.taskIds[0]}-title`),
    ).toHaveCount(0);
  });

  test("shows the new title of a task on the next visit after the task was renamed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("renamed old"),
    ]);
    await openTasks(page, baseURL!, setup.classId, setup.sessionId);
    await expectTitles(page, setup.taskTitles);
    const newTitle = unique("renamed new");
    await renameTaskThroughApi(request, apiURL, setup.taskIds[0], {
      title: newTitle,
    });

    // the list asks for the tasks again only after its answer is older than two seconds
    await expect(async () => {
      await leaveAndComeBack(page);
      await expectTitles(page, [newTitle]);
    }).toPass({ timeout: 20_000 });

    await expect(rowOf(page, setup.taskIds[0])).toHaveCount(1);
  });
});
