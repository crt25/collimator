import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { actAs } from "../task/task-actions-helpers";
import {
  askToDelete,
  cancelButton,
  closeIcon,
  confirmButton,
  copyItem,
  countDeletes,
  createActionsSetup,
  deleteItem,
  deleteQuestion,
  lessonPages,
  lessonStatus,
  menuItems,
  modal,
  openLessonPage,
  pagePath,
  titleCells,
  trigger,
} from "./session-actions-helpers";

test.describe("the Actions menu of a lesson", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const which of lessonPages) {
    test(`offers the copy item first and the delete item on the ${which} page of the lesson`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const setup = await createActionsSetup(request, apiURL);
      const lesson = setup.lessons[0];
      await openLessonPage(page, baseURL!, lesson, which);
      await expect(menuItems(page)).toHaveCount(0);

      await trigger(page, lesson.sessionId).click();

      await expect(menuItems(page)).toHaveText([
        "Copy Lesson Link",
        "Delete Lesson",
      ]);
      await expect(copyItem(page)).toBeVisible();
      await expect(deleteItem(page, lesson.sessionId)).toBeVisible();
    });
  }

  test("closes the menu and asks before it deletes when the delete item is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    const deletes = countDeletes(page, lesson);
    await openLessonPage(page, baseURL!, lesson);

    await askToDelete(page, lesson.sessionId);

    await expect(modal(page).getByRole("heading")).toHaveText("Delete Lesson");
    await expect(modal(page)).toContainText(deleteQuestion);
    await expect(confirmButton(page)).toHaveText("Delete Lesson");
    await expect(cancelButton(page)).toBeVisible();
    await expect(menuItems(page)).toHaveCount(0);
    expect(deletes.count).toBe(0);
    expect(await lessonStatus(request, apiURL, lesson)).toBe(200);
  });

  test("keeps the lesson and the page when the question is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    const deletes = countDeletes(page, lesson);
    await openLessonPage(page, baseURL!, lesson);
    await askToDelete(page, lesson.sessionId);

    await cancelButton(page).click();

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(new URL(page.url()).pathname).toBe(pagePath(lesson, "detail"));
    expect(await lessonStatus(request, apiURL, lesson)).toBe(200);
    // the lesson is still in the list of its class
    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    await expect(titleCells(page)).toHaveText([lesson.title]);
  });

  test("keeps the lesson when the question is closed with the cross or with Escape", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    const deletes = countDeletes(page, lesson);
    await openLessonPage(page, baseURL!, lesson);

    await askToDelete(page, lesson.sessionId);
    await closeIcon(page).click();
    await expect(modal(page)).toBeHidden();

    await askToDelete(page, lesson.sessionId);
    await page.keyboard.press("Escape");
    await expect(modal(page)).toBeHidden();

    expect(deletes.count).toBe(0);
    expect(new URL(page.url()).pathname).toBe(pagePath(lesson, "detail"));
    expect(await lessonStatus(request, apiURL, lesson)).toBe(200);
  });

  test("offers both items to a teacher who teaches the class", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    // the class belongs to the admin, so the same user as a teacher is its teacher
    await actAs(context, { role: "TEACHER" });
    await openLessonPage(page, baseURL!, lesson);

    await trigger(page, lesson.sessionId).click();

    await expect(menuItems(page)).toHaveText([
      "Copy Lesson Link",
      "Delete Lesson",
    ]);
  });

  test("offers only the delete item to a teacher who does not teach the class", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await actAs(context, { role: "TEACHER", idOffset: 1000 });
    await openLessonPage(page, baseURL!, lesson);

    await trigger(page, lesson.sessionId).click();

    await expect(menuItems(page)).toHaveText(["Delete Lesson"]);
    await expect(copyItem(page)).toHaveCount(0);
    await expect(deleteItem(page, lesson.sessionId)).toBeVisible();
  });
});
