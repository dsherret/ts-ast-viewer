import { expect } from "@std/expect";
import type { CompilerApi, CompilerHost, CompilerOptions, Program, ScriptTarget, SourceFile } from "./CompilerApi.js";
import { compilerVersionCollection } from "./compilerVersions.generated.js";
import { createSourceFiles } from "./createSourceFile.js";

Deno.test("createSourceFiles passes only user files as rootNames and lazily parses requested lib files", () => {
  const { api, parsedFiles, programCalls } = createMockCompilerApi({
    "/lib.es5.d.ts": "declare interface Array<T> {}",
    "/lib.dom.d.ts": "declare interface Window {}",
    "/lib.webworker.d.ts": "declare interface DedicatedWorkerGlobalScope {}",
  });

  const result = createSourceFiles(api, { "/main.ts": "const x = 1;" }, 1 as ScriptTarget);
  // before bindingTools runs, only user files are parsed
  expect(parsedFiles).toEqual(["/main.ts"]);
  expect(Object.keys(api.tsAstViewer.cachedSourceFiles)).toEqual([]);

  result.bindingTools();
  expect(programCalls.length).toBe(1);
  expect(programCalls[0].rootNames).toEqual(["/main.ts"]);
  expect(programCalls[0].oldProgram).toBeUndefined();

  // requesting /lib.es5.d.ts via the host parses and caches it once; untouched libs stay unparsed
  const host = programCalls[0].host;
  expect(host.fileExists("/lib.es5.d.ts")).toBe(true);
  expect(host.readFile("/lib.es5.d.ts")).toBe("declare interface Array<T> {}");
  expect(Object.keys(api.tsAstViewer.cachedSourceFiles)).toEqual([]);

  const firstLib = host.getSourceFile("/lib.es5.d.ts", 1 as ScriptTarget);
  const secondLib = host.getSourceFile("/lib.es5.d.ts", 1 as ScriptTarget);
  expect(firstLib).toBeDefined();
  expect(secondLib).toBe(firstLib);
  expect(parsedFiles).toEqual(["/main.ts", "/lib.es5.d.ts"]);
  expect(api.tsAstViewer.cachedSourceFiles["/lib.webworker.d.ts"]).toBeUndefined();
});

Deno.test("createSourceFiles passes the previous program as oldProgram per CompilerApi", () => {
  const firstApi = createMockCompilerApi({});
  const secondApi = createMockCompilerApi({});

  const run1 = createSourceFiles(firstApi.api, { "/main.ts": "const a = 1;" }, 99 as ScriptTarget);
  const tools1 = run1.bindingTools();

  const run2 = createSourceFiles(firstApi.api, { "/main.ts": "const a = 2;" }, 99 as ScriptTarget);
  run2.bindingTools();

  const runOtherApi = createSourceFiles(secondApi.api, { "/main.ts": "const b = 1;" }, 99 as ScriptTarget);
  runOtherApi.bindingTools();

  expect(firstApi.programCalls[0].oldProgram).toBeUndefined();
  expect(firstApi.programCalls[1].oldProgram).toBe(tools1.program);
  expect(secondApi.programCalls[0].oldProgram).toBeUndefined();
});

Deno.test("createSourceFiles prioritizes user files over lib files of the same name", () => {
  const { api, programCalls } = createMockCompilerApi({
    "/lib.es5.d.ts": "/* default lib */",
  });

  const result = createSourceFiles(
    api,
    { "/lib.es5.d.ts": "/* user override */", "/main.ts": "const x = 1;" },
    1 as ScriptTarget,
  );
  result.bindingTools();

  const host = programCalls[0].host;
  expect(host.getSourceFile("/lib.es5.d.ts", 1 as ScriptTarget)).toBe(result.sourceFiles["/lib.es5.d.ts"]);
  expect(host.readFile("/lib.es5.d.ts")).toBe("/* user override */");
});

Deno.test("createSourceFiles still serves pre-populated cachedSourceFiles without cachedLibFileTexts", () => {
  const { api, programCalls } = createMockCompilerApi({});
  delete api.tsAstViewer.cachedLibFileTexts;
  const preloaded = { fileName: "/lib.d.ts", getFullText: () => "/* preloaded */" } as unknown as SourceFile;
  api.tsAstViewer.cachedSourceFiles["/lib.d.ts"] = preloaded;

  const result = createSourceFiles(api, { "/main.ts": "const x = 1;" }, 1 as ScriptTarget);
  result.bindingTools();

  const host = programCalls[0].host;
  expect(host.fileExists("/lib.d.ts")).toBe(true);
  expect(host.readFile("/lib.d.ts")).toBe("/* preloaded */");
  expect(host.getSourceFile("/lib.d.ts", 1 as ScriptTarget)).toBe(preloaded);
});

interface ProgramCall {
  rootNames: readonly string[];
  options: CompilerOptions;
  host: CompilerHost;
  oldProgram: Program | undefined;
}

function createMockCompilerApi(libTexts: Record<string, string>) {
  const parsedFiles: string[] = [];
  const programCalls: ProgramCall[] = [];
  const api = {
    ScriptTarget: { Latest: 99, ES5: 1 },
    ModuleKind: { NodeNext: 199 },
    ModuleResolutionKind: { NodeNext: 99 },
    JsxEmit: { Preserve: 1 },
    getDefaultLibFileName: () => "lib.es5.d.ts",
    createSourceFile(fileName: string, text: string) {
      parsedFiles.push(fileName);
      return { fileName, getFullText: () => text } as unknown as SourceFile;
    },
    createProgram(
      rootNames: readonly string[],
      options: CompilerOptions,
      host: CompilerHost,
      oldProgram?: Program,
    ) {
      programCalls.push({ rootNames, options, host, oldProgram });
      const program = {
        getTypeChecker: () => ({}),
      } as unknown as Program;
      return program;
    },
    tsAstViewer: {
      packageName: compilerVersionCollection[0].packageName,
      cachedSourceFiles: {},
      cachedLibFileTexts: { ...libTexts },
    },
  } as unknown as CompilerApi;

  return { api, parsedFiles, programCalls };
}
