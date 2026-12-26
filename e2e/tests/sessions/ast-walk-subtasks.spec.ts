import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actor,
  analysisLesson,
  breaking,
  callExpression,
  callStatement,
  chooseSubtask,
  declaration,
  expectRanges,
  expressionStatement,
  listener,
  literal,
  loop,
  multiAssignment,
  openPrograms,
  operator,
  returningValue,
  sequence,
  simple,
  subtaskOptions,
  subtaskTrigger,
  subtaskValue,
  variable,
} from "./ast-walk-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the sub-tasks found by the walk", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("lists the component of every kind of node once, however deep it is", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        actor(
          [
            listener(
              [
                loop(
                  variable(),
                  sequence([
                    breaking("statement"),
                    callStatement("move", [literal("expression")]),
                  ]),
                ),
              ],
              { component: "listener" },
            ),
          ],
          [declaration("f", sequence([breaking("function")]))],
          "actor",
        ),
      ],
      [simple([breaking("statement")])],
    ]);

    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText([
      "actor",
      "listener",
      "statement",
      "expression",
      "function",
    ]);
  });

  test("lists no component which sits only on the value of a return or on the decorators of a function declaration (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          returningValue(literal("value")),
          declaration("f", sequence([]), [literal("decorator")]),
          breaking("visible"),
        ]),
      ],
    ]);

    await subtaskTrigger(page).click();

    // a component on the walked nodes is listed (the control); these two are not
    await expect(subtaskOptions(page)).toHaveText(["visible"]);
  });

  test("counts the nodes of the chosen component and the nodes without a component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          breaking("a"),
          breaking("b"),
          breaking(),
          callStatement("say", [literal("a"), literal("b"), literal()]),
        ]),
      ],
    ]);
    await expectRanges(page, { statement: "4 - 4", expression: "3 - 3" });

    await chooseSubtask(page, "a");

    await expect(subtaskValue(page)).toHaveText("a");
    await expectRanges(page, { statement: "3 - 3", expression: "2 - 2" });
  });

  test("still walks a multiple assignment after a sub-task is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([multiAssignment([variable(), variable()], [literal()])]),
        simple([breaking("a")]),
      ],
    ]);
    await expectRanges(page, { statement: "2 - 2", expression: "3 - 3" });

    await chooseSubtask(page, "a");

    // the walk reads the targets of the node as they were; the page works
    await expect(subtaskValue(page)).toHaveText("a");
    await expectRanges(page, { statement: "2 - 2", expression: "3 - 3" });
  });

  test("still walks the expression of an expression statement after a sub-task is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          expressionStatement(callExpression("f", [literal()])),
          expressionStatement(operator([literal(), literal()])),
        ]),
        simple([breaking("a")]),
      ],
    ]);
    await expectRanges(page, { statement: "3 - 3", expression: "5 - 5" });

    await chooseSubtask(page, "a");

    await expect(subtaskValue(page)).toHaveText("a");
    await expectRanges(page, { statement: "3 - 3", expression: "5 - 5" });
  });
});
