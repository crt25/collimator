import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import { openCreateFormFromList, leaveModal } from "./class-create-helpers";

export {
  adminId,
  chooseTeacher,
  createStoredClass,
  expectKnownDefect,
  failRequests,
  classPath,
  leaveQuestion,
  openDetail,
  saveClass,
  successText,
  failureText,
  toasts,
  uniqueName,
  breadcrumb,
} from "./class-update-helpers";
export {
  leaveModal,
  openCreateForm,
  openCreateFormFromList,
  waitForCreate,
} from "./class-create-helpers";
export { chooseFrench } from "./class-create-helpers";

export const leaveBody = "You are about to leave without saving your changes.";

/** The links of the app bar, by the name they show. */
export const link = (page: Page, name: string): Locator =>
  page.getByRole("link", { name, exact: true });

export const confirmLeaving = async (page: Page): Promise<void> => {
  await leaveModal(page).getByTestId("confirm-button").click();
};

export const cancelLeaving = async (page: Page): Promise<void> => {
  await leaveModal(page).getByTestId("cancel-button").click();
  await expect(leaveModal(page)).toHaveCount(0);
};

/** Opens the class form from the list, so that the list stays behind it. */
export const openFromList = (
  page: Page,
  baseURL: string,
): Promise<ClassFormPageModel> => openCreateFormFromList(page, baseURL);

/** What the page reports while the test runs: errors and console errors. */
export type PageReports = {
  pageErrors: string[];
  consoleErrors: string[];
};

export const watchReports = (page: Page): PageReports => {
  const reports: PageReports = { pageErrors: [], consoleErrors: [] };
  page.on("pageerror", (error) => reports.pageErrors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") {
      reports.consoleErrors.push(message.text());
    }
  });

  return reports;
};
