import { expect } from "@std/expect";
import { getDisplayName, getUntitledFileName, toFilePath } from "./filePathHelpers.js";

Deno.test("toFilePath normalizes valid names and appends .ts based on the basename", () => {
  expect(toFilePath("foo")).toBe("/foo.ts");
  expect(toFilePath(" /foo.tsx ")).toBe("/foo.tsx");
  expect(toFilePath("dir.v1/helper")).toBe("/dir.v1/helper.ts");
  expect(toFilePath("dir.v1/helper.js")).toBe("/dir.v1/helper.js");
});

Deno.test("toFilePath rejects blank names, trailing slashes, empty/dot segments, and invalid dot basenames", () => {
  expect(toFilePath("")).toBeUndefined();
  expect(toFilePath("   ")).toBeUndefined();
  expect(toFilePath("/")).toBeUndefined();
  expect(toFilePath("dir/")).toBeUndefined();
  expect(toFilePath("//foo")).toBeUndefined();
  expect(toFilePath("a//b")).toBeUndefined();
  expect(toFilePath(".")).toBeUndefined();
  expect(toFilePath("..")).toBeUndefined();
  expect(toFilePath("./foo")).toBeUndefined();
  expect(toFilePath("../foo")).toBeUndefined();
  expect(toFilePath("a/../b")).toBeUndefined();
  expect(toFilePath("dir/..")).toBeUndefined();
  expect(toFilePath(".ts")).toBeUndefined();
  expect(toFilePath("foo.")).toBeUndefined();
});

Deno.test("getUntitledFileName picks the first unused untitled filename", () => {
  expect(getUntitledFileName({ "/main.ts": "" })).toBe("/untitled.ts");
  expect(getUntitledFileName({ "/untitled.ts": "", "/untitled2.ts": "" })).toBe("/untitled3.ts");
});

Deno.test("getDisplayName strips only a single leading slash", () => {
  expect(getDisplayName("/main.ts")).toBe("main.ts");
  expect(getDisplayName("/dir/main.ts")).toBe("dir/main.ts");
});
