import { APIRequestContext, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  actor,
  assignment,
  breaking,
  breaks,
  callExpression,
  callStatement,
  condition,
  declaration,
  expectRanges,
  expressionStatement,
  listener,
  literal,
  loop,
  openCounts,
  operator,
  programOf,
  sequence,
  simple,
  variable,
  type Node,
} from "./criteria-statements-helpers";

type Fixtures = {
  page: Page;
  baseURL: string | undefined;
  request: APIRequestContext;
  apiURL: string;
};

/** Opens the page for one program and asserts the two ranges the filters show. */
const expectCounts = async (
  { page, baseURL, request, apiURL }: Fixtures,
  program: Node[],
  statements: number,
  expressions: number,
): Promise<void> => {
  await openCounts(page, baseURL!, request, apiURL, [program]);
  await expectRanges(page, {
    statement: `${statements} - ${statements}`,
    expression: `${expressions} - ${expressions}`,
  });
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the numbers of statements and expressions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("counts the statements of a script one by one and not the sequences which hold them", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        simple([
          breaking(),
          sequence([breaking(), sequence([breaking(), breaking()])]),
        ]),
      ],
      4,
      0,
    );
  });

  test("counts a script with only a hat block as no statement and no expression", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts({ page, baseURL, request, apiURL }, programOf([]), 0, 0);
  });

  test("counts the condition and the statements of both branches", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the condition, two statements in the true branch, one in the false
    // branch, and the test of the condition as an expression
    await expectCounts(
      { page, baseURL, request, apiURL },
      programOf([
        condition(variable(), sequence(breaks(2)), sequence(breaks(1))),
      ]),
      4,
      1,
    );
  });

  test("counts the loop, its body and the statements nested in the loop and the condition", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      programOf([
        loop(
          variable(),
          sequence([
            condition(variable(), sequence(breaks(1)), sequence([])),
            ...breaks(1),
          ]),
        ),
      ]),
      4,
      2,
    );
  });

  test("counts a declaration and the statements of its body once, and every call as a statement", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the declaration and its two statements, two calls
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [listener([callStatement("f"), callStatement("f")])],
          [declaration("f", sequence(breaks(2)))],
        ),
      ],
      5,
      0,
    );
  });

  test("adds up the statements of several actors and listeners", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor([listener(breaks(2)), listener(breaks(1))]),
        actor([listener(breaks(3))]),
        simple(breaks(4)),
      ],
      10,
      0,
    );
  });

  test("counts the literals and the operators of an operator expression", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // a call whose argument adds two numbers: the operator and its two operands
    await expectCounts(
      { page, baseURL, request, apiURL },
      programOf([callStatement("move", [operator([literal(), literal()])])]),
      1,
      3,
    );
  });

  test("counts a variable and an assignment of a variable as expressions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the assignment statement holds the variable and its value
    await expectCounts(
      { page, baseURL, request, apiURL },
      programOf([
        assignment(variable(), literal()),
        expressionStatement(variable()),
      ]),
      2,
      3,
    );
  });

  test("counts the parameters of the hat block as expressions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor([
          listener(breaks(1), { parameters: [literal(), variable()] }),
          listener(breaks(1)),
        ]),
      ],
      2,
      2,
    );
  });

  test("counts the expressions in the conditions of a condition and of a loop", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      programOf([
        condition(
          operator([variable(), literal()]),
          sequence([]),
          sequence([]),
        ),
        loop(callExpression("done", [literal()]), sequence([])),
      ]),
      2,
      5,
    );
  });

  test("counts no expression in a project without any", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      programOf([breaking(), loop(null, sequence(breaks(1)))]),
      3,
      0,
    );
  });
});
