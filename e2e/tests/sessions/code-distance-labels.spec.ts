import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  actor,
  call,
  callExpr,
  cls,
  cond,
  cont,
  brk,
  decl,
  exprStmt,
  fn,
  lambda,
  listener,
  lit,
  loop,
  assign,
  op,
  program,
  ret,
  seq,
  variable,
  withComponent,
  flag,
  type Node,
} from "./code-distance-ast";
import { comparePrograms } from "./code-distance-helpers";

type Row = { title: string; first: Node[]; second: Node[] };

/** A program of one actor whose listener holds the statements. */
const withListener = (event: string, ...statements: Node[]): Node[] => [
  actor([listener(event, seq(...statements))]),
];

/** A program of one actor with a declared function and a flag listener. */
const withDeclarations = (...declarations: Node[]): Node[] => [
  actor([listener(flag, seq(call("move")))], declarations),
];

const inCall = (expression: Node): Node[] => program(call("move", expression));

const labelRows: Row[] = [
  {
    title: "the event name of an event listener",
    first: withListener("event_whenflagclicked", call("move")),
    second: withListener("event_whenkeypressed", call("move")),
  },
  {
    title: "the name of a statement function call",
    first: program(call("move", lit("1"))),
    second: program(call("turn", lit("1"))),
  },
  {
    title: "the name of a function declaration",
    first: withDeclarations(fn("f", ["a"])),
    second: withDeclarations(fn("g", ["a"])),
  },
  {
    title: "the number of parameters of a function declaration",
    first: withDeclarations(fn("f", ["a"])),
    second: withDeclarations(fn("f", ["a", "b"])),
  },
  {
    title: "the name of a variable declaration",
    first: program(decl("x", lit("1"))),
    second: program(decl("y", lit("1"))),
  },
  {
    title:
      "the declared type of a variable declaration, a type against another",
    first: program(decl("x", lit("1"), "int")),
    second: program(decl("x", lit("1"), "float")),
  },
  {
    title: "the declared type of a variable declaration, a type against none",
    first: program(decl("x", lit("1"), "int")),
    second: program(decl("x", lit("1"))),
  },
  {
    title: "the name of a class declaration",
    first: program(cls("A")),
    second: program(cls("B")),
  },
  {
    title: "the value of a literal",
    first: inCall(lit("10")),
    second: inCall(lit("20")),
  },
  {
    title: "the type of a literal with the same text",
    first: inCall(lit("10", "number")),
    second: inCall(lit("10", "string")),
  },
  {
    title: "the symbol of an operator",
    first: inCall(op("+", lit("1"), lit("2"))),
    second: inCall(op("-", lit("1"), lit("2"))),
  },
  {
    title: "the name of a variable expression",
    first: inCall(variable("x")),
    second: inCall(variable("y")),
  },
  {
    title: "the name of an expression function call",
    first: inCall(callExpr("abs", lit("1"))),
    second: inCall(callExpr("sqrt", lit("1"))),
  },
  {
    title: "the number of parameters of a lambda",
    first: inCall(lambda(["a"], seq())),
    second: inCall(lambda(["a", "b"], seq())),
  },
];

/** Pairs of statements of different kinds at the same place. */
const kindRows: Row[] = [
  {
    title: "break against continue",
    first: program(brk()),
    second: program(cont()),
  },
  {
    title: "return against break",
    first: program(ret()),
    second: program(brk()),
  },
  {
    title: "a loop against a condition",
    first: program(loop(null)),
    second: program(cond(null)),
  },
  {
    title: "an assignment against an expression as statement",
    first: program(assign("x", lit("1"))),
    second: program(exprStmt(lit("1"))),
  },
  {
    title: "a nested sequence against a break",
    first: program(seq()),
    second: program(brk()),
  },
  {
    title: "a function call against a variable declaration",
    first: program(call("x")),
    second: program(decl("x", lit("1"))),
  },
];

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs: what a node is called", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const row of labelRows) {
    test(`lists programs as a pair which differ only in ${row.title}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      await comparePrograms(
        page,
        baseURL!,
        request,
        apiURL,
        row.first,
        row.second,
        "pair",
      );
    });
  }

  for (const row of kindRows) {
    test(`lists programs as a pair which differ only in a statement kind, ${row.title}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      await comparePrograms(
        page,
        baseURL!,
        request,
        apiURL,
        row.first,
        row.second,
        "pair",
      );
    });
  }

  test("does not list programs as a pair which differ only in the names of the parameters of a function", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await comparePrograms(
      page,
      baseURL!,
      request,
      apiURL,
      withDeclarations(fn("f", ["a"])),
      withDeclarations(fn("f", ["x"])),
      "no pair",
    );
  });

  test("does not list programs as a pair which differ only in the component id of a node", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await comparePrograms(
      page,
      baseURL!,
      request,
      apiURL,
      program(call("move", lit("1")), call("turn")),
      program(withComponent(call("move", lit("1")), "c1"), call("turn")),
      "no pair",
    );
  });
});
