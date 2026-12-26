import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  actor,
  analysisLesson,
  assignmentExpression,
  callExpression,
  callStatement,
  expectRanges,
  expressionSequence,
  expressionStatement,
  lambda,
  listener,
  literal,
  openPrograms,
  operator,
  sequence,
  simple,
  variable,
} from "./ast-walk-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the walk through the expressions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("counts a call in an expression and walks its arguments, nested calls too", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          expressionStatement(
            callExpression("max", [
              callExpression("abs", [literal()]),
              literal(),
            ]),
          ),
        ]),
      ],
    ]);

    await expectRanges(page, {
      expression: "4 - 4",
      builtInFunctionCall: "2 - 2",
    });
  });

  test("walks every operand of an operator, also the third one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          expressionStatement(operator([variable(), literal(), literal()])),
        ]),
      ],
    ]);

    await expectRanges(page, { expression: "4 - 4", statement: "1 - 1" });
  });

  test("walks every member of an expression sequence", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          expressionStatement(
            expressionSequence([literal(), literal(), literal()]),
          ),
        ]),
      ],
    ]);

    await expectRanges(page, { expression: "4 - 4" });
  });

  test("walks the target and the value of an assignment expression", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          expressionStatement(assignmentExpression(variable(), literal())),
        ]),
      ],
    ]);

    await expectRanges(page, { expression: "3 - 3", statement: "1 - 1" });
  });

  test("counts a lambda and walks its decorators and its body", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          expressionStatement(
            lambda(sequence([callStatement("move", [literal()])]), [literal()]),
          ),
        ]),
      ],
    ]);

    await expectRanges(page, { expression: "3 - 3", statement: "2 - 2" });
  });

  test("counts literals and variables once each", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple([callStatement("say", [literal(), variable()])])],
    ]);

    await expectRanges(page, { expression: "2 - 2", statement: "1 - 1" });
  });

  test("walks the parameters of an event as expressions, not as statements", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [actor([listener([], { parameters: [literal(), variable()] })])],
    ]);

    await expectRanges(page, { expression: "2 - 2", statement: "0 - 0" });
  });
});
