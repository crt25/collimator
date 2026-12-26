/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  cannotShareTitle,
  createListSetup,
} from "../sessions/session-list-helpers";
import {
  actAsOtherTeacher,
  EditorDialogs,
  failureIn,
  freezeClock,
  icons,
  openCreateForm,
  passSeconds,
  routeBridgeApp,
  shareButton,
  shareModal,
  spinnerIn,
  successIn,
  watchConsole,
  watchTestIds,
} from "./buttons-and-feedback-helpers";

const refusedText = "Cannot save task: the app refused getTask";

test.describe("buttons with a busy and a result state", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a spinner on a navigation button, because the router returns a promise", async ({
    page,
    baseURL,
  }) => {
    const markers = await watchTestIds(page, icons);
    await page.goto(`${baseURL}/class`);
    const create = page.getByTestId("class-create-button");
    await expect(create).toBeEnabled();
    expect(await markers.seen()).toEqual([]);

    await create.click();

    await page.waitForURL(/\/class\/create$/);
    expect(await markers.seen()).toEqual(["loading-spinner"]);
  });

  test("does not rebuild the share button into a result: the success icon never appears (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, lessons } = await createListSetup(request, apiURL, [
      { title: "button lesson" },
    ]);
    const markers = await watchTestIds(page, icons);
    await page.goto(`${baseURL}/class/${classId}/session`);
    const share = shareButton(page, lessons[0].sessionId);
    await expect(share).toBeEnabled();
    const before = await share.elementHandle();

    await share.click();

    await expect(shareModal(page)).toBeVisible();
    // the table builds the button again when the dialog opens, so the result
    // of the click has no button left to be shown on
    await expect
      .poll(() => before!.evaluate((element) => element.isConnected))
      .toBe(false);
    await expect(share).toContainText("Share");
    await expect(successIn(share)).toHaveCount(0);
    expect(await markers.seen()).not.toContain("success-icon");
    expect(await markers.seen()).not.toContain("failure-icon");
  });

  test("disables the share button with an explanation for a teacher who does not teach the class", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, lessons } = await createListSetup(request, apiURL, [
      { title: "other teacher lesson" },
    ]);
    await actAsOtherTeacher(context);
    await page.goto(`${baseURL}/class/${classId}/session`);
    const row = page.getByRole("row").filter({
      has: page.getByTestId(`session-${lessons[0].sessionId}-title`),
    });

    const share = row.getByRole("button", { name: "Share" });

    await expect(share).toBeDisabled();
    await expect(share).toHaveAttribute("title", cannotShareTitle);
    await expect(spinnerIn(share)).toHaveCount(0);
  });

  test.describe("in the task editor", () => {
    const openEditor = async (
      page: Parameters<typeof routeBridgeApp>[0],
      baseURL: string,
    ) => {
      const app = await routeBridgeApp(page);
      const form = await openCreateForm(page, baseURL);
      const dialogs = new EditorDialogs(page, form);
      await dialogs.openLoadedEditor();

      return { app, dialogs };
    };

    test("acts at once and shows no marker when the handler returns nothing", async ({
      page,
      baseURL,
    }) => {
      const markers = await watchTestIds(page, icons);
      const { dialogs } = await openEditor(page, baseURL!);
      await expect(dialogs.question).toHaveCount(0);

      await dialogs.cancelButton.click();

      await expect(dialogs.question).toBeVisible();
      await expect(dialogs.editor).toBeVisible();
      expect(await markers.seen()).toEqual([]);
    });

    test("shows a spinner and disables the button while the handler is pending", async ({
      page,
      baseURL,
    }) => {
      const { app, dialogs } = await openEditor(page, baseURL!);
      app.behave("getTask", "hold");
      const save = dialogs.saveButton;
      await expect(spinnerIn(save)).toHaveCount(0);

      await save.click();

      await expect(spinnerIn(save)).toBeAttached();
      await expect(save).toBeDisabled();
      await app.waitForRequests("getTask", 1);
      expect(app.requests("getTask")).toHaveLength(1);

      app.release("getTask");

      await expect(dialogs.editor).toHaveCount(0);
      expect(app.requests("getTask")).toHaveLength(1);
    });

    test("shows the failure icon when the handler rejects, with the error told by the caller", async ({
      page,
      baseURL,
    }) => {
      const { app, dialogs } = await openEditor(page, baseURL!);
      app.behave("getTask", "error");
      const save = dialogs.saveButton;

      await save.click();

      await expect(failureIn(save)).toBeAttached();
      await expect(page.getByText(refusedText)).toBeVisible();
      await expect(dialogs.editor).toBeVisible();
      await expect(spinnerIn(save)).toHaveCount(0);
      await expect(successIn(save)).toHaveCount(0);
      await expect(save).toContainText("Save");
      await expect(failureIn(save)).toHaveCount(0);
    });

    test("ignores a click while the result icon is shown, although the button looks usable (known quirk?)", async ({
      page,
      baseURL,
    }) => {
      const { app, dialogs } = await openEditor(page, baseURL!);
      app.behave("getTask", "error");
      const save = dialogs.saveButton;
      await freezeClock(page);
      await save.click();
      await expect(failureIn(save)).toBeAttached();
      await app.waitForRequests("getTask", 1);
      await expect(save).toBeEnabled();

      await save.click();
      await save.click();

      await expect(failureIn(save)).toBeAttached();
      expect(app.requests("getTask")).toHaveLength(1);

      await passSeconds(page, 1);
      await expect(failureIn(save)).toHaveCount(0);
      expect(app.requests("getTask")).toHaveLength(1);

      await save.click();

      await app.waitForRequests("getTask", 2);
      expect(app.requests("getTask")).toHaveLength(2);
    });

    test("works again after the result, and a later success closes the editor", async ({
      page,
      baseURL,
    }) => {
      const { app, dialogs } = await openEditor(page, baseURL!);
      app.behave("getTask", "error");
      const save = dialogs.saveButton;
      await save.click();
      await expect(failureIn(save)).toBeAttached();
      await expect(failureIn(save)).toHaveCount(0);
      app.behave("getTask", "ok");

      await save.click();

      await expect(dialogs.editor).toHaveCount(0);
      expect(app.requests("getTask")).toHaveLength(2);
    });

    test("leaves no unhandled error when the handler rejects", async ({
      page,
      baseURL,
    }) => {
      const { app, dialogs } = await openEditor(page, baseURL!);
      app.behave("getTask", "error");
      const console = watchConsole(page);
      const crashes: string[] = [];
      page.on("pageerror", (error) => crashes.push(error.message));

      await dialogs.saveButton.click();

      await expect(failureIn(dialogs.saveButton)).toBeAttached();
      await expect(page.getByText(refusedText)).toBeVisible();
      expect(crashes).toEqual([]);
      expect(
        console.lines.filter((line) => /unhandled/i.test(line.text)),
      ).toEqual([]);
    });
  });
});
