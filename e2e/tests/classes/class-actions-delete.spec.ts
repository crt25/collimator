import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { makeGate } from "../robustness/data-loading-helpers";
import {
  askToDelete,
  chooseFrench,
  classPages,
  classPath,
  classStatus,
  confirmButton,
  countDeletes,
  countRequests,
  deletedText,
  deleteFailedText,
  expectNotShown,
  holdAnswer,
  listPath,
  makeClass,
  modal,
  nameOf,
  openClassPage,
  pageOf,
  routeRealClasses,
  spinner,
  toast,
  trigger,
  waitForDelete,
  deleteItem,
} from "./class-actions-helpers";

/** Lets the answers of the class list wait for the gate, whatever else answers them. */
const holdListFrom = async (page: Page, gate: Promise<void>): Promise<void> => {
  await page.route(
    (url) => url.pathname === listPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      await gate;
      try {
        await route.fallback();
      } catch {
        // the page went away while the answer was held
      }
    },
  );
};

test.describe("deleting a class from its pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const which of classPages) {
    test(`deletes the class from the ${which} page, tells so and leads to the list of classes`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const klass = await makeClass(request, apiURL);
      await routeRealClasses(page, (item) => item.id === klass.id);
      const deletes = countDeletes(page, klass.id);
      await openClassPage(page, baseURL!, klass.id, which);
      await askToDelete(page, klass.id);

      const deleted = waitForDelete(page, klass.id);
      await confirmButton(page).click();
      const response = await deleted;

      expect(response.status()).toBe(200);
      expect(new URL(response.url()).pathname).toBe(classPath(klass.id));
      // the answer names the class which was deleted
      expect(await response.json()).toMatchObject({
        id: klass.id,
        name: klass.name,
      });
      await expect(toast(page, deletedText)).toBeVisible();
      await expect(toast(page, deleteFailedText)).toHaveCount(0);
      await page.waitForURL(`${baseURL}/class`);
      await expect(page.getByTestId("class-list")).toBeVisible();
      await expect(nameOf(page, klass.id)).toHaveCount(0);
      expect(deletes.count).toBe(1);
      expect(await classStatus(request, apiURL, klass.id)).toBe(404);
    });
  }

  test("leaves the other classes alone: only the class which was confirmed goes", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const doomed = await makeClass(request, apiURL);
    const kept = await makeClass(request, apiURL);
    await routeRealClasses(
      page,
      (item) => item.id === doomed.id || item.id === kept.id,
    );
    await page.goto(`${baseURL}/class`);
    await expect(nameOf(page, doomed.id)).toBeVisible();
    await expect(nameOf(page, kept.id)).toBeVisible();
    await openClassPage(page, baseURL!, doomed.id);
    await askToDelete(page, doomed.id);

    await confirmButton(page).click();

    await page.waitForURL(`${baseURL}/class`);
    await expect(nameOf(page, kept.id)).toHaveText(kept.name);
    await expect(nameOf(page, doomed.id)).toHaveCount(0);
    expect(await classStatus(request, apiURL, doomed.id)).toBe(404);
    expect(await classStatus(request, apiURL, kept.id)).toBe(200);
  });

  test("shows the list without the class at once after the redirect, not the list the page kept", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const doomed = await makeClass(request, apiURL);
    const kept = await makeClass(request, apiURL);
    await routeRealClasses(
      page,
      (item) => item.id === doomed.id || item.id === kept.id,
    );
    await page.goto(`${baseURL}/class`);
    await expect(nameOf(page, doomed.id)).toBeVisible();
    await expect(nameOf(page, kept.id)).toBeVisible();
    // go on inside the page, so that the list the page has kept is the one it could show
    await nameOf(page, doomed.id).click();
    await page.waitForURL(`${baseURL}${pageOf(doomed.id, "detail")}`);
    await expect(trigger(page, doomed.id)).toBeVisible();
    const lists = countRequests(page, "GET", listPath);
    const { gate, open } = makeGate();
    await holdListFrom(page, gate);
    await askToDelete(page, doomed.id);

    const deleted = waitForDelete(page, doomed.id);
    await confirmButton(page).click();
    expect((await deleted).status()).toBe(200);
    await page.waitForURL(`${baseURL}/class`);

    // the answer of the list is held: whatever is drawn comes from what the page kept
    await expect.poll(() => lists.count()).toBeGreaterThan(0);
    await expect(nameOf(page, doomed.id)).toHaveCount(0);
    await expect(nameOf(page, kept.id)).toHaveCount(0);
    await expect(spinner(page)).toBeVisible();

    open();

    await expect(nameOf(page, kept.id)).toBeVisible();
    await expect(nameOf(page, doomed.id)).toHaveCount(0);
  });

  test("shows the page of a class which was deleted as an error, without the class and without its menu", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);
    const deleted = waitForDelete(page, klass.id);
    await confirmButton(page).click();
    expect((await deleted).status()).toBe(200);
    await page.waitForURL(`${baseURL}/class`);

    const answered = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        new URL(response.url()).pathname === classPath(klass.id),
    );
    await page.goto(`${baseURL}${pageOf(klass.id, "detail")}`);

    expect((await answered).status()).toBe(404);
    await expect(spinner(page)).toHaveCount(0);
    await expect(trigger(page, klass.id)).toHaveCount(0);
    await expect(page.getByText(klass.name)).toHaveCount(0);
    await expect(page.getByTestId("class-form")).toHaveCount(0);
  });

  test("closes the question at once and waits for the answer before it tells anything or leaves the page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const held = await holdAnswer(page, "DELETE", classPath(klass.id));
    const lists = countRequests(page, "GET", listPath);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await confirmButton(page).click();

    await expect.poll(() => held.seen()).toBe(1);
    await expect(modal(page)).toBeHidden();
    await expect(trigger(page, klass.id)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    await expectNotShown(toast(page, deleteFailedText));
    expect(new URL(page.url()).pathname).toBe(pageOf(klass.id, "detail"));
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
    // the list is not asked for before the class is gone
    expect(lists.count()).toBe(0);

    held.release();

    await expect(toast(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/class`);
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
  });

  test("shows the texts of the menu, of the question and of the toast in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await openClassPage(page, baseURL!, klass.id);
    await chooseFrench(page);

    await trigger(page, klass.id).click();
    // the menu names the action with a noun, the question and the button with a verb
    await expect(deleteItem(page, klass.id)).toHaveText(
      "Effacement de la classe",
    );
    await deleteItem(page, klass.id).click();

    await expect(modal(page).getByRole("heading")).toHaveText(
      "Effacer la classe",
    );
    await expect(modal(page)).toContainText(
      "Êtes-vous sûr ? Vous ne pourrez pas annuler cette action ensuite.",
    );
    await expect(confirmButton(page)).toHaveText("Effacer la classe");
    await expect(
      modal(page).getByRole("button", { name: "Annuler", exact: true }),
    ).toBeVisible();

    await confirmButton(page).click();

    await expect(toast(page, "La classe a été effacée.")).toBeVisible();
    await page.waitForURL(`${baseURL}/class`);
    await expect(toast(page, deletedText)).toHaveCount(0);
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
  });
});
