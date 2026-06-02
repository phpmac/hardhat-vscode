import { Node } from "@common/types";

// 从整个分析树按名字递归搜索所有同名节点
// 优先按 getName 匹配, 也支持按 getAliasName 匹配
// orphanNodes 单独遍历, 因为它们不在 rootNode.children 上
export function searchReferencesByName(
  name: string,
  rootNode: Node,
  orphanNodes: Node[]
): Node[] {
  const results: Node[] = [];
  const visited = new Set<Node>();

  function walk(node: Node): void {
    if (visited.has(node)) return;
    visited.add(node);

    if (node.getName() === name || node.getAliasName() === name) {
      results.push(node);
    }

    for (const child of node.children) {
      walk(child);
    }
  }

  walk(rootNode);

  // 也搜索 orphanNodes (孤儿节点不挂在 tree 上, 必须单独遍历)
  for (const orphan of orphanNodes) {
    if (orphan.getName() === name || orphan.getAliasName() === name) {
      results.push(orphan);
    }
  }

  return results;
}
