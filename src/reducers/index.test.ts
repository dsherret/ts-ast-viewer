import { expect } from "@std/expect";
import { type CompilerApi, compilerVersionCollection } from "../compiler/index.js";
import { ApiLoadingState, type StoreState, Theme, TreeMode } from "../types/index.js";
import { appReducer, deriveEditorTheme } from "./index.js";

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
    packageName: compilerVersionCollection[0].packageName,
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

Deno.test("appReducer returns the same state when re-selecting the already selected node", () => {
  const state = createBaseState();
  const node = {} as never;
  state.compiler = {
    packageName: compilerVersionCollection[0].packageName,
    api: {} as never,
    sourceFile: node,
    selectedNode: node,
    bindingTools: () => ({} as never),
  };

  expect(appReducer(state, { type: "SET_SELECTED_NODE", node })).toBe(state);
});

Deno.test("appReducer ignores rename and delete for missing files and unsafe names", () => {
  const state = createBaseState();
  expect(appReducer(state, { type: "RENAME_FILE", file: "/missing.ts", newFile: "/new.ts" })).toBe(state);
  expect(appReducer(state, { type: "RENAME_FILE", file: "/main.ts", newFile: "__proto__" })).toBe(state);
  expect(appReducer(state, { type: "DELETE_FILE", file: "/missing.ts" })).toBe(state);

  // prototype property names shouldn't be treated as existing files
  const renamed = appReducer(state, { type: "RENAME_FILE", file: "/other.ts", newFile: "toString" });
  expect(renamed.files["toString"]).toBe("export const y = 2;");
});

Deno.test("appReducer updates editorTheme only when theme option changes", () => {
  const state = createBaseState();
  const unchanged = appReducer(state, { type: "SET_OPTIONS", options: { showInternals: true } });
  expect(unchanged.editorTheme).toBe("dark");
  expect(unchanged.options.showInternals).toBe(true);

  const updated = appReducer(state, { type: "SET_OPTIONS", options: { theme: Theme.Light } });
  expect(updated.editorTheme).toBe("light");
});

Deno.test("deriveEditorTheme defaults to light for Theme.OS when matchMedia is unavailable", () => {
  expect(deriveEditorTheme(Theme.OS)).toBe("light");
  expect(deriveEditorTheme(Theme.Dark)).toBe("dark");
  expect(deriveEditorTheme(Theme.Light)).toBe("light");
});

function createBaseState(): StoreState & { editorTheme: "light" | "dark" } {
  return {
    apiLoadingState: ApiLoadingState.Loaded,
    currentFile: "/main.ts",
    files: { "/main.ts": "const x = 1;", "/other.ts": "export const y = 2;" },
    options: {
      compilerPackageName: compilerVersionCollection[0].packageName,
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
