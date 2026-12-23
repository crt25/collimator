import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import {
  adminId,
  chooseTeacher,
  expectKnownDefect,
  leaveModal,
  leaveQuestion,
  openCreateForm,
  openCreateFormFromList,
  teacherValue,
  uniqueName,
} from "./class-create-helpers";

test.describe("leaving /class/create", () => {
  let form: ClassFormPageModel;

  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.describe("from the list", () => {
    test.beforeEach(async ({ page, baseURL }) => {
      form = await openCreateFormFromList(page, baseURL!);
    });

    test("asks before leaving a form with a typed name through a link", async ({
      page,
      baseURL,
    }) => {
      const name = uniqueName();
      await form.inputs.className.fill(name);

      await page.getByRole("link", { name: "Classes" }).click();

      await expect(leaveModal(page)).toBeVisible();
      await expect(leaveModal(page).getByText(leaveQuestion)).toBeVisible();
      await expect(page).toHaveURL(`${baseURL}/class/create`);
      await expect(form.inputs.className).toHaveValue(name);
    });

    test("asks before leaving a form with only a chosen teacher", async ({
      page,
      baseURL,
    }) => {
      await chooseTeacher(form, adminId);

      await page.getByRole("link", { name: "Classes" }).click();

      await expect(leaveModal(page)).toBeVisible();
      await expect(page).toHaveURL(`${baseURL}/class/create`);
      await expect(teacherValue(form)).toHaveValue(String(adminId));
    });

    test("keeps the form when the question is cancelled", async ({
      page,
      baseURL,
    }) => {
      const name = uniqueName();
      await form.inputs.className.fill(name);
      await chooseTeacher(form, adminId);
      await page.getByRole("link", { name: "Classes" }).click();
      await expect(leaveModal(page)).toBeVisible();

      await leaveModal(page).getByTestId("cancel-button").click();

      await expect(leaveModal(page)).toHaveCount(0);
      await expect(page).toHaveURL(`${baseURL}/class/create`);
      await expect(form.inputs.className).toHaveValue(name);
      await expect(teacherValue(form)).toHaveValue(String(adminId));
      await expect(form.submitButton).toBeEnabled();
    });

    test("goes to the target of the link when the question is confirmed", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(uniqueName());
      await page.getByRole("link", { name: "Classes" }).click();

      await leaveModal(page).getByTestId("confirm-button").click();

      await expect(page).toHaveURL(`${baseURL}/class`);
    });

    test("leaves a form nobody typed in without a question", async ({
      page,
      baseURL,
    }) => {
      await page.getByRole("link", { name: "Classes" }).click();

      await expect(page).toHaveURL(`${baseURL}/class`);
      await expect(leaveModal(page)).toHaveCount(0);
    });

    test("still asks when the typing was taken back (known quirk?)", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill("something");
      await form.inputs.className.fill("");

      await page.getByRole("link", { name: "Classes" }).click();

      // an emptied field no longer equals the missing starting value
      await expect(leaveModal(page)).toBeVisible();
      await expect(page).toHaveURL(`${baseURL}/class/create`);
    });

    test("asks before the back button leaves a form with a typed name", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill("unsaved");

      await page.goBack();

      await expect(leaveModal(page)).toBeVisible();
      await leaveModal(page).getByTestId("cancel-button").click();
      await expect(leaveModal(page)).toHaveCount(0);
      await expect(form.inputs.className).toHaveValue("unsaved");
      // known defect: the address bar shows the class list, not the form
      await expectKnownDefect(
        expect(page).toHaveURL(`${baseURL}/class/create`, { timeout: 1000 }),
      );
    });
  });

  test("asks nothing for a pristine form opened by its address", async ({
    page,
    baseURL,
  }) => {
    form = await openCreateForm(page, baseURL!);

    await page.getByRole("link", { name: "Classes" }).click();

    await expect(page).toHaveURL(`${baseURL}/class`);
    await expect(leaveModal(page)).toHaveCount(0);
  });
});
