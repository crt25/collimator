import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  allToasts,
  closeStudents,
  getLesson,
  joinAsStudent,
  push,
  routeBridgeApp,
} from "./dialogs-and-menus-helpers";

const join = async (
  browser: Parameters<typeof joinAsStudent>[0],
  baseURL: string,
  testInfo: Parameters<typeof getLesson>[2],
): Promise<Page> => {
  const lesson = await getLesson(browser, baseURL, testInfo);

  return joinAsStudent(browser, lesson, {
    prepare: async (prepared) => {
      await routeBridgeApp(prepared);
    },
  });
};

test.describe("the toasts of the messages of the embedded app", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows one toast with the title and the text of the message", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const page = await join(browser, baseURL!, testInfo);

    await push(
      page,
      "postMessage",
      "{ title: 'a shown title', message: 'a shown text', type: 'success' }",
    );

    const toast = allToasts(page).filter({ hasText: "a shown title" });
    await expect(toast).toHaveCount(1);
    await expect(toast.locator("[data-part=title]")).toHaveText(
      "a shown title",
    );
    await expect(toast.locator("[data-part=description]")).toHaveText(
      "a shown text",
    );
  });

  test("draws the indicator of the toast after the type of the message", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const page = await join(browser, baseURL!, testInfo);
    const indicators: Record<string, string> = {};

    for (const type of ["success", "error", "info"]) {
      await push(
        page,
        "postMessage",
        `{ title: 'type ${type}', message: 'of the type ${type}', type: '${type}' }`,
      );
      const toast = allToasts(page).filter({ hasText: `type ${type}` });
      await expect(toast).toHaveCount(1);
      await expect(toast).toHaveAttribute("data-type", type);
      indicators[type] = await toast.locator("svg").first().innerHTML();
    }

    expect(new Set(Object.values(indicators)).size).toBe(3);
  });
});
