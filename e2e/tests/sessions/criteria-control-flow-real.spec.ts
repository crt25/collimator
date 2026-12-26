import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { task } from "../task/solve-submit-helpers";
import {
  bounds,
  conditionCriterion,
  formOf,
  limits,
  loopCriterion,
  readOut,
} from "./criteria-control-flow-helpers";
import {
  closeStudents,
  openAnalysedProjects,
} from "./criteria-control-flow-real-helpers";
import {
  callBlock,
  foreverBlock,
  ifBlock,
  ifElseBlock,
  moveBlock,
  repeatBlock,
  repeatUntilBlock,
  scratchProject,
  waitUntilBlock,
} from "./criteria-control-flow-scratch";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: conditions and loops of submitted Scratch solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("counts the if block of a submitted solution as one condition", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[ifBlock([moveBlock()])]],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "1 - 1",
    );
    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "0 - 0",
    );
  });

  test("counts the if else block of a submitted solution as one condition", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[ifElseBlock([moveBlock()], [moveBlock()])]],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "1 - 1",
    );
  });

  test("counts a condition inside a custom block of a submitted solution once, however often the block is called", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[callBlock("f"), callBlock("f")]],
      procedures: [{ name: "f", body: [ifBlock([moveBlock()])] }],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "1 - 1",
    );
  });

  test("counts the repeat until block as a loop, not as a condition", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[repeatUntilBlock([moveBlock()])]],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "1 - 1",
    );
    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "0 - 0",
    );
  });

  test("counts the wait until block as neither a condition nor a loop", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[waitUntilBlock(), moveBlock()]],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "0 - 0",
    );
    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "0 - 0",
    );
  });

  test("counts no loop in the solutions without a loop block", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const plain = (await task.solutions.incorrect[0]()).toString("utf-8");
    const withIf = await scratchProject({
      scripts: [[ifBlock([moveBlock()])]],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      plain,
      withIf,
    ]);

    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "0 - 0",
    );
    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "0 - 1",
    );
  });

  test("counts the repeat block of the fixture solution as one loop and takes the limits from all solutions", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const plain = (await task.solutions.incorrect[0]()).toString("utf-8");
    const repeating = (await task.solutions.incorrect[1]()).toString("utf-8");

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      plain,
      repeating,
    ]);

    const form = await formOf(page, loopCriterion);
    await expect(readOut(form)).toHaveText("0 - 1");
    expect(await limits(form)).toEqual([0, 1]);
    expect(await bounds(form)).toEqual([0, 1]);
  });

  test("counts the forever block as one loop", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[foreverBlock([moveBlock()])]],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "1 - 1",
    );
    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "0 - 0",
    );
  });

  test("counts the loops nested in other loops of a submitted solution", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [
        [foreverBlock([repeatBlock([repeatUntilBlock([moveBlock()])])])],
      ],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "3 - 3",
    );
  });

  test("counts a loop inside a custom block of a submitted solution once, however often the block is called", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[callBlock("f"), callBlock("f")]],
      procedures: [{ name: "f", body: [repeatBlock([moveBlock()])] }],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "1 - 1",
    );
  });

  test("counts a loop inside an if block for both filters, one each", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const project = await scratchProject({
      scripts: [[ifBlock([repeatBlock([moveBlock()])])]],
    });

    await openAnalysedProjects(page, browser, baseURL!, request, apiURL, [
      project,
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "1 - 1",
    );
    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "1 - 1",
    );
  });
});
