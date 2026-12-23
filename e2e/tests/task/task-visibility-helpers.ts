/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { tasksPath } from "./task-form-submit-helpers";

export const filterLabels = {
  all: "All Tasks",
  public: "Public Only",
  private: "Private Only",
} as const;

export type Choice = keyof typeof filterLabels;

export const loadErrorText =
  "An error occurred while loading this content. Please try again later.";
export const emptyListText = "There are no tasks yet. Let's create some!";

export type StubTask = {
  id: number;
  title: string;
  description: string;
  type: "SCRATCH" | "JUPYTER";
  creatorId: number;
  isPublic: boolean;
  isInUse: boolean;
};

let nextId = 700000;

/** A task as the list answers it, with an id and title of its own. */
export const stubTask = (
  title: string,
  isPublic: boolean,
  overrides: Partial<StubTask> = {},
): StubTask => ({
  id: nextId++,
  title,
  description: "A stubbed description.",
  type: "SCRATCH",
  creatorId: 1,
  isPublic,
  isInUse: false,
  ...overrides,
});

/** Four tasks, two public and two private, in the order public, private, public, private. */
export const mixedTasks = (prefix: string) => {
  const tasks = [
    stubTask(`${prefix} public one`, true),
    stubTask(`${prefix} private one`, false),
    stubTask(`${prefix} public two`, true),
    stubTask(`${prefix} private two`, false),
  ];

  return {
    all: tasks,
    titles: tasks.map((task) => task.title),
    publicTitles: tasks.filter((task) => task.isPublic).map((t) => t.title),
    privateTitles: tasks.filter((task) => !task.isPublic).map((t) => t.title),
  };
};

/**
 * Answers the list of tasks with the given tasks. The answer can be changed
 * later through `list.tasks`; a gate holds the answers until it is released.
 */
export const routeTaskList = async (
  page: Page,
  tasks: StubTask[],
  gate?: Promise<void>,
) => {
  const list = { tasks, requests: 0 };

  await page.route(
    (url) => url.pathname === tasksPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      list.requests++;
      if (gate) {
        await gate;
      }

      return route.fulfill({
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify(list.tasks),
      });
    },
  );

  return list;
};

/**
 * Lets the real list through but keeps only the given tasks, so that the tasks
 * of other specs in the shared database neither fill pages nor get in the way.
 */
export const routeRealTasks = async (page: Page, taskIds: number[]) => {
  await page.route(
    (url) => url.pathname === tasksPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      const response = await route.fetch();
      const body: { id: number }[] = await response.json();
      await route.fulfill({
        response,
        json: body.filter((task) => taskIds.includes(task.id)),
      });
    },
  );
};

export const openTaskBank = async (page: Page, baseURL: string) => {
  await page.goto(`${baseURL}/task`);
  await expect(trigger(page)).toBeVisible();
};

export const trigger = (page: Page): Locator =>
  page.getByTestId("task-visibility-filter");
export const item = (page: Page, choice: Choice): Locator =>
  page.getByTestId(`visibility-filter-${choice}`);
export const items = (page: Page): Locator =>
  page.locator("[data-testid^='visibility-filter-']");

/** The titles of the rows, in table order. */
export const titles = (page: Page): Locator =>
  page.locator("[data-testid^='task-'][data-testid$='-title']");
export const rows = (page: Page): Locator =>
  page.getByTestId("task-list").locator("tbody tr");

export const rowOf = (page: Page, task: StubTask | { id: number }): Locator =>
  rows(page).filter({ has: page.getByTestId(`task-${task.id}-title`) });
export const badges = (page: Page): Locator =>
  page.getByTestId("task-list").locator("tbody").getByText("Public", {
    exact: true,
  });

/** The list of choices, which takes the focus a moment after it is shown. */
export const menu = (page: Page): Locator =>
  page.locator("[data-scope=menu][data-part=content][data-state=open]");

export const openMenu = async (page: Page) => {
  await trigger(page).click();
  await expect(item(page, "all")).toBeVisible();
  await expect(menu(page)).toBeFocused();
};

/** Opens the menu, chooses and waits until the menu is closed again. */
export const choose = async (page: Page, choice: Choice) => {
  await openMenu(page);
  await item(page, choice).click();
  await expect(item(page, choice)).toBeHidden();
};

/**
 * Waits for two painted frames. The menu starts listening for clicks outside
 * of itself a moment after it is shown, and nothing in the page tells when.
 */
export const afterNextFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
