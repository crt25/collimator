import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  bridgeStubHtml,
  classesPath,
  classPath,
  createStoredClass,
  createStoredLesson,
  EditorDialogs,
  holdAnswer,
  openCreateForm,
  routeBridgeApp,
  sessionPath,
  uniqueName,
  watchPage,
} from "./buttons-and-feedback-helpers";

test.describe("the spinner of a page which loads", () => {
  test.describe("signed in", () => {
    test.beforeEach(async ({ context }) => {
      await useAdminUser(context);
    });

    test("shows a spinner and no table while the list loads, then the table", async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const classId = await createStoredClass(request, apiURL, uniqueName());
      const held = await holdAnswer(page, "GET", classesPath);

      await page.goto(`${baseURL}/class`);

      await expect(page.getByRole("progressbar")).toBeVisible();
      await expect(page.getByRole("table")).toHaveCount(0);
      expect(held.seen()).toBe(1);

      held.release();

      await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
      await expect(page.getByRole("progressbar")).toHaveCount(0);
    });

    test("keeps the spinner until every request of the page has been answered", async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const classId = await createStoredClass(request, apiURL, uniqueName());
      const { sessionId } = await createStoredLesson(request, apiURL, {
        classId,
        title: `spinner lesson ${uniqueName()}`,
      });
      const held = await holdAnswer(page, "GET", classPath(classId));
      const lessonAnswered = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === sessionPath(classId, sessionId),
      );

      await page.goto(
        `${baseURL}/class/${classId}/session/${sessionId}/detail`,
      );

      await lessonAnswered;
      expect(held.seen()).toBe(1);
      await expect(page.getByRole("progressbar")).toBeVisible();
      await expect(page.getByTestId("session-form")).toHaveCount(0);

      held.release();

      await expect(page.getByTestId("session-form")).toBeVisible();
      await expect(page.getByRole("progressbar")).toHaveCount(0);
    });

    test("shows a spinner in the editor while the embedded app loads, and removes it when the app answers", async ({
      page,
      baseURL,
    }) => {
      const app = await routeBridgeApp(page);
      let open = (): void => {};
      const gate = new Promise<void>((resolve) => (open = resolve));
      await page.route(/\/scratch\/edit(\?|$)/, async (route) => {
        await gate;
        await route.fulfill({
          contentType: "text/html",
          body: bridgeStubHtml,
        });
      });
      const form = await openCreateForm(page, baseURL!);
      const dialogs = new EditorDialogs(page, form);

      await form.editButton.click();

      await expect(dialogs.editor).toBeVisible();
      await expect(dialogs.editor.getByRole("progressbar")).toBeVisible();
      expect(app.requests()).toEqual([]);

      open();

      await expect(dialogs.saveButton).toBeEnabled();
      await expect(dialogs.editor.getByRole("progressbar")).toHaveCount(0);
    });
  });

  test.describe("signed out", () => {
    test("shows the heading and a spinner of the logout page", async ({
      page,
      baseURL,
    }) => {
      const pageSeen = await watchPage(page, {
        texts: ["You are being logged out..."],
        roles: ["progressbar"],
      });

      await page.goto(`${baseURL}/logout`);

      // the page leaves for the login page at once: it was seen on the way
      await page.waitForURL(/\/login$/);
      expect(await pageSeen.seen()).toEqual(
        expect.arrayContaining([
          "text:You are being logged out...",
          "role:progressbar",
        ]),
      );
    });

    test("shows the heading and a spinner of the redirect page while the sign-in is being checked", async ({
      page,
      baseURL,
    }) => {
      // the identity provider is never asked: its requests wait and are dropped
      let drop = (): void => {};
      const gate = new Promise<void>((resolve) => (drop = resolve));
      await page.route(
        (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
        async (route) => {
          await gate;
          await route.abort();
        },
      );

      await page.goto(`${baseURL}/login/oidc-redirect`);

      await expect(
        page.getByText("You are being authenticated..."),
      ).toBeVisible();
      await expect(page.getByRole("progressbar")).toBeVisible();

      drop();

      await expect(page.getByText("Authentication failed")).toBeVisible();
      await expect(page.getByRole("progressbar")).toHaveCount(0);
    });
  });
});
