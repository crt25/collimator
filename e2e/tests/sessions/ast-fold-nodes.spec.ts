import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  analysisLesson,
  assignment,
  breaking,
  callExpression,
  chooseSubtask,
  classDeclaration,
  expectRanges,
  expressionSequence,
  literal,
  multiAssignment,
  named,
  openPrograms,
  operator,
  sequence,
  simple,
  variable,
  callStatement,
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
  type Node,
} from "./analysis-ast-mapping-helpers";

/** The program of the tests: some statements in one listener, and a node which names the component "a". */
const withComponentA = (statements: Node[]): Node[] => [
  simple(statements),
  named("a"),
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the nodes kept when a sub-task is chosen", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("drops a multiple assignment of another component with its targets and values", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        multiAssignment([variable(), variable()], [literal()], "b"),
        breaking(),
      ]),
    ]);
    await expectRanges(page, { statement: "2 - 2", expression: "3 - 3" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "0 - 0" });
  });

  test("drops a class of another component with its body, base classes and decorators", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        classDeclaration(sequence([breaking()]), [literal()], [literal()], "b"),
        breaking(),
      ]),
    ]);
    await expectRanges(page, { statement: "3 - 3", expression: "2 - 2" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "0 - 0" });
  });

  test("keeps an operator of which every operand was dropped", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        callStatement("print", [
          operator([literal("b"), literal("b")]),
          operator([literal(), literal()]),
        ]),
      ]),
    ]);
    await expectRanges(page, { expression: "6 - 6", statement: "1 - 1" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { expression: "4 - 4", statement: "1 - 1" });
  });

  test("drops the argument of another component from a call inside an assignment", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        assignment(variable(), callExpression("f", [literal(), literal("b")])),
      ]),
    ]);
    await expectRanges(page, { statement: "1 - 1", expression: "4 - 4" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "3 - 3" });
  });

  test("removes an expression sequence which was empty from the start", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        callStatement("print", [expressionSequence([]), literal()]),
      ]),
    ]);
    await expectRanges(page, { expression: "2 - 2", statement: "1 - 1" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { expression: "1 - 1", statement: "1 - 1" });
  });

  test("narrows an analysis without any actor to nothing and keeps the page working", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [],
      [simple([breaking(), breaking()], "a")],
    ]);
    await expectRanges(page, { statement: "0 - 2" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "0 - 2" });
  });

  test("counts a statement of an unknown kind until a sub-task is chosen, then fails to render the page (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const unknown: Node = {
      nodeType: "statement",
      statementType: "unknownKind",
    };
    await openPrograms(page, baseURL!, lesson, [
      [simple([breaking(), unknown]), named("a")],
    ]);
    // the walk and the list of sub-tasks accept the node
    await expectRanges(page, { statement: "2 - 2" });

    await subtaskTrigger(page).click();
    await subtaskOptions(page).first().click();

    // the narrowing throws on the node and takes the whole page down
    await expect(
      page.getByText("Application error: a client-side exception has occurred"),
    ).toBeVisible();
    await expect(subtaskSelect(page)).toBeHidden();
  });
});
