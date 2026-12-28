import { expect } from "@std/expect";
import { sortCompilerVersions } from "./getCompilerVersions.js";

Deno.test("sortCompilerVersions orders versions by semver descending with @next last", () => {
  const input = [
    { name: "typescript-5.9.3", version: "5.9.3" },
    { name: "typescript-next", version: "@next (6.0.0-dev)" },
    { name: "typescript-5.10.0", version: "5.10.0" },
    { name: "typescript-5.9.10", version: "5.9.10" },
    { name: "typescript-6.0.0", version: "6.0.0" },
  ];

  expect(sortCompilerVersions(input).map((v) => v.version)).toEqual([
    "6.0.0",
    "5.10.0",
    "5.9.10",
    "5.9.3",
    "@next (6.0.0-dev)",
  ]);
});

Deno.test("sortCompilerVersions does not mutate the input array", () => {
  const input = [
    { name: "typescript-5.8.0", version: "5.8.0" },
    { name: "typescript-5.9.0", version: "5.9.0" },
  ];
  const sorted = sortCompilerVersions(input);
  expect(input[0].version).toBe("5.8.0");
  expect(sorted[0].version).toBe("5.9.0");
});

Deno.test("sortCompilerVersions handles prereleases and mixed semver/non-semver deterministically", () => {
  const input = [
    { name: "a", version: "5.5.x" },
    { name: "b", version: "6.0.0-beta" },
    { name: "c", version: "5.10.0" },
    { name: "d", version: "6.0.0" },
    { name: "e", version: "5.9.3" },
    { name: "f", version: "@next (6.1.0-dev)" },
  ];

  expect(sortCompilerVersions(input).map((v) => v.version)).toEqual([
    "6.0.0",
    "6.0.0-beta",
    "5.10.0",
    "5.9.3",
    "5.5.x",
    "@next (6.1.0-dev)",
  ]);
});
