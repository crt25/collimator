import { APIRequestContext, Browser, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import { expectRanges } from "./criteria-statements-helpers";
import {
  closeStudents,
  openAnalysedProjects,
} from "./criteria-control-flow-real-helpers";
import {
  callBlock,
  ifElseBlock,
  moveBlock,
  repeatBlock,
  scratchProject,
} from "./criteria-control-flow-scratch";
import {
  block,
  emptied,
  flagHat,
  keyHat,
  moveBy,
  projectWith,
  reporter,
  script,
  typed,
} from "./criteria-statements-scratch";

type Fixtures = {
  page: Page;
  browser: Browser;
  baseURL: string | undefined;
  request: APIRequestContext;
  apiURL: string;
};

/**
 * Submits the project as the only solution of a new lesson and asserts the
 * counts the filters show for it. The project of the task (a flag hat and one
 * move with a number typed in) counts 1 statement and 1 expression: that is
 * what the projects below start from, unless they empty the sprite first.
 */
const expectCounts = async (
  { page, browser, baseURL, request, apiURL }: Fixtures,
  project: string,
  statements: number,
  expressions: number,
): Promise<void> => {
  await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
    project,
  ]);
  await expectRanges(page, {
    statement: `${statements} - ${statements}`,
    expression: `${expressions} - ${expressions}`,
  });
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: statements and expressions of submitted Scratch solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("counts the blocks under a hat one by one and not the hat", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[moveBlock(), moveBlock(), moveBlock()]],
    });

    // the move of the task and three more, each with the number it moves by
    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      4,
      4,
    );
  });

  test("counts a project with only a hat block as no statement and no expression", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await projectWith((sprite) => {
      emptied(sprite);
      script(sprite.blocks, "hat", [flagHat()]);
    });

    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      0,
      0,
    );
  });

  test("counts the if else block, its two branches and its test", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[ifElseBlock([moveBlock()], [moveBlock()])]],
    });

    // statements: the move of the task, the block, two moves; expressions: the
    // number of the task, the test (an operator and two operands), two numbers
    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      4,
      6,
    );
  });

  test("counts the repeat block and its body, and two expressions for the block", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[repeatBlock([moveBlock()])]],
    });

    // expressions: the number of the task, two for the repeat block (the
    // number of times and one more which the converter adds), one number
    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      3,
      4,
    );
  });

  test("counts a custom block once with its body, and every call as a statement", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[callBlock("f"), callBlock("f")]],
      procedures: [{ name: "f", body: [moveBlock(), moveBlock()] }],
    });

    // statements: the move of the task, two calls, the definition, two moves
    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      6,
      3,
    );
  });

  test("adds up the blocks of two sprites and the stage", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await projectWith((sprite, scratch) => {
      scratch.targets.push({
        ...JSON.parse(JSON.stringify(sprite)),
        name: "Other",
      });
      const stage = scratch.targets.find(
        (target) => (target as unknown as { isStage: boolean }).isStage,
      )!;
      script(stage.blocks, "stage", [flagHat(), moveBy()]);
    });

    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      3,
      3,
    );
  });

  test("counts the operator and its two operands of a sum put into a block", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await projectWith((sprite) => {
      const ids = script(sprite.blocks, "sum", [flagHat(), moveBy()]);
      sprite.blocks[ids[1]].inputs = { STEPS: [3, "sum-add", [4, "10"]] };
      reporter(sprite.blocks, "sum-add", ids[1], "operator_add", {
        inputs: { NUM1: typed("1"), NUM2: typed("2") },
      });
    });

    // expressions: the number of the task, then the operator and two operands
    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      2,
      4,
    );
  });

  test("counts the variable and the value of a block which sets a variable", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await projectWith((sprite) => {
      emptied(sprite);
      sprite.variables = { vid: ["my variable", 0] };
      script(sprite.blocks, "set", [
        flagHat(),
        block("data_setvariableto", {
          fields: { VARIABLE: ["my variable", "vid"] },
          inputs: { VALUE: [1, [10, "0"]] },
        }),
      ]);
    });

    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      1,
      2,
    );
  });

  test("counts the key of a key hat block as an expression", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await projectWith((sprite) => {
      script(sprite.blocks, "key", [keyHat(), moveBy()]);
    });

    // the flag hat of the task adds none, the key hat adds its key
    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      2,
      3,
    );
  });

  test("counts the test of an if block as expressions", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await projectWith((sprite) => {
      emptied(sprite);
      const ids = script(sprite.blocks, "if", [flagHat(), block("control_if")]);
      sprite.blocks[ids[1]].inputs = { CONDITION: [2, "if-gt"] };
      reporter(sprite.blocks, "if-gt", ids[1], "operator_gt", {
        inputs: { OPERAND1: typed("1"), OPERAND2: typed("2") },
      });
    });

    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      1,
      3,
    );
  });

  test("counts no expression for a block without any input", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await projectWith((sprite) => {
      emptied(sprite);
      script(sprite.blocks, "hide", [flagHat(), block("looks_hide")]);
    });

    await expectCounts(
      { page, browser, baseURL, request, apiURL },
      project,
      1,
      0,
    );
  });
});
