import { APIRequestContext, Page } from "@playwright/test";
import { criteria } from "../form/form-checkbox-and-ranges-helpers";
import {
  actor,
  callStatement,
  declaration,
  listener,
  openCounts,
  type Node,
} from "./criteria-control-flow-helpers";
import { expectRanges } from "./analysis-ast-mapping-helpers";
import type { Criterion } from "../form/form-checkbox-and-ranges-helpers";

export {
  actor,
  assignmentExpression,
  callExpression,
  callStatement,
  classDeclaration,
  condition,
  declaration,
  expressionStatement,
  lambda,
  listener,
  literal,
  loop,
  operator,
  sequence,
  simple,
  variable,
  type Node,
} from "./analysis-ast-mapping-helpers";
export {
  addFilter,
  addFilterValue,
  analysesBody,
  bounds,
  chartTooltip,
  chooseFrench,
  chooseOption,
  expect,
  expectKnownDefect,
  filterHeading,
  focusUntil,
  formOf,
  limits,
  looks,
  nicknameFor,
  offeredFilters,
  openCounts,
  openList,
  press,
  programOf,
  putOnX,
  putOnY,
  readOut,
  removeFilter,
  selectValue,
  solids,
  studentOf,
  sweepChart,
  thumbs,
} from "./criteria-control-flow-helpers";
export { expectRanges } from "./analysis-ast-mapping-helpers";

export const declarationCriterion: Criterion = criteria.functionDeclaration;
export const callCriterion: Criterion = criteria.customFunctionCall;

/** A program of one actor which declares the functions and calls none. */
export const declaring = (names: string[]): Node[] => [
  actor(
    [listener([])],
    names.map((name) => declaration(name)),
  ),
];

/**
 * A program which declares `declared` functions (the first one is `f`) and
 * calls `f` as a statement `calls` times: it counts `declared` declarations
 * and `calls` custom function calls.
 */
export const calling = (declared: number, calls: number): Node[] => [
  actor(
    [listener(Array.from({ length: calls }, () => callStatement("f")))],
    Array.from({ length: declared }, (_, index) =>
      declaration(index === 0 ? "f" : `g${index}`),
    ),
  ),
];

type Fixtures = {
  page: Page;
  baseURL: string | undefined;
  request: APIRequestContext;
  apiURL: string;
};

/**
 * Opens the page for one program and asserts the two ranges the filters show:
 * the number of function declarations and of custom function calls.
 */
export const expectCounts = async (
  { page, baseURL, request, apiURL }: Fixtures,
  program: Node[],
  declarations: number,
  calls: number,
): Promise<void> => {
  await openCounts(page, baseURL!, request, apiURL, [program]);
  await expectRanges(page, {
    functionDeclaration: `${declarations} - ${declarations}`,
    customFunctionCall: `${calls} - ${calls}`,
  });
};
export { chooseSubtask, subtaskValue } from "./analysis-page-helpers";
