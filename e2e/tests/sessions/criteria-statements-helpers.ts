import { criteria } from "../form/form-checkbox-and-ranges-helpers";
import {
  actor,
  assignment,
  breaking,
  breaks,
  callExpression,
  callStatement,
  condition,
  declaration,
  expressionStatement,
  listener,
  literal,
  loop,
  operator,
  sequence,
  simple,
  variable,
  type Node,
} from "./ast-walk-helpers";
import type { Criterion } from "../form/form-checkbox-and-ranges-helpers";

export {
  actor,
  assignment,
  breaking,
  breaks,
  callExpression,
  callStatement,
  condition,
  declaration,
  expressionStatement,
  listener,
  literal,
  loop,
  operator,
  sequence,
  simple,
  variable,
  type Node,
};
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
  putOnX,
  putOnY,
  rangeText,
  readOut,
  referenceSolid,
  removeFilter,
  selectValue,
  solids,
  studentOf,
  sweepChart,
  thumbs,
} from "./criteria-control-flow-helpers";

export const statementCriterion: Criterion = criteria.statement;
export const expressionCriterion: Criterion = criteria.expression;

/**
 * A program of one actor with one listener which holds `statements` statements
 * (each one counts once) of which `expressions` hold one expression of their
 * own: it counts `statements` statements and `expressions` expressions.
 */
export const counting = (statements: number, expressions = 0): Node[] => [
  simple([
    ...Array.from({ length: expressions }, () =>
      expressionStatement(literal()),
    ),
    ...breaks(statements - expressions),
  ]),
];

/** A program of one actor with one listener holding the statements. */
export const programOf = (statements: Node[]): Node[] => [simple(statements)];

export { chooseSubtask } from "./analysis-page-helpers";
export { expectRanges } from "./analysis-ast-mapping-helpers";
