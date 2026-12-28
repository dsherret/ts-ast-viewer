import { expect } from "@std/expect";
import * as enumUtils from "../enumUtils.js";

enum MyEnum {
  Value1 = 1,
  Value2 = 2,
  SameValue = 1,
}

Deno.test("enumUtils#getValues", async (t) => {
  await t.step("should get all the values of an enum", () => {
    expect(enumUtils.getValues(MyEnum)).toEqual([1, 2, 1]);
  });
});

Deno.test("enumUtils#getNames", async (t) => {
  await t.step("should get all the values of an enum", () => {
    expect(enumUtils.getNames(MyEnum)).toEqual(["Value1", "Value2", "SameValue"]);
  });
});

Deno.test("enumUtils#getNamesForValues", async (t) => {
  await t.step("should get all the names and values of an enum", () => {
    expect(enumUtils.getNamesForValues(MyEnum)).toEqual([
      { value: 1, names: ["Value1", "SameValue"] },
      { value: 2, names: ["Value2"] },
    ]);
  });
});

Deno.test("enumUtils#getEnumMemberName", () => {
  expect(enumUtils.getEnumMemberName(MyEnum, 1)).toBe("Value1");
  expect(enumUtils.getEnumMemberName(MyEnum, 2)).toBe("Value2");
  expect(enumUtils.getEnumMemberName(MyEnum, 99)).toBeUndefined();
  expect(enumUtils.getEnumMemberName(undefined, 1)).toBeUndefined();
});

Deno.test("enumUtils#getEnumFlagLines", async (t) => {
  enum FlagEnum {
    None = 0,
    First = 1 << 0,
    Second = 1 << 1,
    HighBit = 1 << 31,
    Combined = First | Second,
  }

  await t.step("returns null for nullish enum or zero value", () => {
    expect(enumUtils.getEnumFlagLines(undefined, 1)).toBeNull();
    expect(enumUtils.getEnumFlagLines(FlagEnum, 0)).toBeNull();
  });

  await t.step("formats bit 31 (signed negative 32-bit int) as 2 ^ 31", () => {
    expect(enumUtils.getEnumFlagLines(FlagEnum, FlagEnum.HighBit)).toEqual([
      "HighBit (2 ^ 31)",
    ]);
  });

  await t.step("puts single-bit flags before composite flags", () => {
    expect(enumUtils.getEnumFlagLines(FlagEnum, FlagEnum.First | FlagEnum.Second)).toEqual([
      "First (2 ^ 0)",
      "Second (2 ^ 1)",
      "Combined",
    ]);
  });
});
