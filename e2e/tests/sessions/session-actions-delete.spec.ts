import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  askToDelete,
  chooseFrench,
  confirmButton,
  countDeletes,
  createActionsSetup,
  deletedText,
  deleteFailedText,
  deleteItem,
  lessonPages,
  lessonStatus,
  listPath,
  modal,
  openLessonPage,
  titleCells,
  toast,
  trigger,
  waitForDelete,
  lessonPath,
} from "./session-actions-helpers";

test.describe("deleting a lesson from its pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const which of lessonPages) {
    test(`deletes the lesson from the ${which} page, tells so and leads to the list of the class`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const setup = await createActionsSetup(request, apiURL, [{}, {}]);
      const [doomed, kept] = setup.lessons;
      const deletes = countDeletes(page, doomed);
      await openLessonPage(page, baseURL!, doomed, which);
      await askToDelete(page, doomed.sessionId);

      const deleted = waitForDelete(page, doomed);
      await confirmButton(page).click();
      const response = await deleted;

      expect(response.status()).toBe(200);
      expect(new URL(response.url()).pathname).toBe(lessonPath(doomed));
      await expect(toast(page, deletedText)).toBeVisible();
      await expect(toast(page, deleteFailedText)).toHaveCount(0);
      await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
      // only the lesson which was open is gone, the other one is untouched
      await expect(titleCells(page)).toHaveText([kept.title]);
      expect(deletes.count).toBe(1);
      expect(await lessonStatus(request, apiURL, doomed)).toBe(404);
      expect(await lessonStatus(request, apiURL, kept)).toBe(200);
    });
  }

  test("closes the question at once and waits for the answer before it tells anything or leaves the page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);
    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname === lessonPath(lesson),
      async (route) => {
        if (route.request().method() !== "DELETE") {
          return route.fallback();
        }
        await held;
        try {
          await route.fallback();
        } catch {
          // the page went away while the answer was held
        }
      },
    );
    await askToDelete(page, lesson.sessionId);

    await confirmButton(page).click();

    await expect(modal(page)).toBeHidden();
    await expect(trigger(page, lesson.sessionId)).toBeVisible();
    await expect(toast(page, deletedText)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(
      `/class/${lesson.classId}/session/${lesson.sessionId}/detail`,
    );

    release();

    await expect(toast(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
  });

  test("shows the texts of the menu, of the question and of the toast in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);
    await chooseFrench(page);

    await trigger(page, lesson.sessionId).click();
    await expect(deleteItem(page, lesson.sessionId)).toHaveText(
      "Effacer la leçon",
    );
    await expect(page.getByRole("menuitem")).toHaveText([
      "Copier le lien de la leçon",
      "Effacer la leçon",
    ]);
    await deleteItem(page, lesson.sessionId).click();

    await expect(modal(page)).toContainText(
      "Êtes-vous sûr ? Cette action ne peut pas être annulée ensuite.",
    );
    await expect(modal(page).getByRole("heading")).toHaveText(
      "Effacer la leçon",
    );
    await expect(
      modal(page).getByRole("button", { name: "Annuler", exact: true }),
    ).toBeVisible();
    await expect(confirmButton(page)).toHaveText("Effacer la leçon");

    await confirmButton(page).click();

    await expect(
      toast(page, "La leçon a été effacée avec succès"),
    ).toBeVisible();
    await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
    expect(await lessonStatus(request, apiURL, lesson)).toBe(404);
  });

  test("shows the deleted lesson from the cache after Back, and a second delete is offered (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL, [{}, {}]);
    const [doomed, kept] = setup.lessons;
    await openLessonPage(page, baseURL!, doomed);
    await askToDelete(page, doomed.sessionId);
    const deleted = waitForDelete(page, doomed);
    await confirmButton(page).click();
    expect((await deleted).status()).toBe(200);
    await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
    await expect(titleCells(page)).toHaveText([kept.title]);

    await page.goBack();

    // the page of the deleted lesson is drawn again with its menu, from the
    // answers the page kept
    await page.waitForURL(
      `${baseURL}/class/${doomed.classId}/session/${doomed.sessionId}/detail`,
    );
    await expect(trigger(page, doomed.sessionId)).toBeVisible();
    await askToDelete(page, doomed.sessionId);
    await expect(modal(page)).toBeVisible();
    expect(await lessonStatus(request, apiURL, doomed)).toBe(404);
  });
});
