import { expect } from "@std/expect";
import type { CompilerApi } from "../compiler/index.js";
import { ApiLoadingState, type StoreState, Theme, TreeMode } from "../types/index.js";
import { appReducer } from "./index.js";

function createBaseState(): StoreState & { editorTheme: "light" | "dark" } {
  return {
    apiLoadingState: ApiLoadingState.Loaded,
    currentFile: "/main.ts",
    files: { "/main.ts": "const x = 1;", "/other.ts": "export const y = 2;" },
    options: {
      compilerPackageName: "typescript",
      treeMode: TreeMode.forEachChild,
      scriptTarget: 0,
      bindingEnabled: false,
      showFactoryCode: false,
      showInternals: false,
      theme: Theme.Dark,
    },
    compiler: undefined,
    editorTheme: "dark",
  };
}

Deno.test("appReducer uses converted scriptTarget when refreshing source file across compiler APIs", () => {
  // deno-fmt-ignore
  enum ScriptTargetFrom { ES5, Latest }
  // deno-fmt-ignore
  enum ScriptTargetTo { Latest, ES5 }

  let observedTarget: number | undefined;
  const apiFrom = { ScriptTarget: ScriptTargetFrom } as unknown as CompilerApi;
  const apiTo = {
    ScriptTarget: ScriptTargetTo,
    createSourceFile(name: string, _code: string, target: number) {
      observedTarget = target;
      return { fileName: name };
    },
  } as unknown as CompilerApi;

  const state = createBaseState();
  state.options.scriptTarget = ScriptTargetFrom.ES5 as never;
  state.compiler = {
    packageName: "typescript",
    api: apiFrom,
    sourceFile: {} as never,
    selectedNode: {} as never,
    bindingTools: () => ({} as never),
  };

  const next = appReducer(state, { type: "REFRESH_SOURCEFILE", api: apiTo });
  expect(next.options.scriptTarget).toBe(ScriptTargetTo.ES5);
  expect(observedTarget).toBe(ScriptTargetTo.ES5);
});

Deno.test("appReducer preserves files object identity when switching to an existing file", () => {
  const state = createBaseState();
  const same = appReducer(state, { type: "SET_CURRENT_FILE", file: "/main.ts" });
  expect(same).toBe(state);

  const switched = appReducer(state, { type: "SET_CURRENT_FILE", file: "/other.ts" });
  expect(switched.currentFile).toBe("/other.ts");
  expect(switched.files).toBe(state.files);
});

Deno.test("appReducer ignores rename and delete for missing files", () => {
  const state = createBaseState();
  expect(appReducer(state, { type: "RENAME_FILE", file: "/missing.ts", newFile: "/new.ts" })).toBe(state);
  expect(appReducer(state, { type: "DELETE_FILE", file: "/missing.ts" })).toBe(state);
});
