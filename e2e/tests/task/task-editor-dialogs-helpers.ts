/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page, Request } from "@playwright/test";
import { expect } from "../../helpers";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { hash } from "./task-form-submit-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { openCreateForm, unique } from "./task-form-fields-helpers";
import {
  EditorBehaviour,
  EditorSettings,
  editorStubHtml,
} from "./task-editor-dialogs-stub-app";

export const makePublicTitle = "Make this task public?";
export const makePublicBody =
  "Making a task public allows other users to view and use it. This action may be irreversible. Are you sure you want to continue?";
export const changeTypeTitle = "Change task type";
export const changeTypeBody =
  "Changing the task type will require you to recreate the task in the new format. The existing task and any existing reference solutions will be deleted when you save. This action cannot be undone. Are you sure you want to continue?";
export const creationChangeTypeBody =
  "Changing the task type will require you to recreate the task in the new format. This action cannot be undone. Are you sure you want to continue?";
export const replaceFileTitle = "This action will delete reference solutions";
export const replaceFileBody =
  "This action will delete all reference solutions when you save the task. Are you sure you want to continue?";
export const quitTitle = "Attention: you may lose your work!";
export const quitBody =
  "You are about to leave the task editing interface without saving. Are you sure this is what you want?";
export const quitButton = "Yes, I don't need to save.";

export const editText = "Edit task in external application";
export const createText = "Create task in external application";

/** What the stand-in editor has received, in the order it was received. */
export type EditorEntry = {
  documentId: string;
  method: string;
  language?: string;
  useDefaultTask?: boolean;
  task?: string | null;
  taskHash?: string | null;
};

export type StubEditor = {
  settings: EditorSettings;
  log: EditorEntry[];
  /** Answers the requests the editor holds. */
  release: () => void;
  /** The entries of one method. */
  entries: (method: string) => EditorEntry[];
  behave: (method: string, behaviour: EditorBehaviour) => void;
};

/**
 * Serves the stand-in editor for both task editor addresses. What it answers
 * is read when its document is served, so change `settings` before the editor
 * is opened.
 */
export const routeStub = async (
  page: Page,
  settings: Partial<EditorSettings> = {},
): Promise<StubEditor> => {
  let release = (): void => {};
  const released = new Promise<void>((resolve) => (release = resolve));

  const editor: StubEditor = {
    settings: {
      taskContent: `task bytes ${Date.now()}`,
      solutionContent: `solution bytes ${Date.now()}`,
      passedTests: [],
      failedTests: [],
      exportFilename: `exported ${Date.now()}.sb3`,
      ...settings,
      behaviour: { ...settings.behaviour },
    },
    log: [],
    release,
    entries: (method) => editor.log.filter((entry) => entry.method === method),
    behave: (method, behaviour) => {
      editor.settings.behaviour[method] = behaviour;
    },
  };

  const serve = (route: Parameters<Parameters<Page["route"]>[1]>[0]) =>
    route.fulfill({
      contentType: "text/html",
      body: editorStubHtml(editor.settings),
    });

  await page.route("**/scratch/edit*", serve);
  await page.route("**/jupyter/lab/index.html*", serve);
  await page.route("**/__editor-log", async (route) => {
    editor.log.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/__editor-hold", async (route) => {
    await released;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });

  return editor;
};

/** The dialogs and the editor around the task form. */
export class EditorDialogs {
  constructor(
    private readonly page: Page,
    readonly form: TaskFormFieldsPageModel,
  ) {}

  get question(): Locator {
    return this.page.getByTestId("confirmation-modal");
  }

  get questionTitle(): Locator {
    return this.question.getByRole("heading");
  }

  get questionBody(): Locator {
    return this.question.locator("p");
  }

  get questionCancel(): Locator {
    return this.question.getByTestId("cancel-button");
  }

  get questionConfirm(): Locator {
    return this.question.getByTestId("confirm-button");
  }

  get editor(): Locator {
    return this.page.getByTestId("task-modal");
  }

  get editorFrame(): Locator {
    return this.editor.locator("iframe");
  }

  get importButton(): Locator {
    return this.editor.getByTestId("import-button");
  }

  get exportButton(): Locator {
    return this.editor.getByTestId("export-button");
  }

  get cancelButton(): Locator {
    return this.editor.getByTestId("cancel-button");
  }

  get saveButton(): Locator {
    return this.editor.getByTestId("save-button");
  }

  get resetButton(): Locator {
    return this.editor.getByTestId("reset-button");
  }

  /** Clicks the edit button of the form and waits until the editor is shown. */
  async openEditor(): Promise<void> {
    await this.form.editButton.click();
    await expect(this.editor).toBeVisible();
  }

  /** Opens the editor and waits until the app has loaded the task. */
  async openLoadedEditor(): Promise<void> {
    await this.openEditor();
    await expect(this.saveButton).toBeEnabled();
  }

  /** Saves in an editor which is open and loaded. */
  async saveInEditor(): Promise<void> {
    await this.saveButton.click();
    await expect(this.editor).toHaveCount(0);
  }

  /** Cancels a loaded editor and answers the question that it ends it. */
  async quitEditor(): Promise<void> {
    await this.cancelButton.click();
    await this.questionConfirm.click();
    await expect(this.editor).toHaveCount(0);
  }

  async expectQuestion(
    title: string,
    body: string,
    confirmText: string,
  ): Promise<void> {
    await expect(this.question).toBeVisible();
    await expect(this.questionTitle).toHaveText(title);
    await expect(this.questionBody).toHaveText(body);
    await expect(this.questionCancel).toHaveText("Cancel");
    await expect(this.questionConfirm).toHaveText(confirmText);
  }

  async escape(): Promise<void> {
    await this.page.keyboard.press("Escape");
  }
}

/** The create form with the stand-in editor routed. */
export const openCreateFormWithStub = async (
  page: Page,
  baseURL: string,
  settings: Partial<EditorSettings> = {},
) => {
  const editor = await routeStub(page, settings);
  const form = await openCreateForm(page, baseURL);

  return { form, editor, dialogs: new EditorDialogs(page, form) };
};

/** The create form with a file saved in the editor. */
export const openCreateFormWithFile = async (
  page: Page,
  baseURL: string,
  settings: Partial<EditorSettings> = {},
) => {
  const opened = await openCreateFormWithStub(page, baseURL, settings);
  const title = unique("created task");
  await opened.form.inputs.title.fill(title);
  await opened.form.inputs.description.fill(`${title} description`);
  await opened.dialogs.openLoadedEditor();
  await opened.dialogs.saveInEditor();
  await expect(opened.form.editButton).toHaveText(editText);

  return opened;
};

export const chooseEnglish = async (page: Page) => {
  await page.getByRole("button", { name: "Français" }).click();
  await page.getByRole("menuitem", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "English" })).toBeVisible();
};

/** The frame of the stand-in editor which is in the page now. */
export const editorDocument = (page: Page) => {
  const frame = page
    .frames()
    .find(
      (candidate) =>
        candidate.url().includes("/scratch/edit") ||
        candidate.url().includes("/jupyter/lab/index.html"),
    );

  if (!frame) {
    throw new Error("the editor frame is not available");
  }

  return frame;
};

export type SentSolution = {
  id: number | null;
  isInitial: boolean;
  tests: { name: string; passed: boolean }[];
};

/** A multipart request which left the page. */
export type Sent = {
  /** The text parts by name. */
  parts: Record<string, string>;
  /** The whole body, binary parts read as latin1. */
  body: string;
  solutions: () => SentSolution[];
};

const readSent = (request: Request): Sent => {
  const body = request.postDataBuffer()?.toString("latin1") ?? "";
  const parts: Record<string, string> = {};

  for (const match of body.matchAll(
    /Content-Disposition: form-data; name="([^"]+)"\r?\n\r?\n([^\r\n]*)\r?\n/g,
  )) {
    parts[match[1]] = match[2];
  }

  return {
    parts,
    body,
    solutions: () => JSON.parse(parts.referenceSolutions),
  };
};

/**
 * Collects the requests with the method to the path. The body of a form with a
 * stored (binary) file is not available to `waitForRequest`, only to a route,
 * so this one lets every request through.
 */
export const captureSent = async (
  page: Page,
  method: string,
  path: string,
): Promise<Sent[]> => {
  const sent: Sent[] = [];

  await page.route(
    (url) => url.pathname === path,
    (route) => {
      if (route.request().method() === method) {
        sent.push(readSent(route.request()));
      }

      return route.fallback();
    },
  );

  return sent;
};

/** The hash of the task file which `createStoredTask` stores. */
export const checkXPositionTemplateHash = async (): Promise<string> =>
  hash(await checkXPositionWithAssertion.template());

/** The documents the editor was served as, in the order they came up. */
export const documentIds = (editor: StubEditor): string[] => [
  ...new Set(editor.log.map((entry) => entry.documentId)),
];

/** The `loadTask` requests which the n-th document of the editor received. */
export const loadsOfDocument = (
  editor: StubEditor,
  index: number,
): EditorEntry[] =>
  editor.log.filter(
    (entry) =>
      entry.documentId === documentIds(editor)[index] &&
      entry.method === "loadTask",
  );
