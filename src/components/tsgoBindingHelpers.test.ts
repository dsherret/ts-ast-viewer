import { expect } from "@std/expect";
import type { CompilerApi } from "../compiler/index.js";
import { callMethod, getSymbolCollectionSpecs, getTypeCollectionSpecs } from "./tsgoBindingHelpers.js";

Deno.test("getTypeCollectionSpecs binds `this` when calling Type instance methods", () => {
  const type = new FakeType();
  const checker = new FakeChecker(type);
  const api = { SignatureKind: { Call: 0, Construct: 1 } } as unknown as CompilerApi;

  const specs = getTypeCollectionSpecs(api, checker, type);
  const byLabel = new Map(specs.map((spec) => [spec.label, spec.load()]));

  expect(byLabel.get("symbol")).toBe("sym");
  expect(byLabel.get("aliasSymbol")).toBe("aliasSym");
  expect(byLabel.get("target")).toBe("targetType");
  expect(byLabel.get("baseTypes")).toEqual(["base"]);
  expect(byLabel.get("types")).toEqual(["memberType"]);
  expect(byLabel.get("typeParameters")).toEqual(["T"]);
  expect(byLabel.get("apparentType")).toBe("apparent");
  expect(byLabel.get("properties")).toEqual(["prop"]);
  expect(byLabel.get("typeArguments")).toEqual(["arg"]);
  expect(byLabel.get("callSignatures")).toEqual(["sig:0"]);
  expect(byLabel.get("constructSignatures")).toEqual(["sig:1"]);
  expect(byLabel.get("indexInfos")).toEqual(["indexInfo"]);
});

Deno.test("getSymbolCollectionSpecs binds `this` when calling Symbol instance methods", () => {
  const symbol = new FakeSymbol();
  const checker = new FakeChecker(undefined, symbol);

  const specs = getSymbolCollectionSpecs(checker, symbol);
  const byLabel = new Map(specs.map((spec) => [spec.label, spec.load()]));

  expect(byLabel.get("type")).toBe("symbolType");
  expect(byLabel.get("parent")).toBe("parentSym");
  expect(byLabel.get("members")).toEqual(new Map([["m", "member"]]));
  expect(byLabel.get("exports")).toEqual(new Map([["e", "export"]]));
});

Deno.test("callMethod returns undefined for missing, non-function, or throwing methods and forwards args", () => {
  expect(callMethod(undefined, "missing")).toBeUndefined();
  expect(callMethod(null, "missing")).toBeUndefined();
  expect(callMethod({ notFn: 42 }, "notFn")).toBeUndefined();
  expect(callMethod({
    boom() {
      throw new Error("fail");
    },
  }, "boom")).toBeUndefined();
  expect(callMethod(
    {
      prefix: "x",
      join(a: string, b: number) {
        return `${this.prefix}:${a}:${b}`;
      },
    },
    "join",
    "y",
    2,
  )).toBe("x:y:2");
});

Deno.test("getTypeCollectionSpecs skips signature queries when SignatureKind is absent", () => {
  const type = new FakeType();
  const checker = new FakeChecker(type);
  const api = {} as unknown as CompilerApi;

  const specs = getTypeCollectionSpecs(api, checker, type);
  const byLabel = new Map(specs.map((spec) => [spec.label, spec.load()]));

  expect(byLabel.get("callSignatures")).toBeUndefined();
  expect(byLabel.get("constructSignatures")).toBeUndefined();
});

class FakeType {
  private readonly marker = "ok";

  getSymbol() {
    this.assertBound();
    return "sym";
  }

  getAliasSymbol() {
    this.assertBound();
    return "aliasSym";
  }

  getTarget() {
    this.assertBound();
    return "targetType";
  }

  getBaseTypes() {
    this.assertBound();
    return ["base"];
  }

  getTypes() {
    this.assertBound();
    return ["memberType"];
  }

  getTypeParameters() {
    this.assertBound();
    return ["T"];
  }

  private assertBound() {
    if (this.marker !== "ok") {
      throw new Error("this not bound");
    }
  }
}

class FakeSymbol {
  private readonly marker = "ok";

  getParent() {
    this.assertBound();
    return "parentSym";
  }

  getMembers() {
    this.assertBound();
    return new Map([["m", "member"]]);
  }

  getExports() {
    this.assertBound();
    return new Map([["e", "export"]]);
  }

  private assertBound() {
    if (this.marker !== "ok") {
      throw new Error("this not bound");
    }
  }
}

class FakeChecker {
  private readonly marker = "ok";

  constructor(private readonly expectedType?: FakeType, private readonly expectedSymbol?: FakeSymbol) {}

  getApparentType(type: unknown) {
    this.assertBound();
    expect(type).toBe(this.expectedType);
    return "apparent";
  }

  getPropertiesOfType(type: unknown) {
    this.assertBound();
    expect(type).toBe(this.expectedType);
    return ["prop"];
  }

  getTypeArguments(type: unknown) {
    this.assertBound();
    expect(type).toBe(this.expectedType);
    return ["arg"];
  }

  getSignaturesOfType(type: unknown, kind: number) {
    this.assertBound();
    expect(type).toBe(this.expectedType);
    return [`sig:${kind}`];
  }

  getIndexInfosOfType(type: unknown) {
    this.assertBound();
    expect(type).toBe(this.expectedType);
    return ["indexInfo"];
  }

  getTypeOfSymbol(symbol: unknown) {
    this.assertBound();
    expect(symbol).toBe(this.expectedSymbol);
    return "symbolType";
  }

  private assertBound() {
    if (this.marker !== "ok") {
      throw new Error("this not bound");
    }
  }
}
