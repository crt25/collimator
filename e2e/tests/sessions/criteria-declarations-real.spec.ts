import { APIRequestContext, Browser, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { task } from "../task/solve-submit-helpers";
import {
  callCriterion,
  declarationCriterion,
  expectKnownDefect,
  expectRanges,
  formOf,
  openList,
  readOut,
} from "./criteria-declarations-helpers";
import {
  closeStudents,
  openAnalysedProjects,
} from "./criteria-control-flow-real-helpers";
import { callBlock, scratchProject } from "./criteria-control-flow-scratch";
import { projectWithStageBlock } from "./criteria-declarations-scratch";

type Fixtures = {
  page: Page;
  browser: Browser;
  baseURL: string | undefined;
  request: APIRequestContext;
  apiURL: string;
};

/** Submits the projects, one student each, and opens the analysis page. */
const open = (
  { page, browser, baseURL, request, apiURL }: Fixtures,
  projects: string[],
): Promise<unknown> =>
  openAnalysedProjects(page, browser, baseURL!, request, apiURL, projects);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: declarations and custom calls of submitted Scratch solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("counts no declaration and no call in the solutions of the task, which have no custom block", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    await open({ page, browser, baseURL, request, apiURL }, [
      (await task.solutions.incorrect[1]()).toString("utf-8"),
      (await task.solutions.incorrect[0]()).toString("utf-8"),
    ]);

    await expectRanges(page, {
      functionDeclaration: "0 - 0",
      customFunctionCall: "0 - 0",
    });
  });

  test("counts the definition of every custom block once and every call block of a custom block once", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[callBlock("used"), callBlock("used"), callBlock("used")]],
      procedures: [
        { name: "used", body: [] },
        { name: "unused", body: [] },
      ],
    });

    await open({ page, browser, baseURL, request, apiURL }, [project]);

    // two definitions, three calls (the block which is never called adds none)
    await expectRanges(page, {
      functionDeclaration: "2 - 2",
      customFunctionCall: "3 - 3",
    });
  });

  test("counts the calls of a custom block whose name has an input slot", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [
        [callBlock("block %s"), callBlock("block %s"), callBlock("block %s")],
      ],
      procedures: [{ name: "block %s", body: [] }],
    });

    await open({ page, browser, baseURL, request, apiURL }, [project]);

    await expectRanges(page, {
      functionDeclaration: "1 - 1",
      customFunctionCall: "3 - 3",
    });
  });

  test("counts the calls of a name which two components define once for every call", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await projectWithStageBlock(
      {
        scripts: [[callBlock("jump")]],
        procedures: [{ name: "jump", body: [] }],
      },
      "jump",
    );

    await open({ page, browser, baseURL, request, apiURL }, [project]);

    // two definitions of the name, one call in the sprite and one in the stage
    await expectRanges(page, {
      functionDeclaration: "2 - 2",
      customFunctionCall: "2 - 2",
    });
  });

  test("breaks the page when the call filter meets a custom block named toString (known defect)", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[callBlock("toString")]],
      procedures: [{ name: "toString", body: [] }],
    });
    await open({ page, browser, baseURL, request, apiURL }, [project]);
    // control: the declaration filter shows its count
    await expect(readOut(await formOf(page, declarationCriterion))).toHaveText(
      "1 - 1",
    );

    await openList(page);
    await page
      .locator("[data-part='content'][data-state='open']")
      .getByTestId(`select-option-${callCriterion.option}`)
      .click();

    // correct: the form shows the count of the solution, 1 - 1
    await expectKnownDefect(
      expect(page.getByTestId(callCriterion.form)).toBeVisible({
        timeout: 3000,
      }),
    );
    // seen: the count is NaN and the whole page is replaced by the error text
    await expect(
      page.getByText(/Application error: a client-side exception/),
    ).toBeVisible();
  });
});
