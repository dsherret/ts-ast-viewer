import { expect } from "@std/expect";
import type { CompilerApi, FlowFlags, FlowNode } from "../compiler/index.js";
import { escapeRecordLabel, getDotForFlowGraph, getFlagText, getGraphvizOnlineUrl } from "./flowNodeGraphHelpers.js";

Deno.test("escapeRecordLabel escapes all Graphviz record special characters", () => {
  expect(escapeRecordLabel("{ a: 1 } | <T>(x: T) => x > 0")).toBe(
    "\\{ a: 1 \\} \\| \\<T\\>(x: T) =\\> x \\> 0",
  );
  expect(escapeRecordLabel('"{a}"')).toBe('\\"\\{a\\}\\"');
});

Deno.test("getFlagText only inserts a newline when multiple flag entries match", () => {
  enum FakeFlowFlags {
    Unreachable = 1,
    Start = 2,
    Assignment = 16,
    Shared = 2048,
    Referenced = 4096,
  }
  const api = { FlowFlags: FakeFlowFlags } as unknown as CompilerApi;

  expect(getFlagText(api, (FakeFlowFlags.Start | FakeFlowFlags.Shared) as unknown as FlowFlags)).toBe("Start");
  expect(getFlagText(api, FakeFlowFlags.Unreachable as unknown as FlowFlags)).toBe("flags=Unreachable (2 ^ 0)");
  expect(getFlagText(api, (FakeFlowFlags.Unreachable | FakeFlowFlags.Assignment) as unknown as FlowFlags)).toBe(
    "flags=\\nUnreachable (2 ^ 0)\\nAssignment (2 ^ 4)",
  );
});

Deno.test("getGraphvizOnlineUrl percent-encodes hash and query characters", () => {
  const url = getGraphvizOnlineUrl('digraph { n0 [label="#priv & a?b"]; }');
  expect(url.startsWith("https://dreampuf.github.io/GraphvizOnline/#")).toBe(true);
  const fragment = url.slice("https://dreampuf.github.io/GraphvizOnline/#".length);
  expect(fragment).not.toContain("#");
  expect(fragment).not.toContain("?");
  expect(fragment).not.toContain("&");
  expect(decodeURIComponent(fragment)).toBe('digraph { n0 [label="#priv & a?b"]; }');
});

Deno.test("getDotForFlowGraph traverses cyclic flow graphs without infinite loops", () => {
  enum FakeFlowFlags {
    Start = 2,
    LoopLabel = 8,
    Shared = 2048,
    Referenced = 4096,
  }
  const api = { FlowFlags: FakeFlowFlags } as unknown as CompilerApi;
  const start: FlowNode = { flags: FakeFlowFlags.Start as unknown as FlowFlags, antecedents: [], getText: () => "" };
  const loop: FlowNode = {
    flags: FakeFlowFlags.LoopLabel as unknown as FlowFlags,
    antecedents: [start],
    node: { getText: () => "a < b | { c: 1 }" },
    getText: () => "",
  };
  loop.antecedents.push(loop);

  const dot = getDotForFlowGraph(api, loop, false);
  expect(dot).toContain("\\< b \\| \\{ c: 1 \\}");
  expect(dot).toContain("n0 -> n1");
  expect(dot).toContain("n0 -> n0");
});

Deno.test("getDotForFlowGraph handles TS 5.x antecedent shapes, darkMode, and missing FlowFlags", () => {
  const apiWithoutFlowFlags = {} as unknown as CompilerApi;
  const start = { flags: 2, antecedent: undefined, getText: () => "" } as unknown as FlowNode;
  const branch = { flags: 4, antecedent: [start], getText: () => "" } as unknown as FlowNode;
  const assign = { flags: 16, antecedent: branch, getText: () => "" } as unknown as FlowNode;

  const dot = getDotForFlowGraph(apiWithoutFlowFlags, assign, true);
  expect(dot).toContain('color="white" fontcolor="white"');
  expect(dot).toContain("flags=16");
  expect(dot).toContain("n0 -> n1");
  expect(dot).toContain("n1 -> n2");
});
