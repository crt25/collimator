import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  actor,
  assign,
  brk,
  call,
  callExpr,
  cls,
  cond,
  decl,
  exprAssign,
  exprSeq,
  exprStmt,
  flag,
  fn,
  lambda,
  listener,
  lit,
  loop,
  multi,
  op,
  program,
  ret,
  seq,
  variable,
  type Node,
} from "./code-distance-ast";
import { comparePrograms } from "./code-distance-helpers";

type Row = {
  title: string;
  first: Node[];
  second: Node[];
  expected?: "pair" | "no pair";
};

const one = (...statements: Node[]): Node[] => program(...statements);

const inCall = (expression: Node): Node[] => program(call("move", expression));

const rows: Row[] = [
  {
    title: "an extra actor",
    first: [actor([listener(flag, seq(call("move")))])],
    second: [
      actor([listener(flag, seq(call("move")))]),
      actor([listener(flag, seq(call("move")))]),
    ],
  },
  {
    title: "an extra function declaration of an actor",
    first: [actor([listener(flag, seq(call("move")))])],
    second: [actor([listener(flag, seq(call("move")))], [fn("f", [])])],
  },
  {
    title: "a parameter of the event condition",
    first: [actor([listener(flag, seq(call("move")), [lit("1")])])],
    second: [actor([listener(flag, seq(call("move")), [lit("2")])])],
  },
  {
    title: "an extra statement in the action of an event listener",
    first: one(call("move")),
    second: one(call("move"), call("turn")),
  },
  {
    title: "the value of an assignment",
    first: one(assign("x", lit("1"))),
    second: one(assign("x", lit("2"))),
  },
  {
    title: "the variable of an assignment",
    first: one(assign("x", lit("1"))),
    second: one(assign("y", lit("1"))),
  },
  {
    title: "the condition of a condition statement",
    first: one(cond(variable("a"))),
    second: one(cond(variable("b"))),
  },
  {
    title: "the branch of a condition statement taken when true",
    first: one(cond(variable("a"), seq(call("move")))),
    second: one(cond(variable("a"), seq(call("turn")))),
  },
  {
    title: "the branch of a condition statement taken when false",
    first: one(cond(variable("a"), seq(), seq(call("move")))),
    second: one(cond(variable("a"), seq(), seq(call("turn")))),
  },
  {
    title:
      "a condition statement without condition against one with a condition",
    first: one(cond(null, seq(call("move")))),
    second: one(cond(variable("a"), seq(call("move")))),
  },
  {
    title: "the argument of a function call statement",
    first: one(call("move", lit("1"))),
    second: one(call("move", lit("2"))),
  },
  {
    title: "an extra argument of a function call statement",
    first: one(call("move", lit("1"))),
    second: one(call("move", lit("1"), lit("2"))),
  },
  {
    title: "the body of a function declaration",
    first: [
      actor([listener(flag, seq(call("x")))], [fn("f", [], seq(call("move")))]),
    ],
    second: [
      actor([listener(flag, seq(call("x")))], [fn("f", [], seq(call("turn")))]),
    ],
  },
  {
    title: "a decorator of a function declaration",
    first: [actor([listener(flag, seq(call("x")))], [fn("f", [], seq())])],
    second: [
      actor(
        [listener(flag, seq(call("x")))],
        [fn("f", [], seq(), [variable("deco")])],
      ),
    ],
  },
  {
    title:
      "the condition of a loop without condition against one with a condition",
    first: one(loop(null, seq(call("move")))),
    second: one(loop(variable("a"), seq(call("move")))),
  },
  {
    title: "the body of a loop",
    first: one(loop(variable("a"), seq(call("move")))),
    second: one(loop(variable("a"), seq(call("turn")))),
  },
  {
    title: "an extra statement of a sequence",
    first: one(seq(call("a"), call("b"))),
    second: one(seq(call("a"), call("b"), call("c"))),
  },
  {
    title: "the order of the statements of a sequence",
    first: one(seq(call("a"), call("b"), call("c"))),
    second: one(seq(call("c"), call("b"), call("a"))),
  },
  {
    title: "the value of a variable declaration",
    first: one(decl("x", lit("1"))),
    second: one(decl("x", lit("2"))),
  },
  {
    title: "the assigned expressions of a multiple assignment",
    first: one(multi([variable("a"), variable("b")], [lit("1"), lit("2")])),
    second: one(multi([variable("a"), variable("c")], [lit("1"), lit("2")])),
  },
  {
    title: "the values of a multiple assignment",
    first: one(multi([variable("a"), variable("b")], [lit("1"), lit("2")])),
    second: one(multi([variable("a"), variable("b")], [lit("1"), lit("3")])),
  },
  {
    title: "the expression of an expression as statement",
    first: one(exprStmt(lit("1"))),
    second: one(exprStmt(lit("2"))),
  },
  {
    title: "a base class of a class declaration",
    first: one(cls("A", [variable("Base")])),
    second: one(cls("A", [variable("Other")])),
  },
  {
    title: "a decorator of a class declaration",
    first: one(cls("A", [], seq())),
    second: one(cls("A", [], seq(), [variable("deco")])),
  },
  {
    title: "the body of a class declaration",
    first: one(cls("A", [], seq(call("move")))),
    second: one(cls("A", [], seq(call("turn")))),
  },
  {
    title: "the argument of an expression function call",
    first: inCall(callExpr("abs", lit("1"))),
    second: inCall(callExpr("abs", lit("2"))),
  },
  {
    title: "an operand of an operator",
    first: inCall(op("+", lit("1"), lit("2"))),
    second: inCall(op("+", lit("1"), lit("3"))),
  },
  {
    title: "the order of the operands of an operator",
    first: inCall(op("-", variable("a"), variable("b"))),
    second: inCall(op("-", variable("b"), variable("a"))),
  },
  {
    title: "an expression of an expression sequence",
    first: inCall(exprSeq(lit("1"), lit("2"))),
    second: inCall(exprSeq(lit("1"), lit("3"))),
  },
  {
    title: "the variable of an expression assignment",
    first: inCall(exprAssign("x", lit("1"))),
    second: inCall(exprAssign("y", lit("1"))),
  },
  {
    title: "the value of an expression assignment",
    first: inCall(exprAssign("x", lit("1"))),
    second: inCall(exprAssign("x", lit("2"))),
  },
  {
    title: "a decorator of a lambda",
    first: inCall(lambda(["a"], seq())),
    second: inCall(lambda(["a"], seq(), [variable("deco")])),
  },
  {
    title: "the body of a lambda",
    first: inCall(lambda(["a"], seq(call("move")))),
    second: inCall(lambda(["a"], seq(call("turn")))),
  },
];

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs: which parts of a node are compared", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const row of rows) {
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
        row.expected ?? "pair",
      );
    });
  }

  test("does not list programs as a pair which differ only in the value of a return statement (known quirk?)", async ({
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
      one(ret(lit("1"))),
      one(ret(lit("2"))),
      "no pair",
    );
  });

  test("does not list programs as a pair which differ only in a return statement with a value against one without (known quirk?)", async ({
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
      one(ret()),
      one(ret(variable("x"))),
      "no pair",
    );
  });

  test("lists programs as a pair when a break statement is added after the return statement", async ({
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
      one(ret(lit("1"))),
      one(ret(lit("1")), brk()),
      "pair",
    );
  });
});
