import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  analysisPaths,
  chartSummary,
  getAnalysisLesson,
  stubApps,
} from "../form/form-checkbox-and-ranges-helpers";
import {
  actor,
  analysisLesson,
  breaking,
  breaks,
  callStatement,
  countingProgram,
  declaration,
  expectRanges,
  listener,
  named,
  literal,
  openPrograms,
  operator,
  press,
  rangeOf,
  sequence,
  simple,
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
  subtaskValue,
  thumbs,
  variable,
} from "./analysis-ast-mapping-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the sub-tasks found in the programs", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("lists the components of all analyses once each, in the order of the analyses", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [named("Stage"), named("Sprite1")],
      [named("Sprite1"), named("Sprite2")],
    ]);

    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText([
      "Stage",
      "Sprite1",
      "Sprite2",
    ]);
  });

  test("finds a component on every kind of node, the actors and listeners first", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const program = [
      actor(
        [
          listener(
            [
              callStatement(
                "print",
                [operator([variable("nested")])],
                "statement",
              ),
            ],
            { parameters: [literal("parameter")], component: "listener" },
          ),
        ],
        [declaration("f", sequence([]), undefined, "declaration")],
        "actor",
      ),
    ];
    await openPrograms(page, baseURL!, lesson, [program]);

    await subtaskTrigger(page).click();

    // the actors and listeners are looked at before the statements and
    // expressions, in the order of the walk through the program
    await expect(subtaskOptions(page)).toHaveText([
      "actor",
      "listener",
      "parameter",
      "statement",
      "nested",
      "declaration",
    ]);
  });

  test("offers no sub-task for a program in which no node has a component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);

    await expect(subtaskSelect(page)).toBeVisible();
    await expect(subtaskValue(page)).toHaveText("All sub-tasks");
    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveCount(0);
    await expectRanges(page, { statement: "15 - 15" });
  });

  test("offers the sprites of a real Scratch task as sub-tasks", async ({
    page,
    baseURL,
    request,
    apiURL,
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    await stubApps(page);
    const lesson = await getAnalysisLesson(
      testInfo.file,
      browser,
      baseURL!,
      request,
      apiURL,
    );

    await page.goto(`${baseURL}${analysisPaths(lesson).analysis}`);
    await subtaskSelect(page).waitFor();
    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText(["Stage", "Sprite1"]);
  });

  test("lists no empty component and takes a node of the empty component out of every sub-task (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const program = [
      simple([breaking(""), breaking(), breaking()]),
      named("a"),
    ];
    await openPrograms(page, baseURL!, lesson, [program]);
    await expectRanges(page, { statement: "3 - 3" });

    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveText(["a"]);
    await subtaskOptions(page).first().click();

    // the statement of the empty component is neither a sub-task of its own
    // nor part of the sub-task "a": it counts only while all are shown
    await expect(subtaskValue(page)).toHaveText("a");
    await expect(await rangeOf(page, "statement")).toHaveText("2 - 2");
  });

  test("still offers a component which only occurs in an analysis the filters leave out", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple(breaks(1), "b")],
      [simple(breaks(5), "a")],
    ]);
    await expectRanges(page, { statement: "1 - 5" });
    const form = page.getByTestId("statement-filter-form");
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(await rangeOf(page, "statement")).toHaveText("2 - 5");
    // the first analysis (1 statement) is faded now, the second is solid
    await expect
      .poll(() => chartSummary(page), { message: "the filter leaves one out" })
      .toEqual({ solid: 1, faded: 1 });

    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText(["b", "a"]);
  });
});
