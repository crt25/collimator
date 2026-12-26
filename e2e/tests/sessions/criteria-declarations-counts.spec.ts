import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";

import {
  actor,
  addFilter,
  assignmentExpression,
  callCriterion,
  callExpression,
  callStatement,
  calling,
  classDeclaration,
  condition,
  declaration,
  declarationCriterion,
  declaring,
  expect,
  expectCounts,
  expectKnownDefect,
  expressionStatement,
  lambda,
  listener,
  literal,
  loop,
  openCounts,
  openList,
  operator,
  readOut,
  sequence,
  simple,
  variable,
} from "./criteria-declarations-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the number of function declarations", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("counts no declaration in a program without one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [simple([callStatement("print")])],
      0,
      0,
    );
  });

  test("counts one declaration as one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      declaring(["f"]),
      1,
      0,
    );
  });

  test("adds up the declarations of one actor and of several actors", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor([listener([])], [declaration("a"), declaration("b")]),
        actor([listener([])], [declaration("c")]),
      ],
      3,
      0,
    );
  });

  test("counts a declaration in the body of a declaration, a loop, both branches of a condition and a class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [
            listener([
              loop(variable(), sequence([declaration("in_loop")])),
              condition(
                variable(),
                sequence([declaration("in_true")]),
                sequence([declaration("in_false")]),
              ),
              classDeclaration(
                sequence([declaration("first"), declaration("second")]),
              ),
            ]),
          ],
          [declaration("outer", sequence([declaration("inner")]))],
        ),
      ],
      7,
      0,
    );
  });

  test("does not count lambdas, classes without a method or calls as declarations", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        simple([
          expressionStatement(lambda(sequence([]))),
          classDeclaration(sequence([])),
          callStatement("f"),
          expressionStatement(callExpression("f")),
        ]),
      ],
      0,
      0,
    );
  });

  test("counts two declarations of the same name twice", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor([listener([])], [declaration("same")]),
        actor([listener([])], [declaration("same")]),
      ],
      2,
      0,
    );
  });
});

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the number of custom function calls", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("counts a call of a declared function in a statement", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts({ page, baseURL, request, apiURL }, calling(1, 1), 1, 1);
  });

  test("counts a call of a declared function in an expression", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [
            listener([
              expressionStatement(
                assignmentExpression(variable(), callExpression("f")),
              ),
            ]),
          ],
          [declaration("f")],
        ),
      ],
      1,
      1,
    );
  });

  test("adds up the calls in statements and in expressions over several declared names", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [
            listener([
              callStatement("f"),
              callStatement("f"),
              expressionStatement(callExpression("f")),
              callStatement("g"),
              callStatement("g"),
            ]),
          ],
          [declaration("f"), declaration("g")],
        ),
      ],
      2,
      5,
    );
  });

  test("counts no call of a function which is not declared, and no declared function which is never called", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [
            listener([
              callStatement("motion_movesteps"),
              expressionStatement(callExpression("print")),
            ]),
          ],
          [declaration("never_called")],
        ),
      ],
      1,
      0,
    );
  });

  test("counts a call of a function inside its own body", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [listener([])],
          [declaration("f", sequence([callStatement("f")]))],
        ),
      ],
      1,
      1,
    );
  });

  test("counts a call in an actor which comes before the actor which declares the function", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor([listener([callStatement("f")])]),
        actor([listener([])], [declaration("f")]),
      ],
      1,
      1,
    );
  });

  test("counts the calls wherever the walk finds an expression", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // an argument of a call, an operand, the test of a loop, the test of a
    // condition, a parameter of the event, the body of a lambda and the body
    // of another declaration: one call of f in each place
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [
            listener(
              [
                callStatement("print", [callExpression("f")]),
                expressionStatement(operator([callExpression("f"), literal()])),
                loop(callExpression("f"), sequence([])),
                condition(callExpression("f"), sequence([])),
                expressionStatement(lambda(sequence([callStatement("f")]))),
              ],
              { parameters: [callExpression("f")] },
            ),
          ],
          [declaration("f"), declaration("g", sequence([callStatement("f")]))],
        ),
      ],
      2,
      7,
    );
  });

  test("counts a call inside the body of another declared function", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [listener([callStatement("a")])],
          [declaration("a", sequence([callStatement("b")])), declaration("b")],
        ),
      ],
      2,
      2,
    );
  });

  test("counts the calls of a function once when it is declared twice", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor([listener([callStatement("f")])], [declaration("f")]),
        actor([listener([])], [declaration("f")]),
      ],
      2,
      1,
    );
  });

  test("counts no call written as a method call or as the creation of an object (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the Python converter builds `self.f()` as an operator over a field
    // access, and `C()` as a creation: neither is a function call node
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [
            listener([
              expressionStatement({
                nodeType: "expression",
                expressionType: "operator",
                operator: "functionInvocation",
                operands: [variable(undefined, "self.f")],
              }),
            ]),
          ],
          [declaration("f")],
        ),
      ],
      1,
      0,
    );
  });

  test("counts no call in the decorators of a declaration (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [listener([])],
          [declaration("f", sequence([]), [callExpression("f")])],
        ),
      ],
      1,
      0,
    );
  });

  test("counts a call in the decorators of a lambda", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await expectCounts(
      { page, baseURL, request, apiURL },
      [
        actor(
          [
            listener([
              expressionStatement(lambda(sequence([]), [callExpression("f")])),
            ]),
          ],
          [declaration("f")],
        ),
      ],
      1,
      1,
    );
  });
});

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the number of calls of a function named like a property of every object", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("breaks the page when the call filter is added for a function named constructor (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      [
        actor(
          [listener([callStatement("constructor")])],
          [declaration("constructor")],
        ),
      ],
    ]);
    // control: the declaration filter of the same program shows its count
    await expect(
      readOut(await addFilter(page, declarationCriterion)),
    ).toHaveText("1 - 1");

    await openList(page);
    await page
      .locator("[data-part='content'][data-state='open']")
      .getByTestId(`select-option-${callCriterion.option}`)
      .click();

    // correct: the form shows the count of the program, 1 - 1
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
