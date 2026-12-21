import { StatementNode } from "src/ast/types/general-ast/ast-nodes";
import { match, P } from "ts-pattern";
import {
  ChangePenColorParamByBlock,
  ChangePenHueByBlock,
  ChangePenShadeByBlock,
  ChangePenSizeByBlock,
  ClearBlock,
  ColorParamMenuBlock,
  isChangePenColorParamByBlock,
  isChangePenHueByBlock,
  isChangePenShadeByBlock,
  isChangePenSizeByBlock,
  isClearBlock,
  isColorParamMenuBlock,
  isPenDownBlock,
  isPenUpBlock,
  isSetPenColorParamToBlock,
  isSetPenColorToColorBlock,
  isSetPenHueToNumberBlock,
  isSetPenShadeToNumberBlock,
  isSetPenSizeToBlock,
  isStampBlock,
  PenDownBlock,
  PenExpressionBlock,
  PenStatementBlock,
  PenUpBlock,
  SetPenColorParamToBlock,
  SetPenColorToColorBlock,
  SetPenHueToNumberBlock,
  SetPenShadeToNumberBlock,
  SetPenSizeToBlock,
  StampBlock,
} from "src/ast/types/input/scratch/blocks/pen";
import { ExpressionNode } from "src/ast/types/general-ast/ast-nodes/expression-node";
import { NonHatBlock, TreeNode } from "./types";
import { createFunctionCallBlock, createLiteralNode } from "./helpers";

type PenCodeTreeNode = PenStatementBlock & TreeNode;
type PenExpressionTreeNode = PenExpressionBlock & TreeNode;

export const isPenStatementBlock = (
  block: NonHatBlock,
): block is PenStatementBlock & NonHatBlock =>
  isChangePenColorParamByBlock(block) ||
  isChangePenHueByBlock(block) ||
  isChangePenShadeByBlock(block) ||
  isChangePenSizeByBlock(block) ||
  isClearBlock(block) ||
  isPenDownBlock(block) ||
  isPenUpBlock(block) ||
  isSetPenColorParamToBlock(block) ||
  isSetPenColorToColorBlock(block) ||
  isSetPenHueToNumberBlock(block) ||
  isSetPenShadeToNumberBlock(block) ||
  isSetPenSizeToBlock(block) ||
  isStampBlock(block);

export const isPenExpressionBlock = (
  block: NonHatBlock,
): block is PenExpressionTreeNode => isColorParamMenuBlock(block);

export const convertPenBlockTreeToStatement = (
  penBlock: PenCodeTreeNode,
): StatementNode[] =>
  match(penBlock)
    .returnType<StatementNode[]>()
    .with(
      P.when(isChangePenColorParamByBlock),
      P.when(isChangePenHueByBlock),
      P.when(isChangePenShadeByBlock),
      P.when(isChangePenSizeByBlock),
      P.when(isClearBlock),
      P.when(isPenDownBlock),
      P.when(isPenUpBlock),
      P.when(isSetPenColorParamToBlock),
      P.when(isSetPenColorToColorBlock),
      P.when(isSetPenHueToNumberBlock),
      P.when(isSetPenShadeToNumberBlock),
      P.when(isSetPenSizeToBlock),
      P.when(isStampBlock),
      (
        block: (
          | ChangePenColorParamByBlock
          | ChangePenHueByBlock
          | ChangePenShadeByBlock
          | ChangePenSizeByBlock
          | ClearBlock
          | PenDownBlock
          | PenUpBlock
          | SetPenColorParamToBlock
          | SetPenColorToColorBlock
          | SetPenHueToNumberBlock
          | SetPenShadeToNumberBlock
          | SetPenSizeToBlock
          | StampBlock
        ) &
          PenCodeTreeNode,
      ) => [createFunctionCallBlock(block)],
    )
    .exhaustive();

export const convertPenBlockTreeToExpression = (
  penBlock: PenExpressionTreeNode,
): ExpressionNode =>
  match(penBlock)
    .returnType<ExpressionNode>()
    .with(
      P.when(isColorParamMenuBlock),
      (block: ColorParamMenuBlock & PenExpressionTreeNode) =>
        createLiteralNode("string", block.fields.colorParam[0] ?? ""),
    )
    .exhaustive();
