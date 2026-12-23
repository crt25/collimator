import { APIRequestContext, Browser, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { createAnonymousSubmission } from "../sessions/submission-management";
import { expectKnownDefect, openCreateForm } from "./task-form-fields-helpers";
import { EditorDialogs } from "./task-editor-dialogs-helpers";
import {
  createStoredTaskWithSolutions,
  openReferenceSolutions,
} from "./reference-solution-editing-helpers";
import {
  adminHeaders,
  getLesson,
  Lesson,
  solutionWithAssertion,
  task,
} from "./solve-submit-helpers";
import { rewriteTask } from "./task-view-helpers";
import { BridgeApp, routeBridgeApp } from "./embedded-app-bridge-helpers";
import { getSolutionsControllerFindCurrentAnalysesV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

type Measure = {
  height: number;
  minHeight: number;
  overflowY: string;
  frameWidth: number;
  frameHeight: number;
  bodyWidth: number;
  bodyHeight: number;
  padding: number;
};

test.describe("the task editor modal around the app", () => {
  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  /** Opens the editor with an app of this height and measures the layout. */
  const measure = async (
    page: Page,
    baseURL: string,
    height: number,
  ): Promise<Measure> => {
    const app = await routeBridgeApp(page);
    app.height = height;
    const form = await openCreateForm(page, baseURL);
    const dialogs = new EditorDialogs(page, form);
    await dialogs.openLoadedEditor();
    await expect(dialogs.editorFrame).toHaveCSS("height", /px$/);

    // layout sizes: the modal is scaled while it opens, the layout is not
    return dialogs.editor.evaluate((modal) => {
      const content = modal.firstElementChild as HTMLElement;
      const frame = modal.querySelector("iframe") as HTMLElement;
      const body = frame.parentElement!.parentElement as HTMLElement;
      const style = getComputedStyle(content);
      const bodyStyle = getComputedStyle(body);

      return {
        height: parseFloat(style.height),
        minHeight: parseFloat(style.minHeight),
        overflowY: style.overflowY,
        frameWidth: frame.offsetWidth,
        frameHeight: frame.offsetHeight,
        bodyWidth: body.clientWidth,
        bodyHeight: body.offsetHeight,
        padding:
          parseFloat(bodyStyle.paddingLeft) +
          parseFloat(bodyStyle.paddingRight),
      };
    });
  };

  test("is as high as the screen and scrolls for an app which is smaller", async ({
    page,
    baseURL,
  }) => {
    const measured = await measure(page, baseURL!, 600);

    expect(measured.overflowY).toBe("scroll");
    expect(measured.minHeight).toBe(720);
    // the whole screen: the margin of the modal is not taken off
    expect(measured.height).toBe(720);
  });

  test("grows with an app which is higher than the screen instead of scrolling inside (known defect)", async ({
    page,
    baseURL,
  }) => {
    const measured = await measure(page, baseURL!, 2000);

    // control: the rule for the scrolling is there
    expect(measured.overflowY).toBe("scroll");
    expect(measured.height).toBeGreaterThan(2000);
    // the height rule names a variable which no style sheet defines, so it is dropped
    expect(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue(
          "--bs-modal-margin",
        ),
      ),
    ).toBe("");
    await expectKnownDefect(
      Promise.resolve().then(() =>
        expect(measured.height).toBeLessThanOrEqual(720),
      ),
    );
  });

  test("stretches the frame over the whole body of the modal", async ({
    page,
    baseURL,
  }) => {
    const measured = await measure(page, baseURL!, 600);

    expect(measured.frameWidth).toBe(measured.bodyWidth - measured.padding);
    // the app asked for 600 pixels, the body gives it all the room it has
    expect(measured.frameHeight).toBe(measured.bodyHeight);
    expect(measured.frameHeight).toBeGreaterThan(600);
    expect(measured.frameHeight).toBeLessThan(measured.height);
  });
});

test.describe("the other surfaces of the app", () => {
  test("opens the solve page of the Scratch app in the modal of a reference solution", async ({
    page,
    request,
    apiURL,
    baseURL,
    context,
  }) => {
    await useAdminUser(context);
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const app = await routeBridgeApp(page);
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await model.getEditSolutionButton(entries[0].id).click();

    await expect(page.getByTestId("task-modal")).toBeVisible();
    await expect(page.getByTestId("task-modal").locator("iframe")).toHaveCount(
      1,
    );
    await app.waitForRequests("getHeight", 1);
    expect(app.served).toHaveLength(1);
    const served = new URL(app.served[0]);
    expect(served.pathname).toBe("/scratch/solve");
    expect(served.search).toBe("");
  });

  /**
   * A student whose stored work the teacher's page shows, with the real app
   * (the backend analyses only real project files), and the page of that work
   * with the stand-in app routed.
   */
  const openStudentSolution = async (
    browser: Browser,
    page: Page,
    request: APIRequestContext,
    apiURL: string,
    baseURL: string,
    lesson: Lesson,
  ): Promise<BridgeApp> => {
    const studentIds = async (): Promise<number[]> => {
      const analyses = await request.get(
        `${apiURL}${getSolutionsControllerFindCurrentAnalysesV0Url(lesson.classId, lesson.sessionId, lesson.taskIds[0])}`,
        { headers: adminHeaders() },
      );

      return (
        (await analyses.json()).studentAnalyses as { studentId: number }[]
      ).map((analysis) => analysis.studentId);
    };
    const before = await studentIds();
    await createAnonymousSubmission(browser, lesson.link, task, () =>
      solutionWithAssertion({ expected: "10", name: `shown ${Date.now()}` }),
    );

    // the backend analyses the stored work after the upload
    let mine: number | undefined;
    await expect(async () => {
      mine = (await studentIds()).find((id) => !before.includes(id));
      expect(mine, "the student of the new work").toBeDefined();
    }).toPass({ timeout: 30_000 });

    const app = await routeBridgeApp(page);
    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/student/${mine}`,
    );

    return app;
  };

  test("shows the work of a student in the show mode, and in the solve mode when it is made full screen", async ({
    browser,
    page,
    request,
    apiURL,
    baseURL,
    context,
  }, testInfo) => {
    await useAdminUser(context);
    const lesson = await getLesson(browser, baseURL!, testInfo);

    const app = await openStudentSolution(
      browser,
      page,
      request,
      apiURL,
      baseURL!,
      lesson,
    );

    await expect(page.locator("iframe")).toHaveCount(1);
    await app.waitForRequests("loadSubmission", 1);
    const first = new URL(app.served[0]);
    expect(first.pathname).toBe("/scratch/show");
    expect(first.search).toBe("");

    // the button which makes the app full screen sits next to the frame
    await page.locator("iframe").locator("xpath=../../button").click();

    const modal = page.getByTestId("task-modal");
    await expect(modal.locator("iframe")).toHaveCount(1);
    await expect.poll(() => app.served.length).toBe(2);
    const second = new URL(app.served[1]);
    expect(second.pathname).toBe("/scratch/solve");
    expect(second.search).toBe("");
    await expect(page.locator("iframe")).toHaveCount(2);
  });

  test("reports an unsupported type on the page of a student's work instead of mounting an app", async ({
    browser,
    page,
    request,
    apiURL,
    baseURL,
    context,
  }, testInfo) => {
    await useAdminUser(context);
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await rewriteTask(page, lesson.taskIds[0], (body) => {
      body.type = "OTHER";
    });

    const app = await openStudentSolution(
      browser,
      page,
      request,
      apiURL,
      baseURL!,
      lesson,
    );

    await expect(
      page.getByText(
        `The unsupported application type OTHER was selected (Task id ${lesson.taskIds[0]}). Please report this issue.`,
      ),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
  });
});
