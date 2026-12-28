import { importCompilerApi, importLibFiles } from "./compiler.generated.js";
import type { CompilerApi } from "./CompilerApi.js";
import type { CompilerPackageNames } from "./compilerVersions.generated.js";
import { type AnyCompilerPackageName, getTsgoBuild, isTsgo, type TsgoPackageName } from "./tsgo/tsgoVersion.js";

const compilerTypes: { [name: string]: Promise<CompilerApi> } = {};
const compilerTypesLoaded: { [name: string]: true } = {};

export function getCompilerApi(packageName: AnyCompilerPackageName): Promise<CompilerApi> {
  if (compilerTypes[packageName] == null) {
    compilerTypes[packageName] = isTsgo(packageName) ? loadTsgoCompilerApi(packageName) : loadCompilerApi(packageName);
    compilerTypes[packageName].catch(() => delete compilerTypes[packageName]);
  }
  return compilerTypes[packageName];
}

export function hasLoadedCompilerApi(packageName: AnyCompilerPackageName) {
  return compilerTypesLoaded[packageName] === true;
}

// dynamically imported so a TSGO build's vendored client + wasm loader stay out of the
// main bundle and the Deno type-check graph until a 7.0+ version is actually selected.
async function loadTsgoCompilerApi(packageName: TsgoPackageName): Promise<CompilerApi> {
  const build = getTsgoBuild(packageName);
  const [{ createTsgoCompilerApi }, vendor] = await Promise.all([
    import("./tsgo/tsgoCompiler.js"),
    build.importVendor(),
    // warm the wasm compile in parallel with the JS imports so the first source file is fast
    import("./tsgo/loadTsgoWasm.js").then(({ getTsgoWasmModule }) => getTsgoWasmModule(build)),
  ]);
  compilerTypesLoaded[packageName] = true;
  return createTsgoCompilerApi(vendor, build);
}

async function loadCompilerApi(packageName: CompilerPackageNames) {
  const libFilesPromise = importLibFiles(packageName);
  const compilerApiPromise = importCompilerApi(packageName);
  const api = { ...await compilerApiPromise as any as CompilerApi };
  const libFiles = await libFilesPromise;

  // keep raw lib texts and parse each lib source file lazily on demand in createSourceFiles
  const cachedLibFileTexts: { [name: string]: string | undefined } = {};
  for (const key of Object.keys(libFiles)) {
    const libFile = (libFiles as any)[key] as { fileName: string; text: string };
    cachedLibFileTexts[libFile.fileName] = libFile.text;
  }

  api.tsAstViewer = {
    packageName,
    cachedSourceFiles: {},
    cachedLibFileTexts,
  };

  compilerTypesLoaded[packageName] = true;

  return api;
}
