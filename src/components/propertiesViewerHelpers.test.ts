import { expect } from "@std/expect";
import type { CompilerApi } from "../compiler/index.js";
import { getOrReturnError, isCommentRange, isFlowNode, isTypeMapper } from "./propertiesViewerHelpers.js";

Deno.test("getOrReturnError formats Error messages and non-Error values", () => {
  expect(getOrReturnError(() => 42)).toBe(42);
  expect(getOrReturnError(() => {
    throw new Error("boom");
  })).toBe("boom");
  expect(getOrReturnError(() => {
    throw new Error();
  })).toBe("Error");
  expect(getOrReturnError(() => {
    throw "plain";
  })).toBe("plain");
});

Deno.test("isCommentRange matches only comment trivia ranges, not nodes or arbitrary ranges", () => {
  const api = {
    SyntaxKind: {
      SingleLineCommentTrivia: 2,
      MultiLineCommentTrivia: 3,
      Identifier: 80,
    },
  } as unknown as CompilerApi;

  expect(isCommentRange(api, { pos: 0, end: 5, kind: 2, hasTrailingNewLine: true })).toBe(true);
  expect(isCommentRange(api, { pos: 0, end: 5, kind: 3 })).toBe(true);
  expect(isCommentRange(api, { pos: 0, end: 5, kind: 80 })).toBe(false);
  expect(isCommentRange(api, { pos: 0, end: 5, kind: 2, flags: 0 })).toBe(false);
  expect(isCommentRange(api, null)).toBe(false);
});

Deno.test("isTypeMapper matches all TypeScript TypeMapper shapes and rejects non-mappers", () => {
  // Simple, Array/Deferred, Function, Composite/Merged
  expect(isTypeMapper({ kind: 0, source: {}, target: {} })).toBe(true);
  expect(isTypeMapper({ kind: 1, sources: [], targets: [] })).toBe(true);
  expect(isTypeMapper({ kind: 3, func: () => ({}) })).toBe(true);
  expect(isTypeMapper({ kind: 4, mapper1: {}, mapper2: {} })).toBe(true);

  // unrelated objects with numeric kind (ex. CommentRange, TypePredicate, or object holding a mapper)
  expect(isTypeMapper({ kind: 2, pos: 0, end: 5 })).toBe(false);
  expect(isTypeMapper({ kind: 0, parameterName: "x", parameterIndex: 0 })).toBe(false);
  expect(isTypeMapper({ kind: 1, mapper: {} })).toBe(false);
});

Deno.test("isFlowNode recognizes FlowStart with or without antecedent and rejects AST/Type/Symbol", () => {
  expect(isFlowNode({ flags: 2, id: 1, antecedent: undefined })).toBe(true);
  expect(isFlowNode({ flags: 2, id: 1 })).toBe(true);
  expect(isFlowNode({ flags: 16, antecedents: [] })).toBe(true);

  expect(isFlowNode({ kind: 80, flags: 0, id: 1 })).toBe(false);
  expect(isFlowNode({ flags: 4, id: 1, getBaseTypes: () => [] })).toBe(false);
  expect(isFlowNode({ flags: 2, id: 1, getDeclarations: () => [] })).toBe(false);
  expect(isFlowNode(null)).toBe(false);
});
