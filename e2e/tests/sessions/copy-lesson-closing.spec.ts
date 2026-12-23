import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { chooseFrench } from "../task/solve-load-helpers";
import {
  countRequests,
  createStoredClass,
  createStoredLesson,
  isCopyRequest,
  openList,
  unique,
  waitForCopyResponse,
} from "./copy-lesson-helpers";

test.describe("/class/{id}/session copy dialog: closing, language and stale lists", () => {
  let targetId: number;
  let sourceId: number;
  let sourceName: string;
  let title: string;
  let lessonId: number;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    sourceName = unique("closing source");
    targetId = await createStoredClass(
      request,
      apiURL,
      unique("closing target"),
    );
    sourceId = await createStoredClass(request, apiURL, sourceName);
    title = unique("closing lesson");
    lessonId = (
      await createStoredLesson(request, apiURL, { classId: sourceId, title })
    ).sessionId;
  });

  test("closes with Cancel and opens empty again without sending anything", async ({
    page,
    baseURL,
  }) => {
    const requests = countRequests(page, isCopyRequest);
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(sourceId, lessonId);
    await expect(copy.confirmButton).toBeEnabled();

    await copy.cancelButton.click();

    await expect(copy.modal).toBeHidden();
    await copy.open();
    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect(copy.lessonSelect.trigger).toBeDisabled();
    await expect(copy.confirmButton).toBeDisabled();
    expect(requests.count()).toBe(0);
  });

  test("closes with Escape and opens empty again", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.classSelect.choose(sourceId);
    await expect(copy.classSelect.text).toHaveText(sourceName);

    await page.keyboard.press("Escape");

    await expect(copy.modal).toBeHidden();
    await copy.open();
    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.lessonSelect.trigger).toBeDisabled();
    await expect(copy.confirmButton).toBeDisabled();
  });

  test("closes with a click beside the dialog and opens empty again", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(sourceId, lessonId);

    await page.mouse.click(5, 5);

    await expect(copy.modal).toBeHidden();
    await copy.open();
    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect(copy.confirmButton).toBeDisabled();
  });

  test("shows the dialog and the success toast in the language of the header", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await chooseFrench(page);

    await expect(copy.openButton).toHaveText("Copier une leçon existante");
    await copy.open();

    await expect(
      copy.modal.getByText("Copier une leçon existante", { exact: true }),
    ).toBeVisible();
    await expect(copy.modal.getByText("Classe", { exact: true })).toBeVisible();
    await expect(copy.modal.getByText("Leçon", { exact: true })).toBeVisible();
    await expect(copy.classSelect.text).toHaveText("Sélectionner une classe");
    await expect(copy.lessonSelect.text).toHaveText("Sélectionner une leçon");
    await expect(copy.confirmButton).toHaveText("Copier");
    await expect(copy.cancelButton).toHaveText("Annuler");
    await copy.choose(sourceId, lessonId);
    const responded = waitForCopyResponse(page);
    await copy.confirmButton.click();
    const created = (await (await responded).json()).id as number;

    await expect(copy.successToast(created)).toContainText(
      "Leçon copiée avec succès",
    );
    await expect(copy.successToast(created)).toContainText("Aller à la leçon");
  });

  test("shows the description of the French dialog as the compiled messages have it, not as the locale file has it (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await chooseFrench(page);

    await copy.open();

    await expect(copy.classSelect.root).toBeVisible();
    // the locale file reads "Sélectionnez une leçon à copier."
    await expect(
      copy.modal.getByText("Sélectionnez une leçon existante à copier.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      copy.modal.getByText("Sélectionnez une leçon à copier.", { exact: true }),
    ).toHaveCount(0);
  });

  test("shows the network text of the dialog in the language of the header", async ({
    page,
    baseURL,
  }) => {
    await page.route(
      (url) => url.pathname === "/api/v0/classes",
      (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ status: 500, body: "{}" })
          : route.fallback(),
    );
    const copy = await openList(page, baseURL!, targetId);
    await chooseFrench(page);

    await copy.open();

    await expect(
      copy.modal.getByText(
        "Un problème de réseau est survenu. Veuillez fermer cette fenêtre et réessayer plus tard.",
        { exact: true },
      ),
    ).toBeVisible();
  });

  test("does not offer a class which was created after the list was loaded until the page is loaded again (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await expect
      .poll(() => copy.classSelect.ids())
      .toContain(sourceId.toString());
    await copy.cancelButton.click();
    await expect(copy.modal).toBeHidden();
    const lateName = unique("closing late class");
    const lateId = await createStoredClass(request, apiURL, lateName);

    await copy.open();

    await expect(copy.classSelect.option(lateId)).toHaveCount(0);

    await page.reload();
    const reloaded = await openList(page, baseURL!, targetId);
    await reloaded.open();
    await expect(reloaded.classSelect.option(lateId)).toHaveCount(1);
  });
});
