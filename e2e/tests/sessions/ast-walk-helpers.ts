import type { Node } from "./analysis-ast-mapping-helpers";

export * from "./analysis-ast-mapping-helpers";

/** A return statement which hands back `value`. */
export const returningValue = (value: Node, component?: string): Node => ({
  nodeType: "statement",
  statementType: "return",
  value,
  ...(component === undefined ? {} : { componentId: component }),
});
