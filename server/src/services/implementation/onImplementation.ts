import { isFunctionDefinitionNode } from "@analyzer/utils/typeGuards";
import {
  ISolFileEntry,
  VSCodePosition,
  Location,
  Node,
  definitionNodeTypes,
  Overwrite,
  VSCodeLocation,
} from "@common/types";
import { getParserPositionFromVSCodePosition, getRange } from "@common/utils";
import { findReferencesFor } from "@utils/findReferencesFor";
import { onCommand } from "@utils/onCommand";
import { searchReferencesByName } from "@utils/searchReferencesByName";
import { ImplementationParams } from "vscode-languageserver/node";
import { ServerState } from "../../types";
import { toUri } from "../../utils";

export const onImplementation = (serverState: ServerState) => {
  return (params: ImplementationParams) => {
    try {
      return onCommand(
        serverState,
        "onImplementation",
        params.textDocument.uri,
        (documentAnalyzer) =>
          findImplementation(documentAnalyzer, params.position)
      );
    } catch (err) {
      serverState.logger.error(err);
      return [];
    }
  };
};

function findImplementation(
  documentAnalyzer: ISolFileEntry,
  position: VSCodePosition
): VSCodeLocation[] {
  const definitionNode = documentAnalyzer.searcher.findDefinitionNodeByPosition(
    documentAnalyzer.uri,
    getParserPositionFromVSCodePosition(position),
    documentAnalyzer.analyzerTree.tree
  );

  // 先用原逻辑从 children 收集
  let referenceNodes: Node[] = findReferencesFor(definitionNode);

  // fallback: children 不完整时, 从整个 analyzerTree 按名字搜索
  if (referenceNodes.length === 0 && definitionNode !== undefined) {
    const nodeName = definitionNode.getName();
    if (nodeName !== undefined) {
      referenceNodes = searchReferencesByName(
        nodeName,
        documentAnalyzer.analyzerTree.tree,
        documentAnalyzer.orphanNodes
      );
    }
  }

  const implementationNodes: Node[] = referenceNodes
    .filter(isDefinitionNode)
    .filter(isNotAbstractFunction);

  return implementationNodes
    .filter(
      (implNode): implNode is Overwrite<Node, { nameLoc: Location }> =>
        implNode.nameLoc !== undefined
    )
    .map((refNode) => ({
      uri: toUri(refNode.uri),
      range: getRange(refNode.nameLoc),
    }));
}

function isDefinitionNode(node: Node): boolean {
  return definitionNodeTypes.includes(node.type);
}

function isNotAbstractFunction(node: Node): boolean {
  return !(isFunctionDefinitionNode(node) && node.astNode.body === null);
}
