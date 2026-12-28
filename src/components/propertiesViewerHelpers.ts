import type { CommentRange, CompilerApi, FlowNode, Node, Signature, Symbol, Type } from "../compiler/index.js";

export function getOrReturnError<T>(getFunc: () => T): T | string {
  try {
    return getFunc();
  } catch (err) {
    return err instanceof Error ? (err.message || String(err)) : String(err);
  }
}

export function isMap(value: any): value is ReadonlyMap<string, unknown> {
  return value != null && typeof value === "object" &&
    typeof value.keys === "function" &&
    typeof value.values === "function";
}

export function isTsNode(value: any): value is Node {
  return value != null && typeof value === "object" &&
    typeof (value as Node).kind === "number" &&
    typeof (value as Node).flags === "number";
}

export function isTsType(value: any): value is Type {
  return value != null && typeof value === "object" && (value as Type).getBaseTypes != null;
}

export function isTsSymbol(value: any): value is Symbol {
  return value != null && typeof value === "object" && (value as Symbol).getDeclarations != null;
}

export function isTsSignature(value: any): value is Signature {
  if (value == null || typeof value !== "object" || value.declaration == null) {
    return false;
  }
  return isTsNode(value.declaration);
}

export function isCommentRange(api: CompilerApi, value: any): value is CommentRange {
  return value != null && typeof value === "object" &&
    typeof value.pos === "number" &&
    typeof value.end === "number" &&
    (value.kind === api.SyntaxKind.SingleLineCommentTrivia ||
      value.kind === api.SyntaxKind.MultiLineCommentTrivia) &&
    !isTsNode(value);
}

export function isTypeMapper(value: any): boolean {
  return value != null && typeof value === "object" &&
    typeof value.kind === "number" &&
    (("source" in value && "target" in value) ||
      ("sources" in value && "targets" in value) ||
      ("mapper1" in value && "mapper2" in value) ||
      typeof value.func === "function");
}

export function isFlowNode(value: any): value is FlowNode {
  if (value == null || typeof value !== "object") {
    return false;
  }
  if ("antecedent" in value || "antecedents" in value) {
    return true;
  }
  return typeof value.flags === "number" && typeof value.id === "number" &&
    !isTsNode(value) && !isTsType(value) && !isTsSymbol(value);
}
