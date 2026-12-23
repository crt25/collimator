import { APIRequestContext, Page } from "@playwright/test";
import { expect } from "../../helpers";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { adminHeaders } from "./solve-submit-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";

export const saveSuccess = "The task was saved successfully.";
export const fileRequired = "A task file is required before saving.";

export const unique = (prefix: string): string => `${prefix} ${Date.now()}`;

export const openCreateForm = async (
  page: Page,
  baseURL: string,
): Promise<TaskFormFieldsPageModel> => {
  await page.goto(`${baseURL}/task/create`);

  return TaskFormFieldsPageModel.create(page);
};

export const openDetailForm = async (
  page: Page,
  baseURL: string,
  taskId: number,
): Promise<TaskFormFieldsPageModel> => {
  await page.goto(`${baseURL}/task/${taskId}/detail`);
  const form = await TaskFormFieldsPageModel.create(page);
  // the values arrive with the stored task
  await expect(form.inputs.title).not.toHaveValue("");

  return form;
};

/** Creates a task with its file through the API, as the admin of the suite. */
export const createStoredTask = async (
  request: APIRequestContext,
  apiURL: string,
  task: { title: string; description: string; isPublic?: boolean },
): Promise<number> => {
  const { template } = checkXPositionWithAssertion;
  const response = await request.post(`${apiURL}/api/v0/tasks`, {
    headers: adminHeaders(),
    multipart: {
      title: task.title,
      description: task.description,
      type: "SCRATCH",
      isPublic: String(task.isPublic ?? false),
      taskFile: {
        name: "task.sb3",
        mimeType: checkXPositionWithAssertion.mimeType.template,
        buffer: await template(),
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
        name: "solution.sb3",
        mimeType: checkXPositionWithAssertion.mimeType.solution,
        buffer: await checkXPositionWithAssertion.solutions.correct[0](),
      },
    },
  });
  expect(response.status()).toBe(201);

  return (await response.json()).id;
};

/** Counts the requests with the method to the path which leave the page. */
export const countRequests = (
  page: Page,
  method: string,
  path: string,
): { count: number } => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (
      request.method() === method &&
      new URL(request.url()).pathname === path
    ) {
      counter.count++;
    }
  });

  return counter;
};

// Passes while the defect exists and fails once the assertion holds. Only wrap
// the assertion about the defect, after the setup has been asserted.
export const expectKnownDefect = (assertion: Promise<unknown>): Promise<void> =>
  expect(assertion).rejects.toThrow();
