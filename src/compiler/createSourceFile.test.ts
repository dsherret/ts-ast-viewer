import { expect } from "@std/expect";
import ts from "typescript";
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

Deno.test("createSourceFiles serves pre-populated cachedSourceFiles without cachedLibFileTexts", () => {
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

Deno.test("createSourceFiles resolves default and transitive libs lazily with real TypeScript", () => {
  const api = createRealTestCompilerApi({
    "/lib.d.ts": '/// <reference no-default-lib="true"/>\n/// <reference lib="es5" />\n',
    "/lib.es5.d.ts": "declare const fromEs5: 5;",
    "/lib.esnext.full.d.ts":
      '/// <reference no-default-lib="true"/>\n/// <reference lib="es5" />\ndeclare const fromNext: 99;',
    "/lib.webworker.d.ts": "declare const fromWorker: 1;",
  });

  // no-default-lib skips default libs altogether
  const noDefault = createSourceFiles(
    api,
    { "/main.ts": '/// <reference no-default-lib="true"/>\nconst x = 1;' },
    api.ScriptTarget.ES5,
  );
  noDefault.bindingTools();
  expect(Object.keys(api.tsAstViewer.cachedSourceFiles)).toEqual([]);

  // ES5 loads /lib.d.ts -> /lib.es5.d.ts, leaving esnext and webworker unparsed
  const es5 = createSourceFiles(api, { "/main.ts": "const v = fromEs5;" }, api.ScriptTarget.ES5);
  const es5Tools = es5.bindingTools();
  expect(getFirstVarType(es5.sourceFiles["/main.ts"], es5Tools.typeChecker)).toBe("5");
  expect(Object.keys(api.tsAstViewer.cachedSourceFiles).sort()).toEqual(["/lib.d.ts", "/lib.es5.d.ts"]);
  expect(api.tsAstViewer.cachedSourceFiles["/lib.webworker.d.ts"]).toBeUndefined();

  // switching scriptTarget to Latest loads /lib.esnext.full.d.ts cleanly despite oldProgram reuse
  const latest = createSourceFiles(api, { "/main.ts": "const v = fromNext;" }, api.ScriptTarget.Latest);
  const latestTools = latest.bindingTools();
  expect(getFirstVarType(latest.sourceFiles["/main.ts"], latestTools.typeChecker)).toBe("99");
  expect(api.tsAstViewer.cachedSourceFiles["/lib.webworker.d.ts"]).toBeUndefined();
});

Deno.test("createSourceFiles handles edits, multi-file imports, rename/delete, and lib shadowing with oldProgram", () => {
  const api = createRealTestCompilerApi({
    "/lib.d.ts": '/// <reference no-default-lib="true"/>\n/// <reference lib="es5" />\n',
    "/lib.es5.d.ts": "declare const sharedLib: 1;",
    "/lib.esnext.full.d.ts": '/// <reference no-default-lib="true"/>\n/// <reference lib="es5" />\n',
  });

  // initial multi-file build
  const run1 = createSourceFiles(
    api,
    {
      "/helper.ts": 'export const value: string = "a";',
      "/main.ts": 'import { value } from "./helper.js";\nconst out = value;',
    },
    api.ScriptTarget.Latest,
  );
  const tools1 = run1.bindingTools();
  expect(tools1.program.getSourceFile("/main.ts")).toBe(run1.sourceFiles["/main.ts"]);
  expect(getLastVarType(run1.sourceFiles["/main.ts"], tools1.typeChecker)).toBe("string");

  // editing the imported file updates the resolved type and preserves fresh SourceFile identity
  const run2 = createSourceFiles(
    api,
    {
      "/helper.ts": "export const value: number = 42;",
      "/main.ts": 'import { value } from "./helper.js";\nconst out = value;',
    },
    api.ScriptTarget.Latest,
  );
  const tools2 = run2.bindingTools();
  expect(tools2.program.getSourceFile("/main.ts")).toBe(run2.sourceFiles["/main.ts"]);
  expect(getLastVarType(run2.sourceFiles["/main.ts"], tools2.typeChecker)).toBe("number");

  // renaming/deleting /helper.ts -> /renamed.ts updates resolution cleanly
  const run3 = createSourceFiles(
    api,
    {
      "/renamed.ts": "export const value = true as const;",
      "/main.ts": 'import { value } from "./renamed.js";\nconst out = value;',
    },
    api.ScriptTarget.Latest,
  );
  const tools3 = run3.bindingTools();
  expect(tools3.program.getSourceFile("/helper.ts")).toBeUndefined();
  expect(getLastVarType(run3.sourceFiles["/main.ts"], tools3.typeChecker)).toBe("true");

  // user file shadows an already-cached lib, then removing it falls back to the cached default lib
  const cachedEs5Before = api.tsAstViewer.cachedSourceFiles["/lib.es5.d.ts"];
  expect(cachedEs5Before).toBeDefined();

  const shadowed = createSourceFiles(
    api,
    {
      "/lib.es5.d.ts": "declare const sharedLib: 999;",
      "/main.ts": "const out = sharedLib;",
    },
    api.ScriptTarget.ES5,
  );
  const shadowedTools = shadowed.bindingTools();
  expect(shadowedTools.program.getSourceFile("/lib.es5.d.ts")).toBe(shadowed.sourceFiles["/lib.es5.d.ts"]);
  expect(getFirstVarType(shadowed.sourceFiles["/main.ts"], shadowedTools.typeChecker)).toBe("999");
  expect(api.tsAstViewer.cachedSourceFiles["/lib.es5.d.ts"]).toBe(cachedEs5Before);

  const unshadowed = createSourceFiles(
    api,
    { "/main.ts": "const out = sharedLib;" },
    api.ScriptTarget.ES5,
  );
  const unshadowedTools = unshadowed.bindingTools();
  expect(unshadowedTools.program.getSourceFile("/lib.es5.d.ts")).toBe(cachedEs5Before);
  expect(getFirstVarType(unshadowed.sourceFiles["/main.ts"], unshadowedTools.typeChecker)).toBe("1");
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

function createRealTestCompilerApi(libTexts: Record<string, string>): CompilerApi {
  return {
    ...(ts as unknown as CompilerApi),
    tsAstViewer: {
      packageName: compilerVersionCollection[0].packageName,
      cachedSourceFiles: {},
      cachedLibFileTexts: { ...libTexts },
    },
  };
}

function getFirstVarType(sourceFile: SourceFile, checker: ts.TypeChecker) {
  const decl = (sourceFile.statements[0] as ts.VariableStatement).declarationList.declarations[0];
  return checker.typeToString(checker.getTypeAtLocation(decl.name));
}

function getLastVarType(sourceFile: SourceFile, checker: ts.TypeChecker) {
  const stmt = sourceFile.statements[sourceFile.statements.length - 1] as ts.VariableStatement;
  const decl = stmt.declarationList.declarations[0];
  return checker.typeToString(checker.getTypeAtLocation(decl.name));
}
