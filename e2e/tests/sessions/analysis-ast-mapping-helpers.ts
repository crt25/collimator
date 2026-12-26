/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  addFilter,
  criteria,
  readOut,
  type Criterion,
} from "../form/form-checkbox-and-ranges-helpers";
import {
  analysesBody,
  openWith,
  referenceAnalysis,
  studentAnalysis,
} from "./analysis-page-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type {
  CurrentStudentAnalysisDto,
  ReferenceAnalysisDto,
} from "@/api/collimator/generated/models";

export { expect };
export {
  analysisLesson,
  chartTooltip,
  chooseOption,
  chooseSubtask,
  comparisonTag,
  heading,
  nicknameFor,
  sweepChart,
  subtaskClear,
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
  subtaskValue,
} from "./analysis-page-helpers";
export {
  addFilter,
  chooseFunction,
  criteria,
  press,
  readOut,
  thumbs,
} from "../form/form-checkbox-and-ranges-helpers";

/** A node of a program tree, as the backend sends it (a plain object). */
export type Node = Record<string, unknown>;

const tagged = (component?: string): Node =>
  component === undefined ? {} : { componentId: component };

// expressions

export const literal = (component?: string): Node => ({
  nodeType: "expression",
  expressionType: "literal",
  type: "number",
  value: "1",
  ...tagged(component),
});

export const variable = (component?: string, name = "x"): Node => ({
  nodeType: "expression",
  expressionType: "variable",
  name,
  ...tagged(component),
});

export const operator = (operands: Node[], component?: string): Node => ({
  nodeType: "expression",
  expressionType: "operator",
  operator: "+",
  operands,
  ...tagged(component),
});

export const callExpression = (
  name: string,
  args: Node[] = [],
  component?: string,
): Node => ({
  nodeType: "expression",
  expressionType: "functionCall",
  name,
  arguments: args,
  ...tagged(component),
});

export const expressionSequence = (
  expressions: Node[],
  component?: string,
): Node => ({
  nodeType: "expression",
  expressionType: "sequence",
  expressions,
  ...tagged(component),
});

export const assignmentExpression = (
  target: Node,
  value: Node,
  component?: string,
): Node => ({
  nodeType: "expression",
  expressionType: "assignment",
  variable: target,
  value,
  ...tagged(component),
});

export const lambda = (
  body: Node,
  decorators?: Node[],
  component?: string,
): Node => ({
  nodeType: "expression",
  expressionType: "lambda",
  parameterNames: [],
  body,
  ...(decorators === undefined ? {} : { decorators }),
  ...tagged(component),
});

// statements

export const sequence = (statements: Node[], component?: string): Node => ({
  nodeType: "statement",
  statementType: "sequence",
  statements,
  ...tagged(component),
});

export const callStatement = (
  name: string,
  args: Node[] = [],
  component?: string,
): Node => ({
  nodeType: "statement",
  statementType: "functionCall",
  name,
  arguments: args,
  ...tagged(component),
});

export const condition = (
  test: Node | null,
  whenTrue: Node,
  whenFalse: Node = sequence([]),
  component?: string,
): Node => ({
  nodeType: "statement",
  statementType: "condition",
  condition: test,
  whenTrue,
  whenFalse,
  ...tagged(component),
});

export const loop = (
  test: Node | null,
  body: Node,
  component?: string,
): Node => ({
  nodeType: "statement",
  statementType: "loop",
  condition: test,
  body,
  ...tagged(component),
});

export const declaration = (
  name: string,
  body: Node = sequence([]),
  decorators?: Node[],
  component?: string,
): Node => ({
  nodeType: "statement",
  statementType: "functionDeclaration",
  name,
  parameterNames: [],
  body,
  ...(decorators === undefined ? {} : { decorators }),
  ...tagged(component),
});

export const assignment = (
  target: Node,
  value: Node,
  component?: string,
): Node => ({
  nodeType: "statement",
  statementType: "assignment",
  variable: target,
  value,
  ...tagged(component),
});

export const multiAssignment = (
  targets: Node[],
  values: Node[],
  component?: string,
): Node => ({
  nodeType: "statement",
  statementType: "multiAssignment",
  assignmentExpressions: targets,
  values,
  ...tagged(component),
});

export const variableDeclaration = (
  value: Node,
  component?: string,
  name = "v",
): Node => ({
  nodeType: "statement",
  statementType: "variableDeclaration",
  name,
  value,
  ...tagged(component),
});

export const expressionStatement = (
  expression: Node,
  component?: string,
): Node => ({
  nodeType: "statement",
  statementType: "expressionAsStatement",
  expression,
  ...tagged(component),
});

export const classDeclaration = (
  body: Node,
  baseClasses: Node[] = [],
  decorators?: Node[],
  component?: string,
): Node => ({
  nodeType: "statement",
  statementType: "classDeclaration",
  name: "C",
  baseClasses,
  body,
  ...(decorators === undefined ? {} : { decorators }),
  ...tagged(component),
});

export const returning = (component?: string): Node => ({
  nodeType: "statement",
  statementType: "return",
  value: null,
  ...tagged(component),
});

export const breaking = (component?: string): Node => ({
  nodeType: "statement",
  statementType: "break",
  ...tagged(component),
});

export const continuing = (component?: string): Node => ({
  nodeType: "statement",
  statementType: "continue",
  ...tagged(component),
});

/** `count` statements which each count once and nothing else. */
export const breaks = (count: number, component?: string): Node[] =>
  Array.from({ length: count }, () => breaking(component));

// the tree

export const listener = (
  statements: Node[],
  options: { parameters?: Node[]; component?: string } = {},
): Node => ({
  nodeType: "eventListener",
  condition: {
    event: "event_whenflagclicked",
    parameters: options.parameters ?? [],
  },
  action: sequence(statements),
  ...tagged(options.component),
});

export const actor = (
  listeners: Node[],
  declarations: Node[] = [],
  component?: string,
): Node => ({
  nodeType: "actor",
  eventListeners: listeners,
  functionDeclarations: declarations,
  ...tagged(component),
});

/** An actor with one listener whose action holds `statements`. */
export const simple = (statements: Node[], component?: string): Node =>
  actor([listener(statements)], [], component);

/** An actor of one component without anything in it: it only names the component. */
export const named = (component: string): Node => simple([], component);

// analyses

/** What the answer of the backend holds for one program: a string, as it is. */
const asText = (ast: unknown): string =>
  typeof ast === "string" ? ast : JSON.stringify(ast);

export const studentOf = (
  lesson: Lesson,
  studentId: number,
  ast: unknown,
): CurrentStudentAnalysisDto => ({
  ...studentAnalysis(lesson, {
    studentId,
    solutionId: 9000 + studentId,
    parts: [],
  }),
  genericAst: asText(ast),
});

export const referenceOf = (
  lesson: Lesson,
  ast: unknown,
  title = "model answer",
): ReferenceAnalysisDto => ({
  ...referenceAnalysis(lesson, { parts: [], title }),
  genericAst: asText(ast),
});

/**
 * Opens the analysis page with one student analysis for each program (students
 * 1001, 1002, ...) and the reference analyses for the programs in `references`.
 */
export const openPrograms = (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  programs: unknown[],
  references: unknown[] = [],
) =>
  openWith(
    page,
    baseURL,
    lesson,
    analysesBody(
      programs.map((ast, index) => studentOf(lesson, 1001 + index, ast)),
      references.map((ast, index) =>
        referenceOf(lesson, ast, `model answer ${index + 1}`),
      ),
    ),
  );

// the numbers the page shows

export type Kind = keyof typeof criteria;

/** The text "min - max" of the filter of a criterion: adds the filter when it is not there. */
export const rangeOf = async (page: Page, kind: Kind): Promise<Locator> => {
  const criterion: Criterion = criteria[kind];
  const form = page.getByTestId(criterion.form);
  if ((await form.count()) === 0) {
    await addFilter(page, criterion);
  }

  return readOut(page.getByTestId(criterion.form));
};

/** Asserts the ranges "min - max" of some criteria, as the filters show them. */
export const expectRanges = async (
  page: Page,
  expected: Partial<Record<Kind, string>>,
): Promise<void> => {
  for (const [kind, text] of Object.entries(expected) as [Kind, string][]) {
    await expect(await rangeOf(page, kind), `range of ${kind}`).toHaveText(
      text,
    );
  }
};

/** The value of every option of the open list of the select with the test id. */
export const optionValues = (page: Page): Promise<string[]> =>
  page
    .locator(
      "[data-part='content'][data-state='open'] [data-testid^='select-option-']",
    )
    .evaluateAll((items) =>
      items.map((item) =>
        item.getAttribute("data-testid")!.replace("select-option-", ""),
      ),
    );

/**
 * A program in which every criterion counts another number: 15 statements, 7
 * expressions, 1 condition, 3 loops, 2 declarations, 4 calls of declared
 * functions and 5 calls of functions which are not declared (3 of print, 2 of
 * len, in the order of their first call).
 */
export const countingProgram = (): Node[] => [
  actor(
    [
      listener([
        condition(
          variable(),
          sequence([callStatement("print"), callStatement("print")]),
          sequence([callStatement("len")]),
        ),
        loop(
          variable(),
          sequence([
            loop(
              null,
              sequence([loop(null, sequence([callStatement("print")]))]),
            ),
          ]),
        ),
        callStatement("f"),
        callStatement("f"),
        expressionStatement(callExpression("f")),
        expressionStatement(callExpression("f")),
        expressionStatement(callExpression("len", [literal(), literal()])),
        declaration("g"),
      ]),
    ],
    [declaration("f")],
  ),
];
