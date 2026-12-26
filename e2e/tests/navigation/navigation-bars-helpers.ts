/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { CrtWorkerOptions } from "../../helpers";
import { insertStudent, openDatabase } from "../classes/class-students-helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { createActionsSetup } from "../sessions/session-actions-helpers";

export { expectKnownDefect } from "../task/task-form-fields-helpers";
export { holdAnswer } from "../robustness/data-loading-helpers";
export { insertStudent, openDatabase };

export type Tab = {
  name: string;
  href: string | null;
  selected: string | null;
};
export type Crumb = { text: string; href: string | null; kind: string };

/** The trail of the page. */
export const trail = (page: Page): Locator =>
  page.getByRole("navigation", { name: "breadcrumb" });

/** The tabs of the page, in the order they are drawn. */
export const tabList = (page: Page): Locator => page.getByRole("tab");

/** What a user reads off the tabs: name, target and whether it is selected. */
export const readTabs = (page: Page): Promise<Tab[]> =>
  tabList(page).evaluateAll((elements) =>
    elements.map((element) => ({
      name: (element.textContent ?? "").trim(),
      href: element.getAttribute("href"),
      selected: element.getAttribute("aria-selected"),
    })),
  );

/** What a user reads off the trail: text and where each crumb leads. */
export const readCrumbs = (page: Page): Promise<Crumb[]> =>
  trail(page)
    .locator("li:not([aria-hidden=true])")
    .evaluateAll((items) =>
      items.map((item) => {
        const link = item.querySelector("a");
        const button = item.querySelector("button");

        return {
          text: (item.textContent ?? "").trim(),
          href: link?.getAttribute("href") ?? null,
          kind: link ? "link" : button ? "button" : "plain",
        };
      }),
    );

/** The crumbs as `text -> href` strings. */
export const crumbLines = async (page: Page): Promise<string[]> =>
  (await readCrumbs(page)).map(
    (crumb) => `${crumb.text} -> ${crumb.href ?? crumb.kind}`,
  );

/** The names of the tabs and which of them is selected, as `name*` for the selected one. */
export const tabLines = async (page: Page): Promise<string[]> =>
  (await readTabs(page)).map(
    (tab) => `${tab.name}${tab.selected === "true" ? "*" : ""} -> ${tab.href}`,
  );

export const waitForTabs = async (page: Page, count: number) => {
  await expect(tabList(page)).toHaveCount(count, { timeout: 20_000 });
};

export const waitForCrumbs = async (page: Page, last: string) => {
  await expect(trail(page).getByText(last, { exact: true })).toBeVisible({
    timeout: 20_000,
  });
};

export type World = {
  classId: number;
  className: string;
  taskId: number;
  taskTitle: string;
  sessionId: number;
  lessonTitle: string;
  studentId: number;
  lessonPath: string;
};

/** A class with a lesson that holds one task, and a student of the class, with names of their own. */
export const makeWorld = async (
  request: APIRequestContext,
  apiURL: string,
  workerConfig: CrtWorkerOptions["workerConfig"],
): Promise<World> => {
  const setup = await createActionsSetup(request, apiURL);
  const lesson = setup.lessons[0];
  const taskResponse = await request.get(
    `${apiURL}/api/v0/tasks/${setup.taskId}`,
    {
      headers: adminHeaders(),
    },
  );
  expect(taskResponse.status()).toBe(200);
  const taskTitle: string = (await taskResponse.json()).title;
  const db = await openDatabase(workerConfig);
  try {
    const { studentId } = await insertStudent(db, setup.classId);

    return {
      classId: setup.classId,
      className: setup.className,
      taskId: setup.taskId,
      taskTitle,
      sessionId: lesson.sessionId,
      lessonTitle: lesson.title,
      studentId,
      lessonPath: `/class/${setup.classId}/session/${lesson.sessionId}`,
    };
  } finally {
    await db.end();
  }
};
