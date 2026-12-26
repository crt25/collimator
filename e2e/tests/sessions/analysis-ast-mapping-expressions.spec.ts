import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  analysisLesson,
  assignmentExpression,
  breaking,
  callExpression,
  callStatement,
  chooseSubtask,
  expectRanges,
  expressionSequence,
  lambda,
  literal,
  named,
  openPrograms,
  operator,
  sequence,
  simple,
  variable,
  type Node,
} from "./analysis-ast-mapping-helpers";

/** The program of the tests: one call of print with the given arguments, and a node which names the component "a". */
const printing = (args: Node[]): Node[] => [
  simple([callStatement("print", args)]),
  named("a"),
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the expressions of a chosen sub-task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("drops the operands and arguments of another component from an operator and from a call", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      printing([
        operator([literal(), literal(), literal("b")]),
        callExpression("len", [literal(), literal(), literal("b")]),
      ]),
    ]);
    await expectRanges(page, { expression: "8 - 8", statement: "1 - 1" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { expression: "6 - 6", statement: "1 - 1" });
  });

  test("drops an expression sequence of which no member stays, and keeps one of which a member stays", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          callStatement("print", [
            expressionSequence([literal("b"), literal("b")]),
          ]),
          callStatement("print", [
            expressionSequence([literal("b"), literal()]),
          ]),
        ]),
        named("a"),
      ],
    ]);
    await expectRanges(page, { expression: "6 - 6", statement: "2 - 2" });

    await chooseSubtask(page, "a");

    // the first sequence goes with both members, the second stays with one
    await expectRanges(page, { expression: "2 - 2", statement: "2 - 2" });
  });

  test("drops an assignment expression of which the target or the value belongs to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      printing([
        assignmentExpression(variable(), literal()),
        assignmentExpression(variable(), literal("b")),
        assignmentExpression(variable("b"), literal()),
      ]),
    ]);
    await expectRanges(page, { expression: "9 - 9" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { expression: "3 - 3" });
  });

  test("drops a lambda of which the body belongs to another component, and its decorators of another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      printing([
        lambda(sequence([breaking()], "b")),
        lambda(sequence([])),
        lambda(sequence([]), [literal("b"), literal()]),
      ]),
    ]);
    await expectRanges(page, { expression: "5 - 5", statement: "2 - 2" });

    await chooseSubtask(page, "a");

    // the first lambda goes with its body, the third keeps one decorator
    await expectRanges(page, { expression: "3 - 3", statement: "1 - 1" });
  });
});
