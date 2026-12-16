import { AstNodeType } from "src/ast/types/general-ast";
import {
  StatementNode,
  StatementNodeType,
} from "src/ast/types/general-ast/ast-nodes";
import { ExpressionNodeType } from "src/ast/types/general-ast/ast-nodes/expression-node";
import { isArbitraryNoOpBlock } from "src/ast/types/input/scratch/blocks/extensions/arbitrary-no-op-block";
import { convertScratchToGeneralAst } from "../";
import { createScratchCodeInput, createScratchCodeOutput } from "./helpers";

const block = (
  opcode: string,
  inputs: Record<string, unknown> = {},
  fields: Record<string, unknown> = {},
): Parameters<typeof createScratchCodeInput>[0][number] => ({
  opcode,
  inputs: inputs as never,
  fields: fields as never,
  shadow: false,
  topLevel: false,
});

const moveSteps = block("motion_movesteps", { STEPS: [1, [4, "10"]] });

const moveStepsStatement: StatementNode = {
  nodeType: AstNodeType.statement,
  statementType: StatementNodeType.functionCall,
  name: "motion_movesteps",
  arguments: [
    {
      nodeType: AstNodeType.expression,
      expressionType: ExpressionNodeType.literal,
      type: "number",
      value: "10",
    },
  ],
};

/** A `repeat 3` around one block, followed by nothing. */
const repeatAround = (
  inner: ReturnType<typeof block>,
): ReturnType<typeof createScratchCodeInput> =>
  createScratchCodeInput(
    [
      block("control_repeat", {
        TIMES: [1, [6, "3"]],
        SUBSTACK: [2, "inner"],
      }),
    ],
    [{ ...inner, id: "inner", parent: "0", next: null }],
  );

describe("Scratch AST converter: pen blocks", () => {
  it.each([
    "pen_clear",
    "pen_stamp",
    "pen_penUp",
    "pen_setPenColorToColor",
    "pen_changePenColorParamBy",
    "pen_changePenSizeBy",
    "pen_setPenSizeTo",
  ])("drops %s and keeps the block after it", (opcode) => {
    const ast = convertScratchToGeneralAst(
      createScratchCodeInput([block(opcode), moveSteps]),
    );

    expect(ast).toEqual(createScratchCodeOutput([moveStepsStatement]));
  });

  it("leaves an empty sequence for a script of pen blocks only", () => {
    const ast = convertScratchToGeneralAst(
      createScratchCodeInput([block("pen_penDown"), block("pen_penUp")]),
    );

    expect(ast).toEqual(createScratchCodeOutput([]));
  });

  it("drops a pen block inside a loop body", () => {
    const withPen = convertScratchToGeneralAst(
      repeatAround(block("pen_stamp")),
    );
    const emptyLoop = convertScratchToGeneralAst(
      createScratchCodeInput([
        block("control_repeat", { TIMES: [1, [6, "3"]] }),
      ]),
    );

    // the loop itself is there, so the comparison is not between two empty trees
    expect(emptyLoop).toMatchObject([
      { eventListeners: [{ action: { statements: [expect.anything()] } }] },
    ]);
    expect(withPen).toEqual(emptyLoop);
  });

  it("drops the reporter plugged into a pen block together with the block", () => {
    const ast = convertScratchToGeneralAst(
      createScratchCodeInput(
        [block("pen_setPenSizeTo", { SIZE: [3, "x", [4, "1"]] }), moveSteps],
        [{ ...block("motion_xposition"), id: "x", parent: "0", next: null }],
      ),
    );

    expect(ast).toEqual(createScratchCodeOutput([moveStepsStatement]));
  });

  it("does not treat a block of an extension with a similar name as ignored", () => {
    expect(isArbitraryNoOpBlock(block("penguin_walk") as never)).toBe(false);
  });

  // Expected to fail, decision open: a block of an extension the analysis does
  // not know makes the whole conversion throw. Assumes it should not.
  it.failing("does not fail on a block of an unsupported extension", () => {
    expect(() =>
      convertScratchToGeneralAst(
        createScratchCodeInput([block("music_restForBeats"), moveSteps]),
      ),
    ).not.toThrow();
  });
});
