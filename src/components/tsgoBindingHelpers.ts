import type { CompilerApi } from "../compiler/index.js";

export type BindingCollectionKind = "type" | "symbol" | "signature" | "indexInfo";

export interface BindingCollectionSpec {
  label: string;
  kind: BindingCollectionKind;
  // deno-lint-ignore no-explicit-any
  load: () => any;
}

/** Collection specs for a tsgo Type handle (evaluated lazily when the node expands). */
// deno-lint-ignore no-explicit-any
export function getTypeCollectionSpecs(api: CompilerApi, checker: any, type: any): BindingCollectionSpec[] {
  const signatureKind = (api as any).SignatureKind;
  return [
    { label: "symbol", kind: "symbol", load: () => callMethod(type, "getSymbol") },
    { label: "aliasSymbol", kind: "symbol", load: () => callMethod(type, "getAliasSymbol") },
    { label: "target", kind: "type", load: () => callMethod(type, "getTarget") },
    { label: "apparentType", kind: "type", load: () => callMethod(checker, "getApparentType", type) },
    { label: "properties", kind: "symbol", load: () => callMethod(checker, "getPropertiesOfType", type) },
    { label: "typeArguments", kind: "type", load: () => callMethod(checker, "getTypeArguments", type) },
    { label: "baseTypes", kind: "type", load: () => callMethod(type, "getBaseTypes") },
    { label: "types", kind: "type", load: () => callMethod(type, "getTypes") },
    { label: "typeParameters", kind: "type", load: () => callMethod(type, "getTypeParameters") },
    {
      label: "callSignatures",
      kind: "signature",
      load: () => callMethod(checker, "getSignaturesOfType", type, signatureKind?.Call),
    },
    {
      label: "constructSignatures",
      kind: "signature",
      load: () => callMethod(checker, "getSignaturesOfType", type, signatureKind?.Construct),
    },
    { label: "indexInfos", kind: "indexInfo", load: () => callMethod(checker, "getIndexInfosOfType", type) },
  ];
}

/** Collection specs for a tsgo Symbol handle (evaluated lazily when the node expands). */
// deno-lint-ignore no-explicit-any
export function getSymbolCollectionSpecs(checker: any, symbol: any): BindingCollectionSpec[] {
  return [
    { label: "type", kind: "type", load: () => callMethod(checker, "getTypeOfSymbol", symbol) },
    { label: "parent", kind: "symbol", load: () => callMethod(symbol, "getParent") },
    { label: "members", kind: "symbol", load: () => callMethod(symbol, "getMembers") },
    { label: "exports", kind: "symbol", load: () => callMethod(symbol, "getExports") },
  ];
}

/** Call an optional method on `target`, binding `this` to `target` and tolerating a throw. */
// deno-lint-ignore no-explicit-any
export function callMethod(target: any, methodName: string, ...args: any[]): any {
  const fn = target?.[methodName];
  if (typeof fn !== "function") {
    return undefined;
  }
  try {
    return fn.apply(target, args);
  } catch {
    return undefined;
  }
}
