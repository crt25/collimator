/**
 * Small builders for the program trees (the generic AST of an analysis) which
 * the dissimilar pages compare. Every builder returns plain data, so a test
 * can write two programs side by side and change one part.
 */
export type Node = Record<string, unknown>;

// expressions
export const lit = (value: string, type = "number"): Node => ({
  nodeType: "expression",
  expressionType: "literal",
  type,
  value,
});

export const variable = (name: string): Node => ({
  nodeType: "expression",
  expressionType: "variable",
  name,
});

export const op = (operator: string, ...operands: Node[]): Node => ({
  nodeType: "expression",
  expressionType: "operator",
  operator,
  operands,
});

export const callExpr = (name: string, ...args: Node[]): Node => ({
  nodeType: "expression",
  expressionType: "functionCall",
  name,
  arguments: args,
});

export const exprSeq = (...expressions: Node[]): Node => ({
  nodeType: "expression",
  expressionType: "sequence",
  expressions,
});

export const exprAssign = (name: string, value: Node): Node => ({
  nodeType: "expression",
  expressionType: "assignment",
  variable: variable(name),
  value,
});

export const lambda = (
  parameterNames: string[],
  body: Node,
  decorators?: Node[],
): Node => ({
  nodeType: "expression",
  expressionType: "lambda",
  parameterNames,
  decorators,
  body,
});

// statements
const statement = (statementType: string, rest: Node = {}): Node => ({
  nodeType: "statement",
  statementType,
  ...rest,
});

export const seq = (...statements: Node[]): Node =>
  statement("sequence", { statements });

export const call = (name: string, ...args: Node[]): Node =>
  statement("functionCall", { name, arguments: args });

export const assign = (name: string, value: Node): Node =>
  statement("assignment", { variable: variable(name), value });

export const multi = (assignmentExpressions: Node[], values: Node[]): Node =>
  statement("multiAssignment", { assignmentExpressions, values });

export const cond = (
  condition: Node | null,
  whenTrue: Node = seq(),
  whenFalse: Node = seq(),
): Node => statement("condition", { condition, whenTrue, whenFalse });

export const loop = (condition: Node | null, body: Node = seq()): Node =>
  statement("loop", { condition, body });

export const decl = (name: string, value: Node, type?: string): Node =>
  statement("variableDeclaration", { name, value, type });

export const fn = (
  name: string,
  parameterNames: string[],
  body: Node = seq(),
  decorators?: Node[],
): Node =>
  statement("functionDeclaration", {
    name,
    parameterNames,
    decorators,
    body,
  });

export const ret = (value: Node | null = null): Node =>
  statement("return", { value });

export const brk = (): Node => statement("break");

export const cont = (): Node => statement("continue");

export const exprStmt = (expression: Node): Node =>
  statement("expressionAsStatement", { expression });

export const cls = (
  name: string,
  baseClasses: Node[] = [],
  body: Node = seq(),
  decorators?: Node[],
): Node =>
  statement("classDeclaration", { name, baseClasses, decorators, body });

// the root
export const listener = (
  event: string,
  action: Node,
  parameters: Node[] = [],
): Node => ({
  nodeType: "eventListener",
  condition: { event, parameters },
  action,
});

export const actor = (
  eventListeners: Node[],
  functionDeclarations: Node[] = [],
  componentId?: string,
): Node => ({
  nodeType: "actor",
  ...(componentId === undefined ? {} : { componentId }),
  eventListeners,
  functionDeclarations,
});

export const withComponent = <T extends Node>(node: T, id: string): T => ({
  ...node,
  componentId: id,
});

export const flag = "event_whenflagclicked";

/** A program of one actor with one listener of the flag event. */
export const program = (...statements: Node[]): Node[] => [
  actor([listener(flag, seq(...statements))]),
];

/** The base statements of the comparisons: two calls and an assignment. */
export const base = (): Node[] => [
  call("move", lit("10")),
  assign("x", lit("1")),
  call("say", lit("hello", "string")),
];

/**
 * A program which differs from every other program of the tests in all of its
 * parts: it is the one the pairs of a test are all compared with.
 */
export const stranger = (): Node[] =>
  program(
    loop(
      op("<", variable("zz"), lit("99")),
      seq(call("zzz", lit("1")), call("zzzz", lit("2")), brk()),
    ),
    decl("qq", lit("7"), "bigint"),
    cls("Qq", [variable("Ww")], seq(fn("ee", ["a", "b", "c"]))),
  );

/** A second program of that kind, different from the first and from all others. */
export const stranger2 = (): Node[] =>
  program(
    cond(
      variable("kk"),
      seq(call("jjj", lit("3")), ret(variable("hh"))),
      seq(cont()),
    ),
    exprStmt(callExpr("uu", lit("5", "string"), lit("6"))),
    fn("oo", ["p"], seq(call("pp"))),
  );
