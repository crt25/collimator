import { Locator } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import {
  adminId,
  adminName,
  breadcrumb,
  browserTitle,
  chooseTeacher,
  classHeading,
  createStoredClass,
  createUser,
  leaveModal,
  leaveQuestion,
  nameBadge,
  openDetail,
  pristineHint,
  saveClass,
  tab,
  teacherBadge,
  teacherText,
  teacherValue,
  toasts,
  successText,
  uniqueName,
} from "./class-update-helpers";
import type { StoredUser } from "./class-update-helpers";

test.describe("/class/{id}/detail page", () => {
  let name: string;
  let classId: number;
  let form: ClassFormPageModel;
  let teacher: StoredUser;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    name = uniqueName();
    classId = await createStoredClass(request, apiURL, name);
    // the users are read when the page opens: this one has to exist by then
    teacher = await createUser(request, apiURL, {
      name: `cc teacher ${uniqueName()}`,
    });
    form = await openDetail(page, baseURL!, classId);
  });

  test("shows the class in the heading, the breadcrumb and the browser title", async ({
    page,
  }) => {
    await expect(classHeading(page, name)).toHaveCount(1);
    await expect(page).toHaveTitle(browserTitle(name));
    const crumb = breadcrumb(page).getByRole("link", { name });
    await expect(crumb).toHaveCount(1);
    await expect(crumb).toHaveAttribute("href", `/class/${classId}/detail`);
  });

  test("fills the form with the stored name and teacher", async () => {
    await expect(form.inputs.className).toHaveValue(name);
    await expect(teacherText(form)).toHaveText(adminName);
    await expect(teacherValue(form)).toHaveValue(String(adminId));
  });

  test("disables Save with a hint and shows no mark while nothing is changed", async () => {
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
    await expect(nameBadge(form)).toHaveCount(0);
    await expect(teacherBadge(form)).toHaveCount(0);
  });

  test("marks the name as edited and enables Save when the name is changed", async () => {
    await form.inputs.className.fill(`${name} changed`);

    await expect(nameBadge(form)).toHaveCount(1);
    await expect(teacherBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();
    await expect(form.submitButton).not.toHaveAttribute("title", /./);
  });

  test("marks only the teacher as edited and enables Save when the teacher is changed", async () => {
    await chooseTeacher(form, teacher.id);

    await expect(teacherBadge(form)).toHaveCount(1);
    await expect(nameBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();
  });

  test("takes the mark away and disables Save when the name is put back", async () => {
    await form.inputs.className.fill(`${name} changed`);
    await expect(nameBadge(form)).toHaveCount(1);

    await form.inputs.className.fill(name);

    await expect(nameBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
  });

  test("lists the users by name in the teacher select and marks the teacher of the class", async ({
    page,
  }) => {
    await form.inputs.teacherId.click();

    const option = (id: number): Locator =>
      page.getByTestId(`select-option-${id}`);
    await expect(option(adminId)).toHaveText(adminName);
    await expect(option(teacher.id)).toHaveText(teacher.name!);
    await expect(option(adminId)).toHaveAttribute("data-state", "checked");
    await expect(option(teacher.id)).not.toHaveAttribute(
      "data-state",
      "checked",
    );
  });

  test("marks the details tab and leads to the lessons and the students", async ({
    page,
    baseURL,
  }) => {
    await expect(tab(page, "Class Details")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(tab(page, "Lessons")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(tab(page, "Students")).toHaveAttribute(
      "aria-selected",
      "false",
    );

    await page.getByTestId("class-students-tab").click();
    await expect(page).toHaveURL(`${baseURL}/class/${classId}/students`);

    await page.goBack();
    await page.getByTestId("class-sessions-tab").click();
    await expect(page).toHaveURL(`${baseURL}/class/${classId}/session`);
  });

  test.describe("leaving with edits", () => {
    test("asks before leaving with an edited name and keeps the form when cancelled", async ({
      page,
      baseURL,
    }) => {
      const edited = `${name} changed`;
      await form.inputs.className.fill(edited);

      await breadcrumb(page).getByRole("link", { name: "Classes" }).click();

      await expect(leaveModal(page).getByText(leaveQuestion)).toBeVisible();
      await leaveModal(page).getByTestId("cancel-button").click();
      await expect(leaveModal(page)).toHaveCount(0);
      await expect(page).toHaveURL(`${baseURL}/class/${classId}/detail`);
      await expect(form.inputs.className).toHaveValue(edited);
    });

    test("leaves without a question once the edits are saved", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.className.fill(`${name} changed`);
      await saveClass(page, form, classId);
      await expect(toasts(page, successText)).toBeVisible();
      await expect(form.submitButton).toBeDisabled();

      await breadcrumb(page).getByRole("link", { name: "Classes" }).click();

      await expect(page).toHaveURL(`${baseURL}/class`);
      await expect(leaveModal(page)).toHaveCount(0);
    });
  });
});
