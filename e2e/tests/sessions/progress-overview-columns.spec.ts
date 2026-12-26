import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  bodyRows,
  cellOf,
  chooseFrench,
  emptyState,
  expect,
  freshId,
  headerCells,
  makeLesson,
  mockWork,
  namesOnPage,
  addRoster,
  nicknameFor,
  openProgress,
  openProgressWithClassOrder,
  progressList,
  solutionDto,
  taskHeader,
  linkOf,
} from "./progress-overview-helpers";

test.describe("/class/{id}/session/{id}/progress: the columns", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("has a column for the name and one for each task, numbered in the order of the lesson, and no other", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, {
      isAnonymous: true,
      taskCount: 3,
    });
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId: freshId(), tests: [true] })],
    });

    await openProgress(page, baseURL!, lesson);

    await expect(headerCells(page)).toHaveText([
      "Name",
      "Task 1",
      "Task 2",
      "Task 3",
    ]);
    await expect(cellOf(bodyRows(page).first(), 3)).toBeVisible();
    await expect(bodyRows(page).first().getByRole("cell")).toHaveCount(4);
  });

  test("links the title of each task column to the submissions of that task, in the order of the lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, {
      isAnonymous: true,
      taskCount: 3,
    });
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId: freshId(), tests: [true] })],
    });
    await openProgress(page, baseURL!, lesson);
    await expect(headerCells(page)).toHaveCount(4);

    for (const [index, taskId] of lesson.taskIds.entries()) {
      await expect(taskHeader(page, taskId)).toHaveText(`Task ${index + 1}`);
      await expect(taskHeader(page, taskId)).toHaveAttribute(
        "href",
        `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/student`,
      );
    }

    await taskHeader(page, lesson.taskIds[1]).click();

    await expect(page).toHaveURL(
      new RegExp(
        `/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[1]}/student$`,
      ),
    );
  });

  test("shows only the name column, with a row for each student of the class, when the lesson has no tasks", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, {
      isAnonymous: false,
      taskCount: 0,
    });
    const ids = await addRoster(workerConfig, lesson.classId, 2);

    const order = await openProgressWithClassOrder(page, baseURL!, lesson, ids);

    await expect(headerCells(page)).toHaveText(["Name"]);
    await expect(namesOnPage(page)).toHaveText(
      order.map((id) => nicknameFor(id)),
    );
    for (const row of await bodyRows(page).all()) {
      await expect(row.getByRole("cell")).toHaveCount(1);
    }
  });

  test("shows the empty state and the title of the browser tab in French when the language is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    await openProgress(page, baseURL!, lesson);
    await expect(emptyState(page)).toHaveText(
      "There is no progress data available.",
    );

    await chooseFrench(page);

    await expect(emptyState(page)).toHaveText(
      "Il n'y a pas encore de données sur le travail des élèves.",
    );
    await expect(page).toHaveTitle(
      `ClassMosaic - Progression - ${lesson.title}`,
    );
  });

  test("shows the invite button in French, but the compiled French messages still hold the English label (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    await openProgress(page, baseURL!, lesson);
    await chooseFrench(page);
    await expect(emptyState(page)).toHaveText(
      "Il n'y a pas encore de données sur le travail des élèves.",
    );
    await expect(
      page.getByRole("button", { name: "Invite Student" }),
    ).toBeVisible();

    await expectKnownDefect(
      expect(
        page.getByRole("button", { name: "Inviter un élève" }),
      ).toBeVisible({ timeout: 1000 }),
    );
  });

  test("shows the column titles and the three statuses in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const finished = freshId();
    const started = freshId();
    await mockWork(page, lesson, {
      solutions: [
        solutionDto({ lesson, studentId: finished, tests: [true] }),
        solutionDto({ lesson, studentId: started, tests: [false] }),
      ],
    });
    await openProgress(page, baseURL!, lesson);
    await expect(bodyRows(page)).toHaveCount(2);

    await chooseFrench(page);

    await expect(headerCells(page)).toHaveText([
      "Nom",
      "Activité 1",
      "Activité 2",
    ]);
    await expect(cellOf(bodyRows(page).nth(0), 1)).toHaveText("Complété");
    await expect(cellOf(bodyRows(page).nth(1), 1)).toHaveText("Incomplet");
    await expect(cellOf(bodyRows(page).nth(0), 2)).toHaveText("Pas commencé");
    await expect(progressList(page).getByText("Complete")).toHaveCount(0);
    await expect(progressList(page).getByText("Not Started")).toHaveCount(0);
    await expect(linkOf(cellOf(bodyRows(page).nth(0), 1))).toHaveCount(1);
  });
});
