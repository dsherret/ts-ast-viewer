import type { TreeMode } from "../types/index.js";
import type { CompilerApi, Node, SourceFile } from "./CompilerApi.js";
import { getChildrenFunction } from "./getChildrenFunction.js";
import { getStartSafe } from "./getStartSafe.js";

export function getDescendantAtRange(
  mode: TreeMode,
  sourceFile: SourceFile,
  range: [number, number],
  compilerApi: CompilerApi,
) {
  const getChildren = getChildrenFunction(mode, sourceFile);
  const syntaxKinds = compilerApi.SyntaxKind;

  let bestMatch: { node: Node; start: number } = { node: sourceFile, start: sourceFile.getStart(sourceFile) };
  searchDescendants(sourceFile);
  return bestMatch.node;

  function searchDescendants(node: Node) {
    const children = getChildren(node);
    for (const child of children) {
      if (child.kind !== syntaxKinds.SyntaxList) {
        if (isBeforeRange(child.end)) {
          continue;
        }

        const childStart = getStartSafe(child, sourceFile);

        if (isAfterRange(childStart)) {
          return;
        }

        // TypeScript 7.x names this enum member `EndOfFile` instead of `EndOfFileToken`
        const isEndOfFileToken = child.kind === (syntaxKinds.EndOfFileToken ?? (syntaxKinds as any).EndOfFile);
        const hasSameStart = bestMatch.start === childStart && range[0] === childStart;
        if (!isEndOfFileToken && !hasSameStart) {
          bestMatch = { node: child, start: childStart };
        }
      }

      searchDescendants(child);
    }
  }

  function isBeforeRange(pos: number) {
    return pos < range[0];
  }

  function isAfterRange(nodeEnd: number) {
    return nodeEnd >= range[0] && nodeEnd > range[1];
  }
}
