/* eslint-disable @typescript-eslint/explicit-function-return-type */
import {
  APIRequestContext,
  BrowserContext,
  Download,
  Locator,
  Page,
} from "@playwright/test";
import { expect } from "../../helpers";
import jupyterTask from "../sessions/tasks/jupyter";
import { adminHeaders } from "./solve-submit-helpers";
import { routeEditor } from "./task-form-submit-helpers";
import { createStoredTask, unique } from "./task-form-fields-helpers";
import { downloadPath } from "./task-form-submit-helpers";
import { routeViewStub } from "./task-view-helpers";

export { createStoredTask, unique, downloadPath };

export const deletedText = "Task deleted successfully";
export const deleteFailedText =
  "There was an error deleting the task. Please try again!";
export const exportFailedText =
  "An unexpected error happened while exporting the task. Please try again!";
export const inUseGuardText =
  "This task cannot be deleted because it is currently in use by one or more classes.";

export type TaskPage = "detail" | "reference-solutions" | "view";
export const taskPages: TaskPage[] = ["detail", "reference-solutions", "view"];

export const scratchExportName = /^\w+ExportedScratchTask\.sb3$/;
export const jupyterExportName = /^\w+ExportedJupyterTask\.zip$/;

/** A Jupyter task through the API (the helper of the stored tasks makes Scratch ones). */
export const createStoredJupyterTask = async (
  request: APIRequestContext,
  apiURL: string,
  title: string,
): Promise<number> => {
  const response = await request.post(`${apiURL}/api/v0/tasks`, {
    headers: adminHeaders(),
    multipart: {
      title,
      description: "A stored description.",
      type: "JUPYTER",
      isPublic: "false",
      taskFile: {
        name: "task.zip",
        mimeType: jupyterTask.mimeType.template,
        buffer: await jupyterTask.template(),
      },
      referenceSolutions: JSON.stringify([
        {
          title: "initial",
          description: "initial",
          isInitial: true,
          tests: [],
        },
      ]),
      referenceSolutionsFiles: {
        name: "solution.zip",
        mimeType: jupyterTask.mimeType.solution,
        buffer: await jupyterTask.solutions.correct[0](),
      },
    },
  });
  expect(response.status()).toBe(201);

  return (await response.json()).id;
};

/** The bytes the server stores as the file of the task. */
export const storedFile = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<Buffer> => {
  const response = await request.get(`${apiURL}${downloadPath(taskId)}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);

  return response.body();
};

/** The status of the task as the server answers a read. */
export const taskStatus = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<number> =>
  (
    await request.get(`${apiURL}/api/v0/tasks/${taskId}`, {
      headers: adminHeaders(),
    })
  ).status();

export const readDownload = async (download: Download): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) {
    chunks.push(chunk as Buffer);
  }

  return Buffer.concat(chunks);
};

/**
 * Changes the stored login of the browser, which is the only way to act as
 * another kind of user in the fast mode: the requests still carry the login of
 * the admin, only what the page believes about the user changes.
 */
export const actAs = async (
  context: BrowserContext,
  change: { role?: string; idOffset?: number },
) => {
  await context.addInitScript((values) => {
    const raw = window.localStorage.getItem("authenticationState");
    if (raw) {
      const state = JSON.parse(raw);
      if (values.role) {
        state.role = values.role;
      }
      state.userId = state.userId + (values.idOffset ?? 0);
      window.localStorage.setItem("authenticationState", JSON.stringify(state));
    }
  }, change);
};

export const trigger = (page: Page, taskId: number): Locator =>
  page.getByTestId(`task-${taskId}-actions-dropdown-button`);
export const exportItem = (page: Page, taskId: number): Locator =>
  page.getByTestId(`task-${taskId}-export-button`);
export const deleteItem = (page: Page, taskId: number): Locator =>
  page.getByTestId(`task-${taskId}-delete-button`);
export const modal = (page: Page): Locator =>
  page.getByTestId("confirmation-modal");
export const confirmButton = (page: Page): Locator =>
  page.getByTestId("confirm-button");
export const cancelButton = (page: Page): Locator =>
  modal(page).getByRole("button", { name: "Cancel", exact: true });

export const toast = (page: Page, text: string): Locator =>
  page.locator("[data-scope=toast][data-part=root]").filter({ hasText: text });

export const tabLink = (page: Page, name: string): Locator =>
  page.getByRole("tab", { name, exact: true });

/** Opens one of the three pages of the task and waits until its menu is there. */
export const openTaskPage = async (
  page: Page,
  baseURL: string,
  taskId: number,
  which: TaskPage = "detail",
) => {
  if (which === "view") {
    await routeViewStub(page);
  } else {
    await routeEditor(page);
  }
  await page.goto(`${baseURL}/task/${taskId}/${which}`);
  await expect(trigger(page, taskId)).toBeVisible();
};

export const openMenu = async (page: Page, taskId: number) => {
  await trigger(page, taskId).click();
  await expect(exportItem(page, taskId)).toBeVisible();
};

/** Opens the menu, chooses delete and waits for the question. */
export const askToDelete = async (page: Page, taskId: number) => {
  await openMenu(page, taskId);
  await deleteItem(page, taskId).click();
  await expect(modal(page)).toBeVisible();
};

/** Counts the DELETE requests of the task which leave the page. */
export const countDeletes = (page: Page, taskId: number): { count: number } => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (
      request.method() === "DELETE" &&
      new URL(request.url()).pathname === `/api/v0/tasks/${taskId}`
    ) {
      counter.count++;
    }
  });

  return counter;
};

export const waitForDelete = (page: Page, taskId: number) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === `/api/v0/tasks/${taskId}`,
  );

export const closeIcon = (page: Page): Locator =>
  modal(page).locator("[data-part=close-trigger]");

/** Answers the reads of the task paths as a task which is in use. */
export const answerAsInUse = (page: Page, paths: string[]) =>
  page.route(
    (url) => paths.includes(url.pathname),
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({
        response,
        json: { ...body, isInUse: true },
      });
    },
  );
