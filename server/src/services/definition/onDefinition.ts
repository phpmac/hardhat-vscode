import {
  ISolFileEntry,
  VSCodePosition,
  Node,
  Location,
  VSCodeLocation,
  definitionNodeTypes,
  Overwrite,
} from "@common/types";
import { getParserPositionFromVSCodePosition, getRange } from "@common/utils";
import { onCommand } from "@utils/onCommand";
import { searchReferencesByName } from "@utils/searchReferencesByName";
import { DefinitionParams } from "vscode-languageserver/node";
import { ServerState } from "../../types";
import { toUri } from "../../utils";

export const onDefinition = (serverState: ServerState) => {
  return (params: DefinitionParams) => {
    try {
      return onCommand(
        serverState,
        "onDefinition",
        params.textDocument.uri,
        (documentAnalyzer) =>
          findDefinition(documentAnalyzer, params.position)
      );
    } catch (err) {
      serverState.logger.error(err);
      return undefined;
    }
  };
};

function findDefinition(
  documentAnalyzer: ISolFileEntry,
  position: VSCodePosition
): VSCodeLocation | undefined {
  const definitionNode = documentAnalyzer.searcher.findDefinitionNodeByPosition(
    documentAnalyzer.uri,
    getParserPositionFromVSCodePosition(position),
    documentAnalyzer.analyzerTree.tree
  );

  let resolvedNode: Node | undefined = definitionNode;

  // fallback: usedef 不完整时, findDefinitionNodeByPosition 返回 undefined
  // 此时直接从源码文本中按光标位置切出标识符, 避免 AST 深层节点
  // (如 TypeIdentifier) 的 getName() 把父级类型名 (如 "PaymentMethod")
  // 误当成用户点击的标识符, 导致跳到无关定义
  if (resolvedNode === undefined) {
    const identifierName = getIdentifierAtCursor(documentAnalyzer, position);
    if (identifierName !== undefined) {
      const candidates = searchReferencesByName(
        identifierName,
        documentAnalyzer.analyzerTree.tree,
        documentAnalyzer.orphanNodes
      ).filter(isDefinitionNode);
      if (candidates.length > 0) {
        // 同文件优先: 跨文件同名节点 (如 overloaded 函数) 时,
        // 用户大概率期望跳到当前文件的定义
        const sameFile = candidates.find(
          (n) => n.uri === documentAnalyzer.uri
        );
        resolvedNode = sameFile ?? candidates[0];
      }
    }
  }

  if (resolvedNode === undefined) {
    return undefined;
  }

  const location = resolveLocationFrom(resolvedNode);
  if (location === undefined) {
    return undefined;
  }

  return {
    uri: toUri(resolvedNode.uri),
    range: getRange(location),
  };
}

// 从源码文本中按光标位置切出标识符文本
// 不依赖 AST 节点 getName() 是因为最深层节点可能是类型名
// (如 PaymentMethod) 而非用户实际点击的字段名
function getIdentifierAtCursor(
  documentAnalyzer: ISolFileEntry,
  position: VSCodePosition
): string | undefined {
  const text = documentAnalyzer.text;
  if (text === undefined) {
    return undefined;
  }
  const lines = text.split("\n");
  const line = lines[position.line];
  if (line === undefined) {
    return undefined;
  }
  // 标识符字符: 字母/数字/下划线/$, Solidity 也支持中文等 unicode 标识符
  const isIdentChar = (ch: string | undefined): boolean => {
    if (ch === undefined) {
      return false;
    }
    return /[A-Za-z0-9_$]/.test(ch);
  };
  let start = position.character;
  let end = position.character;
  while (start > 0 && isIdentChar(line[start - 1])) {
    start--;
  }
  while (end < line.length && isIdentChar(line[end])) {
    end++;
  }
  if (start === end) {
    return undefined;
  }
  return line.slice(start, end);
}

function isDefinitionNode(node: Node): boolean {
  return definitionNodeTypes.includes(node.type);
}

function resolveLocationFrom(definitionNode: Node): Location | undefined {
  if (definitionNode.type === "ImportDirective") {
    return definitionNode.astNode.loc;
  }

  if (
    (definitionNode as Overwrite<Node, { nameLoc?: Location }>).nameLoc !==
    undefined
  ) {
    return (definitionNode as Overwrite<Node, { nameLoc: Location }>)
      .nameLoc;
  }

  return definitionNode.astNode.loc;
}
