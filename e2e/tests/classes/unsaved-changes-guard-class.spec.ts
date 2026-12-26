import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import {
  breadcrumb,
  cancelLeaving,
  confirmLeaving,
  createStoredClass,
  leaveModal,
  link,
  openDetail,
  openFromList,
  uniqueName,
  watchReports,
} from "./unsaved-changes-guard-helpers";

test.describe("the guard on the class form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.describe("/class/create", () => {
    let form: ClassFormPageModel;
    let name: string;

    test.beforeEach(async ({ page, baseURL }) => {
      form = await openFromList(page, baseURL!);
      name = uniqueName();
    });

    test("asks again at the next click after the question was cancelled", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(name);
      await link(page, "Classes").click();
      await expect(leaveModal(page)).toBeVisible();
      await cancelLeaving(page);

      await link(page, "Classes").click();

      await expect(leaveModal(page)).toBeVisible();
      await expect(page).toHaveURL(`${baseURL}/class/create`);
      await confirmLeaving(page);
      await expect(page).toHaveURL(`${baseURL}/class`);
    });

    test("goes to the last link clicked, not the first, after the question was cancelled", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(name);
      await link(page, "Classes").click();
      await expect(leaveModal(page)).toBeVisible();
      await cancelLeaving(page);

      await link(page, "Home").click();
      await expect(leaveModal(page)).toBeVisible();
      await confirmLeaving(page);

      await expect(page).toHaveURL(`${baseURL}/`);
    });

    test("does not stop a footer link, which loads the page again and drops the typed name (known quirk?)", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(name);
      await page.evaluate(() => {
        (window as unknown as { pageMarker?: boolean }).pageMarker = true;
      });

      await link(page, "Impressum").click();

      await expect(page).toHaveURL(`${baseURL}/impressum`);
      await expect(leaveModal(page)).toHaveCount(0);
      // the marker is gone: the page was loaded again, not changed by the router
      await expect
        .poll(() => page.evaluate(() => "pageMarker" in window))
        .toBe(false);
    });

    test("closes the question like Cancel when Escape is pressed", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(name);
      await link(page, "Classes").click();
      await expect(leaveModal(page)).toBeVisible();

      await page.keyboard.press("Escape");

      await expect(leaveModal(page)).toHaveCount(0);
      await expect(page).toHaveURL(`${baseURL}/class/create`);
      await expect(form.inputs.className).toHaveValue(name);
      await link(page, "Classes").click();
      await expect(leaveModal(page)).toBeVisible();
    });

    test("closes the question like Cancel when the page beside it is clicked", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(name);
      await link(page, "Classes").click();
      await expect(leaveModal(page)).toBeVisible();

      // hovering waits until the question has stopped moving and takes events
      await leaveModal(page).getByTestId("cancel-button").hover();
      await page.mouse.click(2, 2);

      await expect(leaveModal(page)).toHaveCount(0);
      await expect(page).toHaveURL(`${baseURL}/class/create`);
      await expect(form.inputs.className).toHaveValue(name);
    });

    test("shows no error of the page while the navigation is stopped", async ({
      page,
      baseURL,
    }) => {
      const reports = watchReports(page);
      await form.inputs.className.fill(name);

      await link(page, "Classes").click();

      await expect(leaveModal(page)).toBeVisible();
      await cancelLeaving(page);
      await link(page, "Classes").click();
      await expect(leaveModal(page)).toBeVisible();
      await expect(page).toHaveURL(`${baseURL}/class/create`);
      await expect(page.getByText("Application error")).toHaveCount(0);
      await expect(page.getByText("Internal Server Error")).toHaveCount(0);
      expect(reports.pageErrors).toEqual([]);
      expect(
        reports.consoleErrors.filter((text) =>
          /NavigationObserver|Uncaught/.test(text),
        ),
      ).toEqual([]);
    });

    test("asks nothing at the next link after the question was confirmed", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(name);
      await link(page, "Classes").click();
      await confirmLeaving(page);
      await expect(page).toHaveURL(`${baseURL}/class`);

      await link(page, "Home").click();

      await expect(page).toHaveURL(`${baseURL}/`);
      await expect(leaveModal(page)).toHaveCount(0);
    });

    test("does not guard a reload and drops the typed name (known quirk?)", async ({
      page,
    }) => {
      const dialogs: string[] = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.type());
        void dialog.dismiss();
      });
      await form.inputs.className.fill(name);

      await page.reload();

      const reloaded = await ClassFormPageModel.create(page);
      await expect(reloaded.inputs.className).toHaveValue("");
      expect(dialogs).toEqual([]);
    });
  });

  test.describe("/class/{id}/detail", () => {
    let classId: number;
    let name: string;
    let form: ClassFormPageModel;

    test.beforeEach(async ({ page, baseURL, request, apiURL }) => {
      name = uniqueName();
      classId = await createStoredClass(request, apiURL, name);
      form = await openDetail(page, baseURL!, classId);
      await expect(form.inputs.className).toHaveValue(name);
    });

    test("leaves without a question when the change was put back", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(`${name} changed`);
      await form.inputs.className.fill(name);
      await expect(form.submitButton).toBeDisabled();

      await breadcrumb(page).getByRole("link", { name: "Classes" }).click();

      await expect(page).toHaveURL(`${baseURL}/class`);
      await expect(leaveModal(page)).toHaveCount(0);
    });

    test("leaves at once after a cancelled question when the change is put back", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(`${name} changed`);
      await breadcrumb(page).getByRole("link", { name: "Classes" }).click();
      await expect(leaveModal(page)).toBeVisible();
      await cancelLeaving(page);

      await form.inputs.className.fill(name);
      await breadcrumb(page).getByRole("link", { name: "Classes" }).click();

      await expect(page).toHaveURL(`${baseURL}/class`);
      await expect(leaveModal(page)).toHaveCount(0);
    });

    test("does not stop a link to the page the form is on", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(`${name} changed`);

      await page.getByTestId("class-details-tab").click();
      await breadcrumb(page).getByRole("link", { name }).click();

      await expect(leaveModal(page)).toHaveCount(0);
      await expect(page).toHaveURL(`${baseURL}/class/${classId}/detail`);
      await expect(form.inputs.className).toHaveValue(`${name} changed`);
    });
  });
});
