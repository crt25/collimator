import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { classList, emptyStateContent } from "../../selectors";
import { ClassDetailPageModel } from "./class-detail-page-model";
import { ClassFormPageModel } from "./class-form-page-model";
import { ClassListPageModel } from "./class-list-page-model";
import { createClass } from "./class-management";

const newClassName = "new class name";
let newClassId: number = -1;

let newClassTeacherId: number = -1;

const updatedClassName = "updated class name";
let updatedClassTeacherId: number = -1;

// Serial so a retry re-runs the whole group: these tests run in order and share
// state (an entity created by an earlier test, tracked via module-level ids).
// Playwright restarts the worker on failure (fresh DB clone), so an isolated
// retry of a single test would fail. See task-management.spec.ts for details.
test.describe.serial("class management", () => {
  test.beforeEach(async ({ page, baseURL, context }) => {
    await useAdminUser(context);

    await page.goto(`${baseURL}/class`);
  });

  test.describe("/class/create", () => {
    test("can create a new class", async ({ page: pwPage, baseURL }) => {
      const { id, teacherId } = await createClass(baseURL!, pwPage, {
        name: newClassName,
      });

      newClassId = id;
      newClassTeacherId = teacherId;
    });
  });

  test.describe("/class/{id}/detail", () => {
    test.beforeEach(async ({ page }) => {
      const list = await ClassListPageModel.create(page);
      await list.editItem(newClassId);
    });

    test("can update an existing class", async ({ page: pwPage, baseURL }) => {
      const page = await ClassFormPageModel.create(pwPage);

      // expect the form to be pre-filled

      expect(await page.inputs.className.inputValue()).toBe(newClassName);
      expect(await page.inputs.teacherId.locator("select").inputValue()).toBe(
        newClassTeacherId.toString(),
      );

      const teacherIds = await page.getTeacherIds();
      const newTeacherId = teacherIds.find((id) => id !== newClassTeacherId);
      expect(newTeacherId).toBeDefined();

      updatedClassTeacherId = newTeacherId!;

      await page.inputs.className.fill(updatedClassName);
      await page.setTeacher(updatedClassTeacherId.toString());
      await page.submitButton.click();

      await pwPage.goto(`${baseURL}/class`);

      const list = await ClassListPageModel.create(pwPage);

      await expect(list.getName(newClassId)).toHaveText(updatedClassName);
    });

    test("shows class details", async ({ page: pwPage }) => {
      const page = await ClassFormPageModel.create(pwPage);

      await expect(page.getForm()).toHaveCount(1);
    });
  });

  test.describe("/class/{id}/students", () => {
    test.beforeEach(async ({ baseURL, page }) => {
      const list = await ClassListPageModel.create(page);

      await list.viewItem(newClassId);
      await page.waitForURL(`${baseURL}/class/${newClassId}/detail`);
      await page.getByTestId("class-students-tab").click();
      await page.waitForURL(`${baseURL}/class/${newClassId}/students`);
    });

    test("renders the student members", async ({ page }) => {
      await expect(page.locator(emptyStateContent)).toHaveCount(1);
    });
  });

  test.describe("/class", () => {
    test.beforeEach(async ({ page }) => {
      await ClassListPageModel.create(page);
    });

    test("renders the fetched items", async ({ page }) => {
      await expect(page.locator(classList).locator("tbody tr")).toHaveCount(1);
    });
  });

  test.describe("/class/{id}/detail", () => {
    test.beforeEach(async ({ baseURL, page }) => {
      const list = await ClassListPageModel.create(page);

      await list.viewItem(newClassId);
      await page.waitForURL(`${baseURL}/class/${newClassId}/detail`);
    });

    test("can delete listed items", async ({ page: pwPage, baseURL }) => {
      const detail = await ClassDetailPageModel.create(pwPage, newClassId);

      await expect(detail.getActionsDropdownButton(newClassId)).toHaveCount(1);

      await detail.deleteAndConfirm(newClassId);

      await pwPage.waitForURL(`${baseURL}/class`);

      const list = await ClassListPageModel.create(pwPage);

      await expect(list.getItemName(newClassId)).toHaveCount(0);
    });
  });
});
